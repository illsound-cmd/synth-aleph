// Pure ES module Web MIDI bridge for SYNTHא (zero external dependencies)

function clampInt(val, min, max, fallback = min) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export class MidiBridge {
  constructor() {
    this.access = null;
    this.selectedOutputId = '';
    this.supported =
      typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
    this.lastError = null;
    this._initPromise = null;
    this._activeNotes = new Map(); // `${ch}:${note}` -> count
    this._cleanupTimers = new Set();
    this._stateListeners = new Set();
  }

  async init() {
    if (this.access) {
      return this.getOutputs();
    }
    if (this._initPromise) {
      return this._initPromise;
    }
    if (!this.supported) {
      this.lastError = 'Web MIDI API is not available in this environment';
      return [];
    }

    this._initPromise = navigator
      .requestMIDIAccess({ sysex: false })
      .then((access) => {
        this.access = access;
        this.lastError = null;
        this.access.onstatechange = () => {
          const outputs = this.getOutputs();
          for (const fn of this._stateListeners) {
            try {
              fn(outputs);
            } catch {
              // ignore listener errors
            }
          }
        };
        return this.getOutputs();
      })
      .catch((err) => {
        this.access = null;
        this.lastError = err?.message || String(err);
        this._initPromise = null;
        return [];
      });

    return this._initPromise;
  }

  onStateChange(handler) {
    if (typeof handler !== 'function') return () => {};
    this._stateListeners.add(handler);
    return () => this._stateListeners.delete(handler);
  }

  getOutputs() {
    if (!this.access || !this.access.outputs) return [];
    const list = [];
    for (const output of this.access.outputs.values()) {
      list.push({
        id: String(output.id ?? ''),
        name: output.name || 'MIDI Output',
        manufacturer: output.manufacturer || '',
      });
    }
    return list;
  }

  setOutput(id) {
    this.selectedOutputId = id ? String(id) : '';
    return this._getActiveOutput();
  }

  _getActiveOutput() {
    if (!this.access || !this.access.outputs || !this.selectedOutputId) return null;
    if (typeof this.access.outputs.get === 'function') {
      return this.access.outputs.get(this.selectedOutputId) || null;
    }
    for (const output of this.access.outputs.values()) {
      if (String(output.id) === this.selectedOutputId) return output;
    }
    return null;
  }

  _safeSend(output, bytes, timestampMs) {
    if (!output || typeof output.send !== 'function') return false;
    try {
      if (Number.isFinite(timestampMs)) {
        output.send(bytes, timestampMs);
      } else {
        output.send(bytes);
      }
      return true;
    } catch {
      // Some MIDI drivers reject future timestamps; retry immediately
      try {
        output.send(bytes);
        return true;
      } catch {
        return false;
      }
    }
  }

  sendNote(channel, midi, velocity, durationSec = 0.25, audioDelayMs = 0) {
    const output = this._getActiveOutput();
    if (!output) return false;

    const ch = clampInt(channel, 1, 16, 1) - 1;
    const note = clampInt(midi, 0, 127, 60);
    const vel = clampInt(velocity, 0, 127, 0);
    if (vel <= 0) {
      return this._safeSend(output, [0x80 | ch, note, 0]);
    }

    const delayMs = Math.max(0, Math.min(5000, Number(audioDelayMs) || 0));
    const durMs = Math.max(20, Math.min(15000, (Number(durationSec) || 0.25) * 1000));
    const hasPerf =
      typeof performance !== 'undefined' && typeof performance.now === 'function';
    const onTs = hasPerf ? nowMs() + delayMs : undefined;
    const offTs = hasPerf ? onTs + durMs : undefined;

    const sentOn = this._safeSend(output, [0x90 | ch, note, vel], onTs);
    if (!sentOn) return false;

    const key = `${ch}:${note}`;
    this._activeNotes.set(key, (this._activeNotes.get(key) || 0) + 1);

    if (hasPerf) {
      this._safeSend(output, [0x80 | ch, note, 0], offTs);
      const timerId = setTimeout(() => {
        this._cleanupTimers.delete(timerId);
        const count = this._activeNotes.get(key) || 0;
        if (count <= 1) this._activeNotes.delete(key);
        else this._activeNotes.set(key, count - 1);
      }, Math.ceil(delayMs + durMs + 10));
      this._cleanupTimers.add(timerId);
    } else {
      const timerId = setTimeout(() => {
        this._cleanupTimers.delete(timerId);
        const out = this._getActiveOutput() || output;
        this._safeSend(out, [0x80 | ch, note, 0]);
        const count = this._activeNotes.get(key) || 0;
        if (count <= 1) this._activeNotes.delete(key);
        else this._activeNotes.set(key, count - 1);
      }, Math.ceil(delayMs + durMs));
      this._cleanupTimers.add(timerId);
    }

    return true;
  }

  sendCC(channel, cc, value) {
    const output = this._getActiveOutput();
    if (!output) return false;
    const ch = clampInt(channel, 1, 16, 1) - 1;
    const controller = clampInt(cc, 0, 127, 0);
    const val = clampInt(value, 0, 127, 0);
    return this._safeSend(output, [0xb0 | ch, controller, val]);
  }

  panic() {
    for (const timerId of this._cleanupTimers) {
      clearTimeout(timerId);
    }
    this._cleanupTimers.clear();

    const output = this._getActiveOutput();
    if (output) {
      try {
        if (typeof output.clear === 'function') output.clear();
      } catch {
        // ignore clear unsupported errors
      }
      for (const key of this._activeNotes.keys()) {
        const [chStr, noteStr] = key.split(':');
        const ch = clampInt(chStr, 0, 15, 0);
        const note = clampInt(noteStr, 0, 127, 60);
        this._safeSend(output, [0x80 | ch, note, 0]);
      }
      for (let ch = 0; ch < 16; ch++) {
        this._safeSend(output, [0xb0 | ch, 123, 0]); // All Notes Off
      }
    }
    this._activeNotes.clear();
  }
}
