// Pure ES module 10-track multitrack recorder, non-destructive region editor, live playback, and mixdown engine for SYNTHא

import { bus, EXPORT_PROFILES } from './contracts.js';
import { computePeaks, downloadWav, encodeWav, resampleLinear } from './wavExport.js';

const NUM_REC_TRACKS = 10;
const WORKLET_PROCESSOR_NAME = 'synth-aleph-capture';
const WORKLET_SOURCE = `
class SynthAlephCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._active = true;
    this.port.onmessage = (event) => {
      if (event.data && event.data.type === 'stop') {
        this._active = false;
      }
    };
  }
  process(inputs) {
    if (!this._active) return false;
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch0 = input[0];
    if (!ch0 || ch0.length === 0) return true;
    const ch1 = input[1] || ch0;
    const left = new Float32Array(ch0);
    const right = new Float32Array(ch1);
    this.port.postMessage({ left, right }, [left.buffer, right.buffer]);
    return true;
  }
}
registerProcessor('${WORKLET_PROCESSOR_NAME}', SynthAlephCaptureProcessor);
`;

const WORKLET_LOADED_CONTEXTS = new WeakMap();
const WORKLET_FAILED_CONTEXTS = new WeakMap();

let regionSeq = 1;

function nextRegionId() {
  const rand = Math.random().toString(36).slice(2, 7);
  const id = `reg_${Date.now().toString(36)}_${regionSeq}_${rand}`;
  regionSeq += 1;
  return id;
}

function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function resolveProfile(profileIdOrObj, fallbackId = 'studio24_48') {
  if (typeof profileIdOrObj === 'string') {
    return EXPORT_PROFILES[profileIdOrObj] || EXPORT_PROFILES[fallbackId] || EXPORT_PROFILES.studio24_48;
  }
  if (profileIdOrObj && typeof profileIdOrObj === 'object') {
    return profileIdOrObj;
  }
  return EXPORT_PROFILES[fallbackId] || EXPORT_PROFILES.studio24_48;
}

function sanitizeFilename(name) {
  return String(name || 'track')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'track';
}

function concatFloat32Chunks(chunks, totalLength) {
  const out = new Float32Array(totalLength);
  let offset = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function computeRegionSlicePeaks(region, numBins = 240) {
  if (!region || !region.left || region.left.length === 0) {
    return new Float32Array(numBins);
  }
  const sr = Math.max(1, Number(region.sampleRate) || 48000);
  const left = region.left;
  const right = region.right || left;
  const offsetSamples = Math.max(0, Math.floor((Number(region.offsetSec) || 0) * sr));
  const durSamples = Math.max(1, Math.ceil((Number(region.durationSec) || 0) * sr));
  const endSamples = Math.min(left.length, offsetSamples + durSamples);
  if (offsetSamples >= endSamples) {
    return new Float32Array(numBins);
  }
  return computePeaks(
    left.subarray(offsetSamples, endSamples),
    right.subarray(offsetSamples, endSamples),
    numBins
  );
}

// RBJ Audio EQ Cookbook 2nd-order biquad filter coefficient builder
function makeBiquadCoeffs(type, freqHz, sampleRate, gainDb, qOrSlope = 1) {
  const nyquistLimit = Math.max(40, sampleRate * 0.45);
  const f0 = clamp(freqHz, 20, nyquistLimit);
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (type === 'lowshelf') {
    const S = Math.max(0.1, qOrSlope);
    const alpha = (sinW0 / 2) * Math.sqrt((A + 1 / A) * (1 / S - 1) + 2);
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha);
    b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
    b2 = A * ((A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha);
    a0 = (A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha;
    a1 = -2 * ((A - 1) + (A + 1) * cosW0);
    a2 = (A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha;
  } else if (type === 'highshelf') {
    const S = Math.max(0.1, qOrSlope);
    const alpha = (sinW0 / 2) * Math.sqrt((A + 1 / A) * (1 / S - 1) + 2);
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha);
    b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
    b2 = A * ((A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha);
    a0 = (A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha;
    a1 = 2 * ((A - 1) - (A + 1) * cosW0);
    a2 = (A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha;
  } else {
    // peaking EQ
    const alpha = sinW0 / (2 * Math.max(0.1, qOrSlope));
    b0 = 1 + alpha * A;
    b1 = -2 * cosW0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosW0;
    a2 = 1 - alpha / A;
  }

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function applyBiquadInPlace(samples, coeffs) {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  const { b0, b1, b2, a1, a2 } = coeffs;

  for (let i = 0; i < samples.length; i += 1) {
    const x0 = samples[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    samples[i] = Number.isFinite(y0) ? y0 : 0;
  }
}

function applyTrackEqInPlace(left, right, sampleRate, eqLow, eqMid, eqHigh) {
  const low = clamp(eqLow, -18, 18);
  const mid = clamp(eqMid, -18, 18);
  const high = clamp(eqHigh, -18, 18);

  if (Math.abs(low) > 0.05) {
    const c = makeBiquadCoeffs('lowshelf', 160, sampleRate, low, 1);
    applyBiquadInPlace(left, c);
    applyBiquadInPlace(right, c);
  }
  if (Math.abs(mid) > 0.05) {
    const c = makeBiquadCoeffs('peaking', 1000, sampleRate, mid, 0.8);
    applyBiquadInPlace(left, c);
    applyBiquadInPlace(right, c);
  }
  if (Math.abs(high) > 0.05) {
    const c = makeBiquadCoeffs('highshelf', 6000, sampleRate, high, 1);
    applyBiquadInPlace(left, c);
    applyBiquadInPlace(right, c);
  }
}

// Pure JS RIFF/WAVE PCM fallback decoder (8/16/24-bit int and 32-bit int/float)
function decodeWavFallback(arrayBuffer) {
  if (!arrayBuffer || arrayBuffer.byteLength < 44) {
    throw new Error('Invalid WAV buffer: too short');
  }
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);

  const readFourCC = (off) =>
    String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);

  if (readFourCC(0) !== 'RIFF' || readFourCC(8) !== 'WAVE') {
    throw new Error('Unsupported audio format (expected RIFF/WAVE)');
  }

  let offset = 12;
  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitDepth = 0;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= arrayBuffer.byteLength) {
    const chunkId = readFourCC(offset);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkBody = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && chunkBody + 16 <= arrayBuffer.byteLength) {
      audioFormat = view.getUint16(chunkBody, true);
      numChannels = view.getUint16(chunkBody + 2, true);
      sampleRate = view.getUint32(chunkBody + 4, true);
      bitDepth = view.getUint16(chunkBody + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = chunkBody;
      dataSize = Math.min(chunkSize, arrayBuffer.byteLength - chunkBody);
      break;
    }

    offset = chunkBody + chunkSize + (chunkSize & 1);
  }

  if (dataOffset < 0 || numChannels < 1 || sampleRate < 1 || (audioFormat !== 1 && audioFormat !== 3)) {
    throw new Error('Unsupported or incomplete WAV chunks');
  }

  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  if (!(bytesPerSample >= 1) || !(blockAlign >= 1)) {
    throw new Error(`Unsupported WAV bit depth: ${bitDepth}`);
  }

  const frameCount = Math.floor(dataSize / blockAlign);
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);

  const readSample = (pos) => {
    if (audioFormat === 3 && bitDepth === 32) {
      return clamp(view.getFloat32(pos, true), -1, 1);
    }
    if (bitDepth === 8) {
      return (view.getUint8(pos) - 128) / 128;
    }
    if (bitDepth === 16) {
      return view.getInt16(pos, true) / 32768;
    }
    if (bitDepth === 24) {
      let val = bytes[pos] | (bytes[pos + 1] << 8) | (bytes[pos + 2] << 16);
      if (val & 0x800000) val |= ~0xffffff;
      return val / 8388608;
    }
    if (bitDepth === 32) {
      return view.getInt32(pos, true) / 2147483648;
    }
    throw new Error(`Unsupported PCM bit depth: ${bitDepth}`);
  };

  for (let i = 0; i < frameCount; i += 1) {
    const base = dataOffset + i * blockAlign;
    const l = readSample(base);
    const r = numChannels > 1 ? readSample(base + bytesPerSample) : l;
    left[i] = l;
    right[i] = r;
  }

  return { left, right, sampleRate };
}

export class MultitrackRecorder {
  constructor({ state, audioEngine, scheduler = null, onTransportStart = null, onTransportStop = null } = {}) {
    this.state = state;
    this.audioEngine = audioEngine;
    this.scheduler = scheduler;
    this.onTransportStart = onTransportStart;
    this.onTransportStop = onTransportStop;

    this._captureSessions = [];
    this._recSessionId = 0;
    this._recStartPlayheadSec = 0;
    this._recStartPerfMs = 0;
    this._recTimer = null;

    this._playbackNodes = [];
    this._playbackTrackChains = new Map();
    this._playbackTimer = null;
    this._playbackLoopStartPerfMs = 0;
    this._playbackCycleStartSec = 0;
    this._playbackCycleToken = 0;
    this._audioBufferCache = new WeakMap();

    this._bounceState = null;
  }

  setTransportCallbacks({ onStart, onStop, scheduler } = {}) {
    if (onStart !== undefined) this.onTransportStart = onStart;
    if (onStop !== undefined) this.onTransportStop = onStop;
    if (scheduler !== undefined) this.scheduler = scheduler;
  }

  _getRecState() {
    return this.state?.recorder || null;
  }

  _getTrack(trackIndex) {
    const rec = this._getRecState();
    if (!rec || !Array.isArray(rec.tracks)) return null;
    const idx = Math.round(Number(trackIndex));
    if (idx < 0 || idx >= rec.tracks.length || idx >= NUM_REC_TRACKS) return null;
    return rec.tracks[idx] || null;
  }

  _findRegion(trackIndex, regionId) {
    const track = this._getTrack(trackIndex);
    if (!track || !Array.isArray(track.regions)) return { track: null, region: null, idx: -1 };
    const idx = track.regions.findIndex((r) => r.id === regionId);
    return { track, region: idx >= 0 ? track.regions[idx] : null, idx };
  }

  _getTapNode(trackIndex) {
    if (!this.audioEngine) return null;
    if (trackIndex >= 0 && trackIndex < 8) {
      return typeof this.audioEngine.getTrackTapNode === 'function'
        ? this.audioEngine.getTrackTapNode(trackIndex)
        : null;
    }
    if (trackIndex === 8) {
      return typeof this.audioEngine.getAuxTapNode === 'function'
        ? this.audioEngine.getAuxTapNode()
        : null;
    }
    if (trackIndex === 9) {
      return typeof this.audioEngine.getMasterTapNode === 'function'
        ? this.audioEngine.getMasterTapNode()
        : null;
    }
    return null;
  }

  _getAudioContext() {
    return this.audioEngine?.ctx || this.audioEngine?.context || null;
  }

  async _ensureAudioContext() {
    if (this.audioEngine && typeof this.audioEngine.ensureRunning === 'function') {
      await this.audioEngine.ensureRunning();
    }
    return this._getAudioContext();
  }

  _getArmedTracks() {
    const rec = this._getRecState();
    if (!rec || !Array.isArray(rec.tracks)) return [];
    const flagged = rec.tracks.filter((t) => Boolean(t.armed));
    if (flagged.length > 0) {
      rec.armedTracks = flagged.map((t) => t.index);
      return flagged;
    }
    if (Array.isArray(rec.armedTracks) && rec.armedTracks.length > 0) {
      return rec.armedTracks
        .map((idx) => this._getTrack(idx))
        .filter(Boolean);
    }
    return [];
  }

  setTrackArmed(trackIndex, armed) {
    const track = this._getTrack(trackIndex);
    const rec = this._getRecState();
    if (!track || !rec) return false;
    track.armed = Boolean(armed);
    rec.armedTracks = rec.tracks.filter((t) => t.armed).map((t) => t.index);
    bus.emit('recorder:update', { type: 'arm', trackIndex: track.index });
    return track.armed;
  }

  toggleTrackArm(trackIndex) {
    const track = this._getTrack(trackIndex);
    if (!track) return false;
    return this.setTrackArmed(trackIndex, !track.armed);
  }

  setTrackMix(trackIndex, patch = {}) {
    const track = this._getTrack(trackIndex);
    const rec = this._getRecState();
    if (!track || !rec) return null;

    if (patch.gain !== undefined) track.gain = clamp(patch.gain, 0, 2);
    if (patch.pan !== undefined) track.pan = clamp(patch.pan, -1, 1);
    if (patch.eqLow !== undefined) track.eqLow = clamp(patch.eqLow, -18, 18);
    if (patch.eqMid !== undefined) track.eqMid = clamp(patch.eqMid, -18, 18);
    if (patch.eqHigh !== undefined) track.eqHigh = clamp(patch.eqHigh, -18, 18);
    if (patch.mute !== undefined) track.mute = Boolean(patch.mute);
    if (patch.solo !== undefined) track.solo = Boolean(patch.solo);
    if (patch.armed !== undefined) {
      track.armed = Boolean(patch.armed);
      rec.armedTracks = rec.tracks.filter((t) => t.armed).map((t) => t.index);
    }

    this.syncPlaybackMix();
    bus.emit('recorder:update', { type: 'mix', trackIndex: track.index });
    return track;
  }

  getMaxDurationSec() {
    const rec = this._getRecState();
    if (!rec || !Array.isArray(rec.tracks)) return 0;
    let maxEnd = 0;
    for (const track of rec.tracks) {
      if (!Array.isArray(track.regions)) continue;
      for (const region of track.regions) {
        const end = (Number(region.startSec) || 0) + (Number(region.durationSec) || 0);
        if (end > maxEnd) maxEnd = end;
      }
    }
    return maxEnd;
  }

  async _ensureWorkletModule(ctx) {
    if (!ctx || !ctx.audioWorklet || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return false;
    }
    if (WORKLET_FAILED_CONTEXTS.get(ctx)) {
      return false;
    }
    if (WORKLET_LOADED_CONTEXTS.get(ctx)) {
      return true;
    }

    let blobUrl = null;
    try {
      const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(blobUrl);
      WORKLET_LOADED_CONTEXTS.set(ctx, true);
      return true;
    } catch {
      // Blocked by CSP or unsupported in sandboxed iframe — mark failed and fall back cleanly
      WORKLET_FAILED_CONTEXTS.set(ctx, true);
      return false;
    } finally {
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
      }
    }
  }

  async startRecording() {
    const rec = this._getRecState();
    if (!rec || rec.isRecording) return false;

    const armedTracks = this._getArmedTracks();
    if (armedTracks.length === 0) return false;

    const ctx = await this._ensureAudioContext();
    if (!ctx) return false;

    this._recSessionId += 1;
    const mySessionId = this._recSessionId;
    const canUseWorklet = await this._ensureWorkletModule(ctx);

    // Abort cleanly if stopRecording() was called while awaiting AudioWorklet setup
    if (mySessionId !== this._recSessionId) {
      return false;
    }

    const sessions = [];
    for (const track of armedTracks) {
      const tapNode = this._getTapNode(track.index);
      if (!tapNode) continue;

      const leftChunks = [];
      const rightChunks = [];
      const session = {
        trackIndex: track.index,
        track,
        tapNode,
        captureNode: null,
        silentSink: null,
        mode: 'none',
        leftChunks,
        rightChunks,
        totalSamples: 0,
        sampleRate: ctx.sampleRate || 48000,
      };

      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;
      silentSink.connect(ctx.destination);
      session.silentSink = silentSink;

      let attached = false;
      if (canUseWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          const workletNode = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 2,
            channelCountMode: 'explicit',
          });
          workletNode.port.onmessage = (event) => {
            const data = event.data;
            if (!data || !data.left) return;
            const l = data.left instanceof Float32Array ? data.left : new Float32Array(data.left);
            const r = data.right instanceof Float32Array ? data.right : new Float32Array(l);
            session.leftChunks.push(l);
            session.rightChunks.push(r);
            session.totalSamples += l.length;
          };
          tapNode.connect(workletNode);
          workletNode.connect(silentSink);
          session.captureNode = workletNode;
          session.mode = 'worklet';
          attached = true;
        } catch {
          attached = false;
        }
      }

      if (!attached && typeof ctx.createScriptProcessor === 'function') {
        try {
          const processor = ctx.createScriptProcessor(2048, 2, 2);
          processor.onaudioprocess = (event) => {
            const inBuf = event.inputBuffer;
            if (!inBuf || inBuf.length === 0) return;
            const ch0 = inBuf.getChannelData(0);
            const ch1 = inBuf.numberOfChannels > 1 ? inBuf.getChannelData(1) : ch0;
            const l = new Float32Array(ch0);
            const r = new Float32Array(ch1);
            session.leftChunks.push(l);
            session.rightChunks.push(r);
            session.totalSamples += l.length;
          };
          tapNode.connect(processor);
          processor.connect(silentSink);
          session.captureNode = processor;
          session.mode = 'scriptprocessor';
          attached = true;
        } catch {
          attached = false;
        }
      }

      if (attached) {
        sessions.push(session);
      } else {
        try {
          silentSink.disconnect();
        } catch {
          // ignore
        }
      }
    }

    if (sessions.length === 0) {
      return false;
    }

    this._captureSessions = sessions;
    this._recStartPlayheadSec = Math.max(0, Number(rec.playheadSec) || 0);
    this._recStartPerfMs = performance.now();
    rec.isRecording = true;

    this._clearRecTimer();
    this._recTimer = setInterval(() => {
      if (!rec.isRecording) return;
      const elapsed = Math.max(0, (performance.now() - this._recStartPerfMs) / 1000);
      rec.playheadSec = this._recStartPlayheadSec + elapsed;
      bus.emit('recorder:playhead', {
        playheadSec: rec.playheadSec,
        isPlaying: Boolean(rec.isPlaying),
        isRecording: true,
      });
    }, 45);

    bus.emit('recorder:update', { type: 'record-start' });
    bus.emit('recorder:playhead', {
      playheadSec: rec.playheadSec,
      isPlaying: Boolean(rec.isPlaying),
      isRecording: true,
    });
    return true;
  }

  stopRecording() {
    const rec = this._getRecState();
    this._recSessionId += 1;
    this._clearRecTimer();

    if (this._bounceState) {
      const abortBounce = this._bounceState.abort;
      this._bounceState = null;
      if (typeof abortBounce === 'function') {
        abortBounce();
      }
    }

    const sessions = this._captureSessions;
    this._captureSessions = [];

    if (!rec) return [];

    const wasRecording = Boolean(rec.isRecording);
    rec.isRecording = false;
    const capturedRegions = [];

    for (const session of sessions) {
      try {
        if (session.mode === 'worklet' && session.captureNode?.port) {
          session.captureNode.port.postMessage({ type: 'stop' });
        }
      } catch {
        // ignore
      }
      try {
        if (session.captureNode) {
          session.tapNode.disconnect(session.captureNode);
          if (session.mode === 'scriptprocessor') {
            session.captureNode.onaudioprocess = null;
          }
          session.captureNode.disconnect();
        }
      } catch {
        // ignore disconnect races
      }
      try {
        session.silentSink?.disconnect();
      } catch {
        // ignore
      }

      if (session.totalSamples > 0) {
        const left = concatFloat32Chunks(session.leftChunks, session.totalSamples);
        const right = concatFloat32Chunks(session.rightChunks, session.totalSamples);
        const durationSec = session.totalSamples / session.sampleRate;
        const takeNum = (session.track.regions?.length || 0) + 1;
        const region = {
          id: nextRegionId(),
          name: `${session.track.label} #${takeNum}`,
          startSec: this._recStartPlayheadSec,
          offsetSec: 0,
          durationSec,
          fadeInSec: 0,
          fadeOutSec: 0,
          gain: 1,
          peaks: computePeaks(left, right, 240),
          left,
          right,
          sampleRate: session.sampleRate,
        };
        if (!Array.isArray(session.track.regions)) {
          session.track.regions = [];
        }
        session.track.regions.push(region);
        rec.selectedTrackIndex = session.track.index;
        rec.selectedRegionId = region.id;
        capturedRegions.push(region);
      }
    }

    if (wasRecording || capturedRegions.length > 0) {
      bus.emit('recorder:update', { type: 'record-stop', capturedCount: capturedRegions.length });
      bus.emit('recorder:playhead', {
        playheadSec: rec.playheadSec,
        isPlaying: Boolean(rec.isPlaying),
        isRecording: false,
      });
    }

    return capturedRegions;
  }

  _clearRecTimer() {
    if (this._recTimer) {
      clearInterval(this._recTimer);
      this._recTimer = null;
    }
  }

  _getRegionAudioBuffer(ctx, region) {
    if (!ctx || !region || !region.left || region.left.length === 0) return null;
    const cached = this._audioBufferCache.get(region.left);
    if (cached && cached.sampleRate === (region.sampleRate || ctx.sampleRate)) {
      return cached;
    }
    const sr = Math.max(4000, Math.round(Number(region.sampleRate) || ctx.sampleRate || 48000));
    const len = region.left.length;
    const right = region.right && region.right.length === len ? region.right : region.left;
    const buf = ctx.createBuffer(2, len, sr);
    buf.getChannelData(0).set(region.left);
    buf.getChannelData(1).set(right);
    this._audioBufferCache.set(region.left, buf);
    return buf;
  }

  _buildTrackPlaybackChain(ctx, track, hasSolo) {
    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 160;
    eqLow.gain.value = clamp(track.eqLow, -18, 18);

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1000;
    eqMid.Q.value = 0.8;
    eqMid.gain.value = clamp(track.eqMid, -18, 18);

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 6000;
    eqHigh.gain.value = clamp(track.eqHigh, -18, 18);

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = clamp(track.pan, -1, 1);
    }

    const gainNode = ctx.createGain();
    const audible = !track.mute && (!hasSolo || Boolean(track.solo));
    gainNode.gain.value = audible ? clamp(track.gain, 0, 2) : 0;

    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    if (panner) {
      eqHigh.connect(panner);
      panner.connect(gainNode);
    } else {
      eqHigh.connect(gainNode);
    }
    gainNode.connect(ctx.destination);

    return { input: eqLow, eqLow, eqMid, eqHigh, panner, gainNode };
  }

  syncPlaybackMix() {
    const rec = this._getRecState();
    if (!rec || !rec.isPlaying || this._playbackTrackChains.size === 0) return;
    const ctx = this._getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    const hasSolo = rec.tracks.some((t) => Boolean(t.solo));

    for (const [trackIndex, chain] of this._playbackTrackChains.entries()) {
      const track = this._getTrack(trackIndex);
      if (!track) continue;
      const audible = !track.mute && (!hasSolo || Boolean(track.solo));
      const targetGain = audible ? clamp(track.gain, 0, 2) : 0;
      if (ctx) {
        chain.eqLow.gain.setTargetAtTime(clamp(track.eqLow, -18, 18), now, 0.015);
        chain.eqMid.gain.setTargetAtTime(clamp(track.eqMid, -18, 18), now, 0.015);
        chain.eqHigh.gain.setTargetAtTime(clamp(track.eqHigh, -18, 18), now, 0.015);
        if (chain.panner) {
          chain.panner.pan.setTargetAtTime(clamp(track.pan, -1, 1), now, 0.015);
        }
        chain.gainNode.gain.setTargetAtTime(targetGain, now, 0.015);
      } else {
        chain.gainNode.gain.value = targetGain;
      }
    }
  }

  _clearPlaybackNodes() {
    for (const entry of this._playbackNodes) {
      try {
        entry.source.stop();
      } catch {
        // already stopped
      }
      try {
        entry.source.disconnect();
        entry.gain.disconnect();
      } catch {
        // ignore
      }
    }
    this._playbackNodes = [];

    for (const chain of this._playbackTrackChains.values()) {
      try {
        chain.eqLow.disconnect();
        chain.eqMid.disconnect();
        chain.eqHigh.disconnect();
        chain.panner?.disconnect();
        chain.gainNode.disconnect();
      } catch {
        // ignore
      }
    }
    this._playbackTrackChains.clear();
  }

  _schedulePlaybackCycle(ctx, startTimelineSec) {
    this._clearPlaybackNodes();
    const rec = this._getRecState();
    if (!rec) return;

    const loopActive =
      Boolean(rec.loopEnabled) &&
      Number(rec.loopEndSec) > Number(rec.loopStartSec) + 0.05;
    const windowEndSec = loopActive ? Number(rec.loopEndSec) : Infinity;
    const hasSolo = rec.tracks.some((t) => Boolean(t.solo));
    const baseAudioTime = ctx.currentTime + 0.025;

    for (const track of rec.tracks) {
      if (!Array.isArray(track.regions) || track.regions.length === 0) continue;

      const chain = this._buildTrackPlaybackChain(ctx, track, hasSolo);
      this._playbackTrackChains.set(track.index, chain);

      for (const region of track.regions) {
        const regStart = Math.max(0, Number(region.startSec) || 0);
        const regDur = Math.max(0, Number(region.durationSec) || 0);
        const regEnd = regStart + regDur;
        if (regDur <= 0.002 || regEnd <= startTimelineSec || regStart >= windowEndSec) {
          continue;
        }

        const audioBuf = this._getRegionAudioBuffer(ctx, region);
        if (!audioBuf) continue;

        const baseOffset = Math.max(0, Number(region.offsetSec) || 0);
        const skipInRegion = Math.max(0, startTimelineSec - regStart);
        const clippedEnd = Math.min(regEnd, windowEndSec);
        const playDur = Math.max(0, clippedEnd - Math.max(regStart, startTimelineSec));
        const playOffset = baseOffset + skipInRegion;

        if (playDur <= 0.002 || playOffset >= audioBuf.duration - 0.001) {
          continue;
        }

        const actualPlayDur = Math.min(playDur, audioBuf.duration - playOffset);
        const when = baseAudioTime + Math.max(0, regStart - startTimelineSec);

        const source = ctx.createBufferSource();
        source.buffer = audioBuf;

        const regGain = ctx.createGain();
        const level = clamp(region.gain ?? 1, 0, 4);
        const fi = clamp(region.fadeInSec || 0, 0, regDur);
        const fo = clamp(region.fadeOutSec || 0, 0, regDur);

        // Compute envelope value at the start and end of this scheduled slice
        const evalEnv = (localSec) => {
          let g = 1;
          if (fi > 0.001 && localSec < fi) {
            g = Math.min(g, localSec / fi);
          }
          if (fo > 0.001 && localSec > regDur - fo) {
            g = Math.min(g, (regDur - localSec) / fo);
          }
          return clamp(g, 0, 1) * level;
        };

        const sliceStartLocal = skipInRegion;
        const sliceEndLocal = skipInRegion + actualPlayDur;
        const startVal = evalEnv(sliceStartLocal);
        regGain.gain.setValueAtTime(startVal, when);

        if (fi > 0.001 && sliceStartLocal < fi) {
          const fadeInEndLocal = Math.min(fi, sliceEndLocal);
          const tEnd = when + (fadeInEndLocal - sliceStartLocal);
          regGain.gain.linearRampToValueAtTime(evalEnv(fadeInEndLocal), tEnd);
        }

        const fadeOutStart = regDur - fo;
        if (fo > 0.001 && sliceEndLocal > fadeOutStart) {
          if (sliceStartLocal < fadeOutStart && fadeOutStart > fi + 0.0005) {
            const tHold = when + (fadeOutStart - sliceStartLocal);
            regGain.gain.setValueAtTime(level, tHold);
          }
          regGain.gain.linearRampToValueAtTime(evalEnv(sliceEndLocal), when + actualPlayDur);
        }

        source.connect(regGain);
        regGain.connect(chain.input);
        source.start(when, playOffset, actualPlayDur);
        this._playbackNodes.push({ source, gain: regGain });
      }
    }

    this._playbackCycleStartSec = startTimelineSec;
    this._playbackLoopStartPerfMs = performance.now();
  }

  async startPlayback() {
    const rec = this._getRecState();
    if (!rec) return false;

    this.stopPlayback();

    const maxEnd = this.getMaxDurationSec();
    const loopActive =
      Boolean(rec.loopEnabled) &&
      Number(rec.loopEndSec) > Number(rec.loopStartSec) + 0.05;
    if (maxEnd <= 0.002 && !loopActive) {
      return false;
    }

    const ctx = await this._ensureAudioContext();
    if (!ctx) return false;

    let startSec = Math.max(0, Number(rec.playheadSec) || 0);
    if (loopActive && (startSec < rec.loopStartSec || startSec >= rec.loopEndSec)) {
      startSec = Math.max(0, Number(rec.loopStartSec) || 0);
    } else if (!loopActive && startSec >= maxEnd - 0.01) {
      startSec = 0;
    }

    rec.playheadSec = startSec;
    rec.isPlaying = true;
    const token = ++this._playbackCycleToken;

    this._schedulePlaybackCycle(ctx, startSec);

    this._playbackTimer = setInterval(() => {
      if (!rec.isPlaying || token !== this._playbackCycleToken) return;
      const elapsed = Math.max(0, (performance.now() - this._playbackLoopStartPerfMs) / 1000);
      const pos = this._playbackCycleStartSec + elapsed;
      const curLoopActive =
        Boolean(rec.loopEnabled) &&
        Number(rec.loopEndSec) > Number(rec.loopStartSec) + 0.05;

      if (curLoopActive && pos >= Number(rec.loopEndSec)) {
        const nextStart = Math.max(0, Number(rec.loopStartSec) || 0);
        rec.playheadSec = nextStart;
        this._schedulePlaybackCycle(ctx, nextStart);
      } else if (!curLoopActive && pos >= Math.max(0.05, this.getMaxDurationSec())) {
        rec.playheadSec = 0;
        this.stopPlayback();
        return;
      } else {
        rec.playheadSec = pos;
      }

      bus.emit('recorder:playhead', {
        playheadSec: rec.playheadSec,
        isPlaying: true,
        isRecording: Boolean(rec.isRecording),
      });
    }, 33);

    bus.emit('recorder:update', { type: 'play-start' });
    bus.emit('recorder:playhead', {
      playheadSec: rec.playheadSec,
      isPlaying: true,
      isRecording: Boolean(rec.isRecording),
    });
    return true;
  }

  stopPlayback() {
    const rec = this._getRecState();
    this._playbackCycleToken += 1;
    if (this._playbackTimer) {
      clearInterval(this._playbackTimer);
      this._playbackTimer = null;
    }
    this._clearPlaybackNodes();
    if (rec && rec.isPlaying) {
      rec.isPlaying = false;
      bus.emit('recorder:update', { type: 'play-stop' });
      bus.emit('recorder:playhead', {
        playheadSec: rec.playheadSec,
        isPlaying: false,
        isRecording: Boolean(rec.isRecording),
      });
    }
  }

  async quickBounce(bars, onProgress = null, options = {}) {
    const rec = this._getRecState();
    if (!rec || rec.isRecording) return [];

    const safeBars = Math.max(1, Math.round(Number(bars) || rec.bounceBars || 4));
    const bpm = clamp(this.state?.transport?.bpm || 108, 20, 300);
    const totalSec = safeBars * 4 * (60 / bpm);

    const startTransport =
      options.onStartTransport ||
      this.onTransportStart ||
      (this.scheduler && typeof this.scheduler.start === 'function'
        ? () => this.scheduler.start()
        : null);
    const stopTransport =
      options.onStopTransport ||
      this.onTransportStop ||
      (this.scheduler && typeof this.scheduler.stop === 'function'
        ? () => this.scheduler.stop()
        : null);

    const wasPlaying = Boolean(this.state?.transport?.playing);
    let startedTransport = false;

    rec.playheadSec = Number.isFinite(options.startSec) ? Math.max(0, options.startSec) : 0;

    const startedRec = await this.startRecording();
    if (!startedRec) {
      return [];
    }

    if (!wasPlaying && typeof startTransport === 'function') {
      try {
        startTransport();
        startedTransport = true;
      } catch {
        // continue recording even if scheduler callback fails
      }
    }

    const startMs = performance.now();
    await new Promise((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        clearInterval(tick);
        resolve();
      };

      const tick = setInterval(() => {
        const elapsed = (performance.now() - startMs) / 1000;
        const pct = Math.min(1, elapsed / totalSec);
        if (typeof onProgress === 'function') {
          try {
            onProgress(pct, elapsed, totalSec);
          } catch {
            // ignore UI callback errors
          }
        }
        if (elapsed >= totalSec) {
          done();
        }
      }, 40);

      this._bounceState = { abort: done };
    });

    this._bounceState = null;

    if (typeof onProgress === 'function') {
      try {
        onProgress(1, totalSec, totalSec);
      } catch {
        // ignore
      }
    }

    if (startedTransport && typeof stopTransport === 'function') {
      try {
        stopTransport();
      } catch {
        // ignore
      }
    }

    // stopRecording might already have been called by the user aborting early
    if (rec.isRecording) {
      return this.stopRecording();
    }
    return [];
  }

  async importAudioToTrack(trackIndex, arrayBuffer, name = 'Imported Audio') {
    const track = this._getTrack(trackIndex);
    const rec = this._getRecState();
    if (!track || !rec || !arrayBuffer) return null;

    let left = null;
    let right = null;
    let sampleRate = 48000;

    const ctx = await this._ensureAudioContext().catch(() => null);
    if (ctx && typeof ctx.decodeAudioData === 'function') {
      try {
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        sampleRate = decoded.sampleRate || ctx.sampleRate || 48000;
        const ch0 = decoded.getChannelData(0);
        const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : ch0;
        left = new Float32Array(ch0);
        right = new Float32Array(ch1);
      } catch {
        // Fall through to pure JS PCM WAV decoder
      }
    }

    if (!left) {
      const parsed = decodeWavFallback(arrayBuffer);
      left = parsed.left;
      right = parsed.right;
      sampleRate = parsed.sampleRate;
    }

    const durationSec = left.length / Math.max(1, sampleRate);
    const startSec = Math.max(0, Number(rec.playheadSec) || 0);
    const cleanName = String(name || 'Imported Audio').replace(/\.[^.]+$/, '');

    const region = {
      id: nextRegionId(),
      name: cleanName,
      startSec,
      offsetSec: 0,
      durationSec,
      fadeInSec: 0,
      fadeOutSec: 0,
      gain: 1,
      peaks: computePeaks(left, right, 240),
      left,
      right,
      sampleRate,
    };

    if (!Array.isArray(track.regions)) track.regions = [];
    track.regions.push(region);
    rec.selectedTrackIndex = track.index;
    rec.selectedRegionId = region.id;
    bus.emit('recorder:update', { type: 'import', trackIndex: track.index, regionId: region.id });
    return region;
  }

  trimRegion(trackIndex, regionId, newStartTrimSec, newDurationSec) {
    const { track, region } = this._findRegion(trackIndex, regionId);
    if (!track || !region) return null;

    const sr = Math.max(1, Number(region.sampleRate) || 48000);
    const maxTotalDur = region.left && region.left.length > 0 ? region.left.length / sr : region.durationSec;
    const minDur = Math.min(0.01, maxTotalDur);

    const oldOffset = Math.max(0, Number(region.offsetSec) || 0);
    const requestedOffset =
      newStartTrimSec !== undefined && newStartTrimSec !== null ? Number(newStartTrimSec) : oldOffset;
    const clampedOffset = clamp(requestedOffset, 0, Math.max(0, maxTotalDur - minDur));
    const maxAvailDur = Math.max(minDur, maxTotalDur - clampedOffset);
    const requestedDur =
      newDurationSec !== undefined && newDurationSec !== null ? Number(newDurationSec) : region.durationSec;
    const clampedDur = clamp(requestedDur, minDur, maxAvailDur);

    const delta = clampedOffset - oldOffset;
    region.startSec = Math.max(0, (Number(region.startSec) || 0) + delta);
    region.offsetSec = clampedOffset;
    region.durationSec = clampedDur;

    const fi = Math.max(0, Number(region.fadeInSec) || 0);
    const fo = Math.max(0, Number(region.fadeOutSec) || 0);
    if (fi + fo > clampedDur) {
      const scale = clampedDur / Math.max(1e-6, fi + fo);
      region.fadeInSec = fi * scale;
      region.fadeOutSec = fo * scale;
    }

    region.peaks = computeRegionSlicePeaks(region, 240);
    bus.emit('recorder:update', { type: 'trim', trackIndex: track.index, regionId: region.id });
    return region;
  }

  splitRegion(trackIndex, regionId, splitAtTimelineSec) {
    const { track, region, idx } = this._findRegion(trackIndex, regionId);
    const rec = this._getRecState();
    if (!track || !region || !rec) return null;

    const cut = Number(splitAtTimelineSec);
    const regStart = Number(region.startSec) || 0;
    const regDur = Number(region.durationSec) || 0;
    if (!Number.isFinite(cut) || cut <= regStart + 0.01 || cut >= regStart + regDur - 0.01) {
      return null;
    }

    const leftDur = cut - regStart;
    const rightDur = regDur - leftDur;
    const baseOffset = Number(region.offsetSec) || 0;
    const origFadeOut = Math.max(0, Number(region.fadeOutSec) || 0);

    // Non-destructive split: both halves reference the immutable source Float32 buffers
    // (normalizeRegion allocates fresh buffers so halves stay completely independent).
    const rightRegion = {
      id: nextRegionId(),
      name: `${region.name} (B)`,
      startSec: cut,
      offsetSec: baseOffset + leftDur,
      durationSec: rightDur,
      fadeInSec: 0,
      fadeOutSec: Math.min(origFadeOut, rightDur),
      gain: region.gain ?? 1,
      left: region.left,
      right: region.right,
      sampleRate: region.sampleRate,
      peaks: new Float32Array(240),
    };

    region.durationSec = leftDur;
    region.fadeInSec = Math.min(Math.max(0, Number(region.fadeInSec) || 0), leftDur);
    region.fadeOutSec = 0;

    region.peaks = computeRegionSlicePeaks(region, 240);
    rightRegion.peaks = computeRegionSlicePeaks(rightRegion, 240);

    track.regions.splice(idx + 1, 0, rightRegion);
    rec.selectedTrackIndex = track.index;
    rec.selectedRegionId = rightRegion.id;
    bus.emit('recorder:update', { type: 'split', trackIndex: track.index, regionId: rightRegion.id });
    return [region, rightRegion];
  }

  copyRegion(trackIndex, regionId) {
    const { region } = this._findRegion(trackIndex, regionId);
    const rec = this._getRecState();
    if (!region || !rec) return null;

    const clip = {
      name: region.name,
      offsetSec: Number(region.offsetSec) || 0,
      durationSec: Number(region.durationSec) || 0,
      fadeInSec: Number(region.fadeInSec) || 0,
      fadeOutSec: Number(region.fadeOutSec) || 0,
      gain: region.gain ?? 1,
      sampleRate: region.sampleRate || 48000,
      left: region.left ? new Float32Array(region.left) : new Float32Array(0),
      right: region.right ? new Float32Array(region.right) : new Float32Array(0),
      peaks: region.peaks ? new Float32Array(region.peaks) : new Float32Array(240),
    };
    rec.clipboard = clip;
    bus.emit('recorder:update', { type: 'copy', trackIndex, regionId });
    return clip;
  }

  pasteRegion(trackIndex, atSec) {
    const track = this._getTrack(trackIndex);
    const rec = this._getRecState();
    if (!track || !rec || !rec.clipboard) return null;

    const clip = rec.clipboard;
    const startSec = Math.max(0, Number.isFinite(Number(atSec)) ? Number(atSec) : Number(rec.playheadSec) || 0);
    const pasted = {
      id: nextRegionId(),
      name: clip.name,
      startSec,
      offsetSec: Number(clip.offsetSec) || 0,
      durationSec: Number(clip.durationSec) || 0,
      fadeInSec: Number(clip.fadeInSec) || 0,
      fadeOutSec: Number(clip.fadeOutSec) || 0,
      gain: clip.gain ?? 1,
      sampleRate: clip.sampleRate || 48000,
      left: clip.left ? new Float32Array(clip.left) : new Float32Array(0),
      right: clip.right ? new Float32Array(clip.right) : new Float32Array(0),
      peaks: new Float32Array(240),
    };
    pasted.peaks = computeRegionSlicePeaks(pasted, 240);

    if (!Array.isArray(track.regions)) track.regions = [];
    track.regions.push(pasted);
    rec.selectedTrackIndex = track.index;
    rec.selectedRegionId = pasted.id;
    bus.emit('recorder:update', { type: 'paste', trackIndex: track.index, regionId: pasted.id });
    return pasted;
  }

  duplicateRegion(trackIndex, regionId) {
    const { track, region } = this._findRegion(trackIndex, regionId);
    const rec = this._getRecState();
    if (!track || !region || !rec) return null;

    const dup = {
      id: nextRegionId(),
      name: `${region.name} copy`,
      startSec: (Number(region.startSec) || 0) + (Number(region.durationSec) || 0),
      offsetSec: Number(region.offsetSec) || 0,
      durationSec: Number(region.durationSec) || 0,
      fadeInSec: Number(region.fadeInSec) || 0,
      fadeOutSec: Number(region.fadeOutSec) || 0,
      gain: region.gain ?? 1,
      sampleRate: region.sampleRate || 48000,
      left: region.left ? new Float32Array(region.left) : new Float32Array(0),
      right: region.right ? new Float32Array(region.right) : new Float32Array(0),
      peaks: new Float32Array(240),
    };
    dup.peaks = computeRegionSlicePeaks(dup, 240);

    track.regions.push(dup);
    rec.selectedTrackIndex = track.index;
    rec.selectedRegionId = dup.id;
    bus.emit('recorder:update', { type: 'duplicate', trackIndex: track.index, regionId: dup.id });
    return dup;
  }

  deleteRegion(trackIndex, regionId) {
    const { track, idx } = this._findRegion(trackIndex, regionId);
    const rec = this._getRecState();
    if (!track || idx < 0 || !rec) return false;

    track.regions.splice(idx, 1);
    if (rec.selectedRegionId === regionId) {
      rec.selectedRegionId = null;
    }
    bus.emit('recorder:update', { type: 'delete', trackIndex: track.index, regionId });
    return true;
  }

  normalizeRegion(trackIndex, regionId, targetPeak = 0.95) {
    const { track, region } = this._findRegion(trackIndex, regionId);
    if (!track || !region || !region.left || region.left.length === 0) return null;

    const sr = Math.max(1, Number(region.sampleRate) || 48000);
    const left = region.left;
    const right = region.right || left;
    const startIdx = Math.max(0, Math.floor((Number(region.offsetSec) || 0) * sr));
    const endIdx = Math.min(left.length, Math.ceil(((Number(region.offsetSec) || 0) + (Number(region.durationSec) || 0)) * sr));

    let peak = 0;
    for (let i = startIdx; i < endIdx; i += 1) {
      const al = Number.isFinite(left[i]) ? Math.abs(left[i]) : 0;
      const ar = i < right.length && Number.isFinite(right[i]) ? Math.abs(right[i]) : 0;
      if (al > peak) peak = al;
      if (ar > peak) peak = ar;
    }

    if (peak < 1e-6) return region;

    const scale = clamp(targetPeak, 0.01, 1) / peak;
    const newLeft = new Float32Array(left.length);
    const newRight = new Float32Array(right.length);
    for (let i = 0; i < left.length; i += 1) {
      newLeft[i] = clamp(left[i] * scale, -1, 1);
    }
    for (let i = 0; i < right.length; i += 1) {
      newRight[i] = clamp(right[i] * scale, -1, 1);
    }

    // Replacing arrays keeps split sibling regions untouched and invalidates AudioBuffer cache
    region.left = newLeft;
    region.right = newRight;
    region.gain = 1;
    region.peaks = computeRegionSlicePeaks(region, 240);
    bus.emit('recorder:update', { type: 'normalize', trackIndex: track.index, regionId: region.id });
    return region;
  }

  setRegionFades(trackIndex, regionId, fadeInSec, fadeOutSec) {
    const { track, region } = this._findRegion(trackIndex, regionId);
    if (!track || !region) return null;

    const dur = Math.max(0, Number(region.durationSec) || 0);
    let fi = Math.max(0, Number(fadeInSec) || 0);
    let fo = Math.max(0, Number(fadeOutSec) || 0);
    if (fi + fo > dur && fi + fo > 0) {
      const ratio = dur / (fi + fo);
      fi *= ratio;
      fo *= ratio;
    }

    region.fadeInSec = fi;
    region.fadeOutSec = fo;
    bus.emit('recorder:update', { type: 'fades', trackIndex: track.index, regionId: region.id });
    return region;
  }

  clearTrack(trackIndex) {
    const track = this._getTrack(trackIndex);
    const rec = this._getRecState();
    if (!track || !rec) return false;

    const hadSelected = track.regions.some((r) => r.id === rec.selectedRegionId);
    track.regions = [];
    if (hadSelected) {
      rec.selectedRegionId = null;
    }
    bus.emit('recorder:update', { type: 'clear-track', trackIndex: track.index });
    return true;
  }

  _renderTracksBuffer(candidateTracks, targetSampleRate = 48000, ignoreMuteSolo = false) {
    const rec = this._getRecState();
    const dstRate = Math.max(4000, Math.round(Number(targetSampleRate) || 48000));
    if (!rec || !Array.isArray(candidateTracks) || candidateTracks.length === 0) {
      return { left: new Float32Array(0), right: new Float32Array(0), sampleRate: dstRate, durationSec: 0 };
    }

    const hasSolo = rec.tracks.some((t) => Boolean(t.solo));
    const activeTracks = candidateTracks.filter((track) => {
      if (!track || !Array.isArray(track.regions) || track.regions.length === 0) return false;
      if (ignoreMuteSolo) return true;
      return !track.mute && (!hasSolo || Boolean(track.solo));
    });

    if (activeTracks.length === 0) {
      return { left: new Float32Array(0), right: new Float32Array(0), sampleRate: dstRate, durationSec: 0 };
    }

    let maxEndSec = 0;
    for (const track of activeTracks) {
      for (const region of track.regions) {
        if (!region.left || region.left.length === 0) continue;
        const end = Math.max(0, Number(region.startSec) || 0) + Math.max(0, Number(region.durationSec) || 0);
        if (end > maxEndSec) maxEndSec = end;
      }
    }

    const totalFrames = Math.ceil(maxEndSec * dstRate);
    if (totalFrames <= 0) {
      return { left: new Float32Array(0), right: new Float32Array(0), sampleRate: dstRate, durationSec: 0 };
    }

    const mixL = new Float32Array(totalFrames);
    const mixR = new Float32Array(totalFrames);

    for (const track of activeTracks) {
      const trkL = new Float32Array(totalFrames);
      const trkR = new Float32Array(totalFrames);

      for (const region of track.regions) {
        if (!region.left || region.left.length === 0) continue;
        const srcRate = Math.max(1, Number(region.sampleRate) || dstRate);
        const srcLeft = region.left;
        const srcRight = region.right || srcLeft;

        const offsetSec = Math.max(0, Number(region.offsetSec) || 0);
        const durSec = Math.max(0, Number(region.durationSec) || 0);
        if (durSec <= 0) continue;

        const startSampleSrc = Math.max(0, Math.floor(offsetSec * srcRate));
        const endSampleSrc = Math.min(srcLeft.length, Math.ceil((offsetSec + durSec) * srcRate));
        if (startSampleSrc >= endSampleSrc) continue;

        let clipL = srcLeft.subarray(startSampleSrc, endSampleSrc);
        let clipR = srcRight.subarray(startSampleSrc, Math.min(srcRight.length, endSampleSrc));

        if (srcRate !== dstRate) {
          clipL = resampleLinear(clipL, srcRate, dstRate);
          clipR = resampleLinear(clipR, srcRate, dstRate);
        }

        const dstStart = Math.max(0, Math.round((Number(region.startSec) || 0) * dstRate));
        const clipLen = Math.min(clipL.length, totalFrames - dstStart);
        if (clipLen <= 0) continue;

        const regGain = clamp(region.gain ?? 1, 0, 4);
        const fadeInFrames = Math.max(0, Math.round((Number(region.fadeInSec) || 0) * dstRate));
        const fadeOutFrames = Math.max(0, Math.round((Number(region.fadeOutSec) || 0) * dstRate));
        const totalSliceFrames = Math.max(1, Math.round(durSec * dstRate));

        for (let i = 0; i < clipLen; i += 1) {
          let env = 1;
          if (fadeInFrames > 0 && i < fadeInFrames) {
            env = Math.min(env, i / fadeInFrames);
          }
          if (fadeOutFrames > 0 && i > totalSliceFrames - fadeOutFrames) {
            env = Math.min(env, Math.max(0, (totalSliceFrames - i) / fadeOutFrames));
          }
          const g = regGain * env;
          trkL[dstStart + i] += clipL[i] * g;
          trkR[dstStart + i] += (i < clipR.length ? clipR[i] : clipL[i]) * g;
        }
      }

      applyTrackEqInPlace(trkL, trkR, dstRate, track.eqLow, track.eqMid, track.eqHigh);

      // Equal-power stereo pan law matching Web Audio StereoPannerNode
      const trkGain = clamp(track.gain ?? 1, 0, 2);
      const pan = clamp(track.pan ?? 0, -1, 1);

      if (pan <= 0) {
        const x = pan + 1;
        const cosX = Math.cos(x * Math.PI * 0.5);
        const sinX = Math.sin(x * Math.PI * 0.5);
        for (let i = 0; i < totalFrames; i += 1) {
          const l = trkL[i] * trkGain;
          const r = trkR[i] * trkGain;
          mixL[i] += l + r * cosX;
          mixR[i] += r * sinX;
        }
      } else {
        const x = pan;
        const cosX = Math.cos(x * Math.PI * 0.5);
        const sinX = Math.sin(x * Math.PI * 0.5);
        for (let i = 0; i < totalFrames; i += 1) {
          const l = trkL[i] * trkGain;
          const r = trkR[i] * trkGain;
          mixL[i] += l * cosX;
          mixR[i] += r + l * sinX;
        }
      }
    }

    for (let i = 0; i < totalFrames; i += 1) {
      mixL[i] = clamp(mixL[i], -1, 1);
      mixR[i] = clamp(mixR[i], -1, 1);
    }

    return {
      left: mixL,
      right: mixR,
      sampleRate: dstRate,
      durationSec: totalFrames / dstRate,
    };
  }

  renderMixdownBuffer(targetSampleRate = 48000) {
    const rec = this._getRecState();
    const tracks = rec?.tracks || [];
    return this._renderTracksBuffer(tracks, targetSampleRate, false);
  }

  exportMasterWav(profileIdOrObj, filename) {
    const rec = this._getRecState();
    const profile = resolveProfile(profileIdOrObj, rec?.exportProfile);
    const mix = this.renderMixdownBuffer(profile.sampleRate);
    const wavBuffer = encodeWav(mix.left, mix.right, mix.sampleRate, profile);
    const outName = filename || `synth-aleph-master-${profile.id || 'mix'}.wav`;
    downloadWav(wavBuffer, outName);
    return wavBuffer;
  }

  exportTrackStemWav(trackIndex, profileIdOrObj, filename) {
    const track = this._getTrack(trackIndex);
    if (!track) return null;
    const rec = this._getRecState();
    const profile = resolveProfile(profileIdOrObj, rec?.exportProfile);
    const stem = this._renderTracksBuffer([track], profile.sampleRate, true);
    const wavBuffer = encodeWav(stem.left, stem.right, stem.sampleRate, profile);
    const outName = filename || `synth-aleph-${sanitizeFilename(track.label)}-${profile.id || 'stem'}.wav`;
    downloadWav(wavBuffer, outName);
    return wavBuffer;
  }

  exportAllActiveStems(profileIdOrObj) {
    const rec = this._getRecState();
    if (!rec || !Array.isArray(rec.tracks)) return [];
    const profile = resolveProfile(profileIdOrObj, rec.exportProfile);
    const results = [];

    for (const track of rec.tracks) {
      if (!Array.isArray(track.regions) || track.regions.length === 0) continue;
      const filename = `synth-aleph-${String(track.index + 1).padStart(2, '0')}-${sanitizeFilename(track.label)}-${profile.id || 'stem'}.wav`;
      const arrayBuffer = this.exportTrackStemWav(track.index, profile, filename);
      if (arrayBuffer) {
        results.push({ trackIndex: track.index, label: track.label, filename, arrayBuffer });
      }
    }

    return results;
  }

  dispose() {
    this.stopPlayback();
    this.stopRecording();
  }
}
