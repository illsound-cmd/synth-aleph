// Pure ES module lookahead scheduler for SYNTHא (zero external dependencies)

import { STEP_BEATS, bus } from './contracts.js';

function clamp(val, min, max, fallback = min) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function getSafeLoopBounds(track) {
  const seqLen = typeof track?.sequence === 'string' ? track.sequence.length : 0;
  if (seqLen < 3) return { start: 0, end: 0, valid: false };
  const rawStart = Math.max(0, Math.floor(Number(track.loopStart) || 0));
  const rawEnd = Math.floor(Number(track.loopEnd) || 0);
  const start = Math.min(rawStart, Math.max(0, seqLen - 3));
  const end = rawEnd > start + 2 && rawEnd <= seqLen ? rawEnd : seqLen;
  return { start, end, valid: end - start >= 3 };
}

export class GenomaScheduler {
  constructor({
    state,
    audioEngine = null,
    midiBridge = null,
    evaluateEventWindowFn = null,
    mutateSequenceFn = null,
  } = {}) {
    this.state = state;
    this.audioEngine = audioEngine;
    this.midiBridge = midiBridge;
    this.evaluateEventWindowFn = evaluateEventWindowFn;
    this.mutateSequenceFn = mutateSequenceFn;

    this._lookaheadMs = 25;
    this._scheduleAheadSec = 0.1;
    this._running = false;
    this._timerId = null;
    this._fallbackStartMs = 0;

    this._nextStepTime = new Float64Array(8);
    this._stepCounters = new Uint32Array(8);
    this._trackMemory = Array.from({ length: 8 }, () => []);
    this._uiTimers = new Set();
  }

  _getNowSec() {
    const ctx = this.audioEngine?.ctx;
    if (ctx && Number.isFinite(ctx.currentTime)) {
      return ctx.currentTime;
    }
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now() / 1000;
    }
    return Date.now() / 1000;
  }

  _stepDurationSec(track, bpm, swingPct, stepIndex) {
    const safeBpm = clamp(bpm, 20, 300, 108);
    const beats = STEP_BEATS[track?.stepDiv] || 0.25;
    const baseSec = (beats * 60) / safeBpm;
    const rawSwing = Number(swingPct) || 0;
    // Accept either 0..1 fraction or 0..75 percentage (0 = straight)
    const swingFrac = clamp(rawSwing > 1 ? rawSwing / 100 : rawSwing, 0, 0.75, 0);
    if (swingFrac <= 0) return baseSec;
    const offset = baseSec * swingFrac * 0.5;
    return stepIndex % 2 === 0 ? baseSec + offset : Math.max(0.02, baseSec - offset);
  }

  isRunning() {
    return this._running;
  }

  start() {
    if (this._running) return;
    this._running = true;
    if (this.state?.transport) {
      this.state.transport.playing = true;
    }

    if (this.audioEngine && typeof this.audioEngine.ensureRunning === 'function') {
      Promise.resolve(this.audioEngine.ensureRunning())
        .then(() => {
          if (!this._running) return;
          if (this.audioEngine && typeof this.audioEngine.updateAllMixes === 'function') {
            this.audioEngine.updateAllMixes(this.state);
          }
          const now = this._getNowSec();
          for (let i = 0; i < 8; i++) {
            if (this._nextStepTime[i] === 0 || Math.abs(this._nextStepTime[i] - now) > 0.5) {
              this._nextStepTime[i] = now + 0.03;
            }
          }
        })
        .catch(() => {
          // stay alive using fallback clock if AudioContext is blocked
        });
    }

    const now = this._getNowSec();
    this._fallbackStartMs = Date.now();
    for (let i = 0; i < 8; i++) {
      this._nextStepTime[i] = now + 0.035;
      this._stepCounters[i] = 0;
    }

    this._timerId = setInterval(() => this._tick(), this._lookaheadMs);
    this._tick();
  }

  stop() {
    this._running = false;
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
    for (const tid of this._uiTimers) {
      clearTimeout(tid);
    }
    this._uiTimers.clear();

    if (this.state?.transport) {
      this.state.transport.playing = false;
    }
    try {
      this.audioEngine?.stopAllVoices?.();
    } catch {
      // ignore
    }
    try {
      this.midiBridge?.panic?.();
    } catch {
      // ignore
    }
  }

  resetPhase() {
    const tracks = this.state?.tracks || [];
    const now = this._getNowSec();
    for (let i = 0; i < tracks.length && i < 8; i++) {
      const track = tracks[i];
      if (!track) continue;
      const { start } = getSafeLoopBounds(track);
      track.playheadBase = start;
      track.loopCount = 0;
      this._stepCounters[i] = 0;
      this._trackMemory[i] = [];
      if (this._running) {
        this._nextStepTime[i] = now + 0.03;
      }
    }
  }

  triggerManualStep(trackId) {
    const id = Math.floor(Number(trackId));
    if (!Number.isFinite(id) || id < 0 || id > 7) return false;
    const track = this.state?.tracks?.[id];
    if (!track || !track.sequence || track.sequence.length < 3) return false;

    if (this.audioEngine && typeof this.audioEngine.ensureRunning === 'function') {
      Promise.resolve(this.audioEngine.ensureRunning()).catch(() => {});
    }

    const now = this._getNowSec();
    this._scheduleTrackStep(track, now + 0.01, { force: true });
    return true;
  }

  _tick() {
    if (!this._running || !this.state || !Array.isArray(this.state.tracks)) return;

    const now = this._getNowSec();
    const horizon = now + this._scheduleAheadSec;
    const bpm = this.state.transport?.bpm ?? 108;
    const swing = this.state.transport?.swing ?? 0;

    for (let i = 0; i < 8; i++) {
      const track = this.state.tracks[i];
      if (!track) continue;

      // Guard against browser tab suspend / AudioContext clock jump
      if (this._nextStepTime[i] < now - 0.25 || this._nextStepTime[i] > now + 10) {
        this._nextStepTime[i] = now + 0.02;
      }

      let guard = 0;
      while (this._nextStepTime[i] < horizon && guard < 16) {
        const scheduledTime = Math.max(now, this._nextStepTime[i]);
        if (track.enabled && track.sequence && track.sequence.length >= 3) {
          this._scheduleTrackStep(track, scheduledTime, { force: false });
        }
        const dur = this._stepDurationSec(track, bpm, swing, this._stepCounters[i]);
        this._nextStepTime[i] += dur;
        this._stepCounters[i] = (this._stepCounters[i] + 1) >>> 0;
        guard++;
      }
    }
  }

  _advanceOnSkip(track) {
    const { start, end, valid } = getSafeLoopBounds(track);
    if (!valid) return;
    const span = end - start;
    const stride = Math.max(1, Math.floor(Number(track.stride) || 3));
    const current = Math.max(start, Math.min(end - 1, Math.floor(Number(track.playheadBase) || start)));
    const nextOffset = current - start + stride;
    if (nextOffset >= span) {
      track.playheadBase = start + (nextOffset % span);
      track.loopCount = (Number(track.loopCount) || 0) + 1;
    } else {
      track.playheadBase = start + nextOffset;
    }
  }

  _scheduleTrackStep(track, audioTime, { force = false } = {}) {
    const bounds = getSafeLoopBounds(track);
    if (!bounds.valid) return;

    // Live stochastic SNP mutation (algo.mutationRate is a 0..25% slider)
    const rawMutRate = Number(this.state?.algo?.mutationRate) || 0;
    const mutProb = clamp(rawMutRate / 100, 0, 1, 0);
    if (!force && mutProb > 0 && typeof this.mutateSequenceFn === 'function') {
      if (Math.random() < mutProb) {
        try {
          const mutRes = this.mutateSequenceFn(track.sequence, 'snp', {
            loopStart: bounds.start,
            loopEnd: bounds.end,
          });
          if (mutRes && typeof mutRes.sequence === 'string' && mutRes.sequence.length >= 3) {
            track.sequence = mutRes.sequence;
            const entry = {
              trackId: track.id,
              gene: track.gene,
              op: 'snp',
              description: mutRes.description || 'SNP',
              index: mutRes.index,
              fromBase: mutRes.fromBase,
              toBase: mutRes.toBase,
              fromCodon: mutRes.fromCodon,
              toCodon: mutRes.toCodon,
              timestamp: Date.now(),
            };
            if (Array.isArray(this.state.mutationLog)) {
              this.state.mutationLog.unshift(entry);
              if (this.state.mutationLog.length > 60) {
                this.state.mutationLog.length = 60;
              }
            }
            bus.emit('mutation:event', entry);
          }
        } catch (err) {
          console.error('[GenomaScheduler:mutation]', err);
        }
      }
    }

    // Probability roll
    const prob = clamp(track.probability ?? 100, 0, 100, 100);
    if (!force && Math.random() * 100 > prob) {
      this._advanceOnSkip(track);
      return;
    }

    if (typeof this.evaluateEventWindowFn !== 'function') {
      this._advanceOnSkip(track);
      return;
    }

    const playheadBefore = Math.max(
      bounds.start,
      Math.min(bounds.end - 1, Math.floor(Number(track.playheadBase) || bounds.start))
    );

    let evalResult;
    try {
      evalResult = this.evaluateEventWindowFn(
        track.sequence,
        playheadBefore,
        track,
        this.state.algo,
        this.state.transport,
        this._trackMemory[track.id] || []
      );
    } catch (err) {
      console.error('[GenomaScheduler:evaluate]', err);
      this._advanceOnSkip(track);
      return;
    }

    if (!evalResult) {
      this._advanceOnSkip(track);
      return;
    }

    if (Array.isArray(evalResult.nextMemory)) {
      this._trackMemory[track.id] = evalResult.nextMemory;
    }

    if (evalResult.stopAction === 'reset') {
      track.playheadBase = bounds.start;
      track.loopCount = (Number(track.loopCount) || 0) + 1;
    } else if (Number.isFinite(evalResult.nextBaseIndex)) {
      track.playheadBase = evalResult.nextBaseIndex;
      if (evalResult.wrapped) {
        track.loopCount = (Number(track.loopCount) || 0) + 1;
      }
    } else {
      this._advanceOnSkip(track);
    }

    const events = Array.isArray(evalResult.events) ? evalResult.events : [];
    const now = this._getNowSec();
    const bpm = clamp(this.state.transport?.bpm, 20, 300, 108);

    for (const ev of events) {
      if (!ev || ev.isStop) continue;
      if (!Number.isFinite(ev.freqHz) || ev.freqHz <= 0) continue;
      const vel = clamp(ev.velocity, 0, 127, 0);
      if (vel <= 0) continue;

      const delaySec = Math.max(0, Number(ev.delaySec) || 0);
      const evAudioTime = audioTime + delaySec;
      const evDelayMs = Math.max(0, (evAudioTime - now) * 1000);
      const durSec = clamp(ev.durationSec, 0.03, 12, 0.25);

      // Internal DSP engine
      if (track.engine !== 'midi' && this.audioEngine && typeof this.audioEngine.triggerEvent === 'function') {
        try {
          this.audioEngine.triggerEvent(track, ev, evAudioTime, bpm);
        } catch (err) {
          console.error('[GenomaScheduler:audio]', err);
        }
      }

      // External Web MIDI output
      if (
        (track.midiEnabled || track.engine === 'midi') &&
        this.midiBridge &&
        typeof this.midiBridge.sendNote === 'function'
      ) {
        try {
          this.midiBridge.sendNote(track.midiChannel, ev.midi, vel, durSec, evDelayMs);
        } catch (err) {
          console.error('[GenomaScheduler:midi]', err);
        }
      }

      // Aligned visual event emission (capped delay to keep UI crisp)
      const uiDelayMs = Math.min(2000, Math.round(evDelayMs));
      const payload = {
        trackId: track.id,
        gene: track.gene,
        color: track.color,
        midi: ev.midi,
        freqHz: ev.freqHz,
        noteName: ev.noteName,
        pitchClass: ev.pitchClass,
        velocity: vel,
        durationSec: durSec,
        codon: ev.codon,
        dec: ev.dec,
        aa: ev.aa,
        windowCodons: evalResult.windowCodons || [],
        playheadBase: playheadBefore,
        loopStart: bounds.start,
        loopEnd: bounds.end,
        loopCount: Number(track.loopCount) || 0,
        modValue: ev.modValue ?? evalResult.modValue ?? 0.5,
        isComplement: Boolean(ev.isComplement),
        isEcho: Boolean(ev.isEcho),
        engine: track.engine,
        midiChannel: track.midiChannel,
      };

      if (uiDelayMs <= 4) {
        bus.emit('note:trigger', payload);
      } else {
        const tid = setTimeout(() => {
          this._uiTimers.delete(tid);
          if (!this._running && !force) return;
          bus.emit('note:trigger', payload);
        }, uiDelayMs);
        this._uiTimers.add(tid);
      }
    }
  }
}
