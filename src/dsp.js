// Pure ES module Web Audio DSP engine for SYNTHא (zero external dependencies)

import {
  GRANULAR_EXCITERS,
  RESONATOR_MODES,
  WAVETABLE_NAMES,
  OSC_B_WAVES,
  LFO_SHAPES,
  FILTER_TYPES,
  FILTER_ROUTINGS,
  MOD_SOURCES,
  MOD_TARGETS,
  SYNTH_PRESETS,
} from './contracts.js';

const NUM_TRACKS = 8;
const MAX_GLOBAL_VOICES = 48;
const MAX_TRACK_VOICES = 12;
const EXCITER_DURATION_SEC = 2.0;
const EXCITER_DEFAULT_SR = 44100;
const METER_FFT_SIZE = 1024;
const METER_CACHE_MS = 8;
const METER_FLOOR_DB = -48;
const METER_MIN_DB = -60;
const METER_DECAY = 0.86;

const RESONATOR_RATIOS = {
  harmonic: [1.0, 2.0, 3.0, 4.0, 5.0, 6.0],
  string: [1.0, 2.002, 3.005, 4.01, 5.02, 6.03],
  bell: [1.0, 2.0, 2.756, 4.07, 5.404, 6.91],
  glass: [1.0, 2.32, 3.85, 5.16, 6.98, 8.85],
  wood: [1.0, 2.57, 4.64, 6.18, 8.05, 10.12],
};

const VALID_WAVES = new Set(['sine', 'triangle', 'sawtooth', 'square']);
const VALID_FILTER_TYPES = new Set(FILTER_TYPES);
const VALID_FILTER_ROUTINGS = new Set(FILTER_ROUTINGS);
const VALID_OSC_B_WAVES = new Set(OSC_B_WAVES);
const VALID_LFO_SHAPES = new Set(LFO_SHAPES);
const VALID_MOD_SOURCES = new Set(MOD_SOURCES);
const VALID_MOD_TARGETS = new Set(MOD_TARGETS);
const VALID_WAVETABLES = new Set(WAVETABLE_NAMES);

function clamp(val, min, max, fallback = min) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampFreq(freq, nyquist = 22050, minHz = 28) {
  const maxHz = Math.max(minHz + 10, nyquist * 0.88);
  return clamp(freq, minHz, maxHz, 220);
}

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeNormalizedPeaks(samples, numBins = 128) {
  const bins = Math.max(8, Math.min(512, Math.floor(Number(numBins) || 128)));
  const out = new Array(bins).fill(0);
  if (!samples || samples.length === 0) return out;

  const len = samples.length;
  const blockSize = len / bins;
  let globalMax = 0;

  for (let i = 0; i < bins; i++) {
    const start = Math.floor(i * blockSize);
    const end = Math.min(len, Math.max(start + 1, Math.floor((i + 1) * blockSize)));
    let peak = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(samples[j]);
      if (v > peak) peak = v;
    }
    out[i] = peak;
    if (peak > globalMax) globalMax = peak;
  }

  if (globalMax > 1e-6) {
    const inv = 1 / globalMax;
    for (let i = 0; i < bins; i++) {
      out[i] = Number((out[i] * inv).toFixed(4));
    }
  }
  return out;
}

function normalizeSoft(data, targetPeak = 0.88) {
  let maxAbs = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs > 1e-6) {
    const scale = targetPeak / maxAbs;
    for (let i = 0; i < data.length; i++) {
      data[i] *= scale;
    }
  }
  return data;
}

function makeTanhCurve(drive = 1.0, samples = 512) {
  const curve = new Float32Array(samples);
  const k = clamp(drive, 0.2, 16, 1.0);
  const norm = Math.tanh(k) || 1;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

function makeBitcrushCurve(amount = 0.5, samples = 1024) {
  const curve = new Float32Array(samples);
  // amount 0 -> ~64 levels (cleanish), amount 1 -> 2 levels (harsh 1-bit edge)
  const levels = Math.max(2, Math.round(2 + (1 - clamp(amount, 0, 1, 0.5)) * 46));
  const half = levels / 2;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = clamp(Math.round(x * half) / half, -1, 1, 0);
  }
  return curve;
}

function makeJawariCurve(jawari = 0.45, samples = 512) {
  // Asymmetric curved-bridge bounce transfer function producing characteristic buzzing overtones
  const curve = new Float32Array(samples);
  const j = clamp(jawari, 0, 1, 0.45);
  const k = 1 + j * 4.5;
  const asym = 0.28 * j;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    const buzz = x > -0.05 ? Math.tanh((x + asym) * k) - Math.tanh(asym * k) : Math.tanh(x * (1 + j * 1.2));
    curve[i] = clamp(buzz, -1, 1, 0);
  }
  return curve;
}

function makeFmFeedbackCurve(feedback = 0.15, samples = 256) {
  // Soft asymmetric waveshaper emulating DX-style operator self-feedback harmonics without unstable delay cycles
  const curve = new Float32Array(samples);
  const fb = clamp(feedback, 0, 1, 0);
  const k = 1 + fb * 5.2;
  const skew = fb * 0.35;
  const norm = Math.tanh(k) || 1;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * k + x * x * skew * k) / norm;
  }
  return curve;
}

function dbFromAmp(amp) {
  const safe = Math.max(Number(amp) || 0, 1e-4);
  return clamp(20 * Math.log10(safe), METER_MIN_DB, 0, METER_MIN_DB);
}

function ampToMeterNorm(amp) {
  const db = dbFromAmp(amp);
  return clamp((db - METER_FLOOR_DB) / Math.abs(METER_FLOOR_DB), 0, 1, 0);
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function makeWavefoldCurve(amount = 0.0, samples = 1024) {
  const curve = new Float32Array(samples);
  const amt = clamp(amount, 0, 1, 0);
  const foldDrive = 1 + amt * 5.2;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    if (amt <= 0.005) {
      curve[i] = x;
    } else {
      const driven = x * foldDrive;
      const sFold = Math.sin(driven * Math.PI * 0.5);
      const tFold = (2 / Math.PI) * Math.asin(Math.max(-1, Math.min(1, sFold)));
      const blended = sFold * (1 - amt * 0.35) + tFold * (amt * 0.35);
      curve[i] = clamp(Math.tanh(blended * (1.05 + amt * 0.35)), -1, 1, 0);
    }
  }
  return curve;
}

function makeWhiteNoiseData(sampleRate = EXCITER_DEFAULT_SR, durationSec = 2.0) {
  const len = Math.max(2048, Math.floor(sampleRate * durationSec));
  const data = new Float32Array(len);
  const rng = createMulberry32(819103);
  for (let i = 0; i < len; i++) {
    data[i] = rng() * 2 - 1;
  }
  return data;
}

function makeShLfoData(sampleRate = EXCITER_DEFAULT_SR, steps = 32) {
  const stepLen = Math.max(64, Math.floor(sampleRate / 16));
  const len = stepLen * steps;
  const data = new Float32Array(len);
  const rng = createMulberry32(524287);
  for (let s = 0; s < steps; s++) {
    const v = rng() * 2 - 1;
    const base = s * stepLen;
    for (let i = 0; i < stepLen; i++) {
      data[base + i] = v;
    }
  }
  return data;
}

function evalLfoInstant(lfo, timeSec, idx = 0) {
  if (!lfo) return 0;
  const shape = VALID_LFO_SHAPES.has(lfo.shape) ? lfo.shape : 'sine';
  const rate = clamp(lfo.rate, 0.05, 16, 0.5);
  const depth = clamp(lfo.depth, 0, 1, 0);
  if (depth <= 0.0001) return 0;

  const phaseOffset = idx * 0.27;
  const rawPhase = rate * timeSec + phaseOffset;
  let val = 0;
  if (shape === 'sine') {
    val = Math.sin(2 * Math.PI * rawPhase);
  } else if (shape === 'triangle') {
    val = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * rawPhase));
  } else if (shape === 'sawtooth') {
    const frac = rawPhase - Math.floor(rawPhase);
    val = frac * 2 - 1;
  } else {
    // Stepped sample-and-hold pseudo-random
    const bucket = Math.floor(rawPhase) + idx * 173;
    let h = Math.imul(bucket ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    val = ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  }
  return clamp(val * depth, -1, 1, 0);
}

function buildFormantImag(len, peaks) {
  const imag = new Float32Array(len);
  for (let n = 1; n < len; n++) {
    let w = 0;
    for (const pk of peaks) {
      const d = (n - pk.h) / pk.bw;
      w += pk.a * Math.exp(-0.5 * d * d);
    }
    imag[n] = w * (1 / Math.pow(n, 0.35));
  }
  return imag;
}

function buildFoldedTriangleCoeffs(len, drive = 3.6) {
  const N = 256;
  const wave = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const p = i / N;
    const tri = p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
    wave[i] = Math.sin(tri * drive);
  }
  const real = new Float32Array(len);
  const imag = new Float32Array(len);
  for (let k = 1; k < len; k++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < N; i++) {
      const ang = (2 * Math.PI * k * i) / N;
      re += wave[i] * Math.cos(ang);
      im += wave[i] * Math.sin(ang);
    }
    real[k] = (2 * re) / N;
    imag[k] = (2 * im) / N;
  }
  return { real, imag };
}

function normalizeWaveCoeffs(real, imag) {
  let sumSq = 0;
  for (let i = 1; i < real.length; i++) {
    sumSq += real[i] * real[i] + imag[i] * imag[i];
  }
  const mag = Math.sqrt(sumSq);
  if (mag > 1e-6) {
    const inv = 1 / mag;
    for (let i = 1; i < real.length; i++) {
      real[i] *= inv;
      imag[i] *= inv;
    }
  }
  real[0] = 0;
  imag[0] = 0;
  return { real, imag };
}

function buildWavetablePairCoeffs(name) {
  const H = 33; // harmonics 1..32
  const r0 = new Float32Array(H);
  const i0 = new Float32Array(H);
  const r1 = new Float32Array(H);
  const i1 = new Float32Array(H);

  switch (name) {
    case 'sine':
      i0[1] = 1.0;
      i1[1] = 0.9;
      i1[2] = 0.34;
      i1[3] = 0.24;
      i1[4] = 0.12;
      i1[5] = 0.14;
      i1[7] = 0.08;
      break;
    case 'saw':
      for (let n = 1; n < H; n++) {
        const roll = Math.exp(-Math.max(0, n - 20) * 0.14);
        i0[n] = (1 / n) * roll;
        i1[n] = (1 / Math.pow(n, 0.68)) * (0.65 + 0.35 * Math.sin(n * 0.85)) * roll;
        r1[n] = (0.18 / Math.pow(n, 0.9)) * Math.cos(n * 0.55) * roll;
      }
      break;
    case 'pulse':
      for (let n = 1; n < H; n++) {
        if (n % 2 === 1) i0[n] = 1 / n;
        // Narrow ~16% duty-cycle pulse for morph target
        r1[n] = (Math.sin(n * Math.PI * 0.16) / (n * 0.5)) * 0.95;
      }
      break;
    case 'glass':
      i0[1] = 1.0;
      i0[3] = 0.36;
      i0[5] = 0.22;
      i0[8] = 0.19;
      i0[11] = 0.15;
      i0[15] = 0.11;
      r0[19] = 0.07;

      i1[1] = 0.68;
      i1[4] = 0.34;
      i1[7] = 0.32;
      i1[9] = 0.24;
      i1[13] = 0.21;
      i1[18] = 0.16;
      r1[23] = 0.13;
      i1[27] = 0.09;
      break;
    case 'formant':
      i0.set(
        buildFormantImag(H, [
          { h: 1, bw: 1.0, a: 0.45 },
          { h: 3, bw: 1.4, a: 1.0 },
          { h: 7, bw: 1.8, a: 0.68 },
          { h: 13, bw: 2.0, a: 0.24 },
        ])
      );
      i1.set(
        buildFormantImag(H, [
          { h: 1, bw: 1.0, a: 0.32 },
          { h: 2, bw: 1.2, a: 0.52 },
          { h: 10, bw: 1.9, a: 1.0 },
          { h: 16, bw: 2.4, a: 0.72 },
          { h: 22, bw: 2.2, a: 0.28 },
        ])
      );
      break;
    case 'bell':
      i0[1] = 0.92;
      i0[2] = 0.46;
      r0[3] = 0.44;
      i0[4] = 0.32;
      r0[6] = 0.28;
      i0[7] = 0.22;
      r0[10] = 0.16;
      i0[14] = 0.12;

      i1[1] = 0.6;
      r1[3] = 0.48;
      i1[5] = 0.42;
      r1[8] = 0.34;
      i1[11] = 0.3;
      r1[13] = 0.26;
      i1[17] = 0.22;
      r1[21] = 0.17;
      i1[26] = 0.12;
      break;
    case 'fold_tri': {
      for (let n = 1; n < H; n += 2) {
        const sign = ((n - 1) / 2) % 2 === 0 ? 1 : -1;
        i0[n] = sign / (n * n);
      }
      const folded = buildFoldedTriangleCoeffs(H, 4.1);
      r1.set(folded.real);
      i1.set(folded.imag);
      break;
    }
    case 'biospectral':
    default: {
      const fib = [1, 2, 3, 5, 8, 13, 21];
      for (let k = 0; k < fib.length; k++) {
        const h = fib[k];
        if (h < H) {
          i0[h] = 1 / Math.pow(k + 1, 0.72);
          r0[h] = 0.18 / Math.pow(k + 1, 0.85);
        }
      }
      const dense = [1, 2, 4, 6, 9, 12, 16, 20, 25, 31];
      for (let k = 0; k < dense.length; k++) {
        const h = dense[k];
        if (h < H) {
          i1[h] = (0.95 / Math.pow(k + 1, 0.62)) * (k % 2 === 0 ? 1 : -0.75);
          r1[h] = 0.28 / Math.pow(k + 1, 0.78);
        }
      }
      break;
    }
  }

  return {
    base: normalizeWaveCoeffs(r0, i0),
    morph: normalizeWaveCoeffs(r1, i1),
  };
}

function readAnalyserTimeDomain(analyser, target) {
  if (!analyser || !target) return false;
  if (typeof analyser.getFloatTimeDomainData === 'function') {
    analyser.getFloatTimeDomainData(target);
    return true;
  }
  if (typeof analyser.getByteTimeDomainData === 'function') {
    const u8 = new Uint8Array(target.length);
    analyser.getByteTimeDomainData(u8);
    for (let i = 0; i < target.length; i++) target[i] = (u8[i] - 128) / 128;
    return true;
  }
  return false;
}

function measurePeakRms(buf) {
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < buf.length; i++) {
    const s = buf[i];
    const a = Math.abs(s);
    if (a > peak) peak = a;
    sumSq += s * s;
  }
  return { peak, rms: Math.sqrt(sumSq / Math.max(1, buf.length)) };
}

function synthesizeExciterData(exciterName, sampleRate = EXCITER_DEFAULT_SR, durationSec = EXCITER_DURATION_SEC) {
  const len = Math.max(1024, Math.floor(sampleRate * durationSec));
  const data = new Float32Array(len);
  const rng = createMulberry32(
    exciterName === 'acoustic_bow'
      ? 104729
      : exciterName === 'metallic_shimmer'
        ? 224737
        : exciterName === 'pink_noise'
          ? 350377
          : exciterName === 'harmonic_organ'
            ? 479909
            : 611953
  );

  if (exciterName === 'acoustic_bow') {
    const baseFreq = 146.83; // D3 rich bowed bed
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const vib = Math.sin(2 * Math.PI * 5.1 * t) * 0.004;
      const phase = 2 * Math.PI * baseFreq * (t + vib / (2 * Math.PI * 5.1));
      let s = 0;
      for (let h = 1; h <= 9; h++) {
        const amp = (1 / Math.pow(h, 1.15)) * (0.75 + 0.25 * Math.sin(2 * Math.PI * (0.35 + h * 0.13) * t));
        s += Math.sin(phase * h + h * 0.4) * amp;
      }
      // Subtle rosin scrape texture
      const noise = rng() * 2 - 1;
      lp = lp * 0.86 + noise * 0.14;
      const bowEnv = 0.72 + 0.28 * Math.sin(Math.PI * (t / durationSec));
      data[i] = (s * 0.42 + lp * 0.32) * bowEnv;
    }
  } else if (exciterName === 'metallic_shimmer') {
    const partials = [
      { f: 220, a: 0.45, d: 0.45 },
      { f: 220 * 2.756, a: 0.36, d: 0.32 },
      { f: 220 * 5.404, a: 0.28, d: 0.22 },
      { f: 220 * 8.93, a: 0.2, d: 0.16 },
      { f: 220 * 13.34, a: 0.14, d: 0.1 },
      { f: 311.13 * 2.01, a: 0.22, d: 0.38 },
    ];
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      let s = 0;
      for (let p = 0; p < partials.length; p++) {
        const pt = partials[p];
        const beat = 0.65 + 0.35 * Math.sin(2 * Math.PI * (0.9 + p * 0.47) * t);
        const swell = 0.55 + 0.45 * Math.sin(2 * Math.PI * (0.28 + pt.d) * t + p);
        s += Math.sin(2 * Math.PI * pt.f * t + p * 1.1) * pt.a * beat * swell;
      }
      const sparkle = (rng() * 2 - 1) * 0.08 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 11.3 * t));
      data[i] = s * 0.5 + sparkle;
    }
  } else if (exciterName === 'pink_noise') {
    // Paul Kellet refined pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      const t = i / sampleRate;
      const breath = 0.68 + 0.32 * Math.sin(2 * Math.PI * 0.65 * t);
      data[i] = pink * breath;
    }
  } else if (exciterName === 'harmonic_organ') {
    const baseFreq = 196.0; // G3 drawbar bed
    const drawbars = [
      { mult: 0.5, a: 0.45 },
      { mult: 1.0, a: 0.8 },
      { mult: 1.5, a: 0.35 },
      { mult: 2.0, a: 0.55 },
      { mult: 3.0, a: 0.3 },
      { mult: 4.0, a: 0.28 },
      { mult: 6.0, a: 0.16 },
      { mult: 8.0, a: 0.12 },
    ];
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const rotary = 0.8 + 0.2 * Math.sin(2 * Math.PI * 4.2 * t);
      let s = 0;
      for (let d = 0; d < drawbars.length; d++) {
        const db = drawbars[d];
        const drift = Math.sin(2 * Math.PI * (0.25 + d * 0.09) * t) * 0.002;
        s += Math.sin(2 * Math.PI * baseFreq * db.mult * (t + drift)) * db.a;
      }
      data[i] = s * 0.28 * rotary;
    }
  } else {
    // 'wood_mallet': rhythmic marimba/woodblock burst train across the 2s buffer
    const strikeTimes = [0.02, 0.28, 0.57, 0.84, 1.15, 1.46, 1.72];
    const basePitches = [261.63, 329.63, 293.66, 392.0, 220.0, 349.23, 277.18];
    for (let sIdx = 0; sIdx < strikeTimes.length; sIdx++) {
      const startSample = Math.floor(strikeTimes[sIdx] * sampleRate);
      const f0 = basePitches[sIdx];
      const hitLen = Math.min(len - startSample, Math.floor(0.28 * sampleRate));
      for (let k = 0; k < hitLen; k++) {
        const lt = k / sampleRate;
        const env = Math.exp(-lt * 16) * (1 - Math.exp(-lt * 900));
        const body =
          Math.sin(2 * Math.PI * f0 * lt) * 0.6 +
          Math.sin(2 * Math.PI * f0 * 3.99 * lt) * 0.35 * Math.exp(-lt * 28) +
          Math.sin(2 * Math.PI * f0 * 9.2 * lt) * 0.14 * Math.exp(-lt * 65);
        const knock = (rng() * 2 - 1) * 0.32 * Math.exp(-lt * 160);
        data[startSample + k] += (body + knock) * env;
      }
    }
  }

  // Smooth loop-edge fade (8ms) to avoid clicks inside grains wrapping over endpoints
  const fade = Math.min(Math.floor(sampleRate * 0.008), Math.floor(len * 0.05));
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    data[i] *= g;
    data[len - 1 - i] *= g;
  }

  return normalizeSoft(data, 0.86);
}

function synthesizeKarplusStrong({
  sampleRate,
  freqHz,
  durationSec,
  decaySec = 0.85,
  damping = 0.36,
  hardness = 0.58,
  pluckPos = 0.26,
  jawari = 0,
}) {
  const sr = Math.max(8000, Number(sampleRate) || EXCITER_DEFAULT_SR);
  const safeFreq = clamp(freqHz, 32, Math.min(4800, sr * 0.28), 220);
  const len = Math.max(1024, Math.min(Math.floor(sr * 4.5), Math.floor(sr * clamp(durationSec, 0.25, 4.5, 1.2))));
  const out = new Float32Array(len);

  const periodFloat = sr / safeFreq;
  const delayInt = Math.max(2, Math.floor(periodFloat));
  const frac = periodFloat - delayInt;
  // Delay line buffer with room for fractional linear interpolation
  const ringLen = delayInt + 2;
  const ring = new Float32Array(ringLen);

  // Excitation seed (deterministic per frequency so timbre is consistent)
  const rng = createMulberry32(Math.round(safeFreq * 100) + Math.round(pluckPos * 997));
  const rawExcite = new Float32Array(delayInt);
  let pickLp = 0;
  const pickAlpha = clamp(0.12 + hardness * 0.82, 0.08, 0.96, 0.58);
  for (let i = 0; i < delayInt; i++) {
    const w = rng() * 2 - 1;
    pickLp = pickLp + pickAlpha * (w - pickLp);
    rawExcite[i] = pickLp;
  }

  // Pluck-position comb notch filter
  const combDelay = Math.max(1, Math.min(delayInt - 1, Math.round(clamp(pluckPos, 0.04, 0.96, 0.26) * delayInt)));
  for (let i = 0; i < delayInt; i++) {
    const j = i >= combDelay ? i - combDelay : i;
    const notched = i >= combDelay ? rawExcite[i] - 0.85 * rawExcite[j] : rawExcite[i];
    // Gentle triangular window to remove DC click at pluck start
    ring[i] = notched;
  }
  // Remove DC offset from excitation
  let mean = 0;
  for (let i = 0; i < delayInt; i++) mean += ring[i];
  mean /= delayInt;
  for (let i = 0; i < delayInt; i++) ring[i] -= mean;

  // Per-period decay gain matched to decaySec (-60dB tail)
  const safeDecay = clamp(decaySec, 0.08, 8.0, 0.85);
  const periodsInDecay = Math.max(1, safeDecay * safeFreq);
  const feedback = clamp(Math.pow(0.001, 1 / periodsInDecay), 0.72, 0.9985, 0.985);
  const dampCoeff = clamp(0.04 + (1 - damping) * 0.44, 0.04, 0.48, 0.3);
  const jawariAmt = clamp(jawari, 0, 1, 0);

  let writeIdx = delayInt % ringLen;
  let prevFiltered = 0;
  let prevSample = 0;

  for (let i = 0; i < len; i++) {
    // Fractional read index behind writeIdx
    const r0Float = writeIdx - delayInt;
    const r0 = ((r0Float % ringLen) + ringLen) % ringLen;
    const r1 = (r0 + 1) % ringLen;
    const delayed = ring[r0] * (1 - frac) + ring[r1] * frac;

    // One-pole Karplus-Strong damping filter
    let next = prevFiltered + dampCoeff * (delayed - prevFiltered);
    prevFiltered = next;

    // Optional Jawari curved-bridge nonlinear buzzing reflection for tamboura
    if (jawariAmt > 0.01) {
      const thresh = 0.24 - jawariAmt * 0.16;
      if (next > thresh) {
        next = thresh + (next - thresh) * (0.45 - jawariAmt * 0.28) - jawariAmt * 0.09 * Math.sin(next * 14);
      } else if (next < -0.55) {
        next = -0.55 + (next + 0.55) * 0.6;
      }
      // Subtle high-harmonic shimmer injection via soft rectification
      const buzz = Math.max(0, next) - prevSample * 0.2;
      next = next * (1 - jawariAmt * 0.14) + Math.tanh(buzz * (1.8 + jawariAmt * 2.5)) * (jawariAmt * 0.16);
    }

    prevSample = delayed;
    const outVal = next * feedback;
    ring[writeIdx] = clamp(outVal, -1.5, 1.5, 0);
    writeIdx = (writeIdx + 1) % ringLen;
    out[i] = delayed;
  }

  // Smooth 10ms tail fade-out
  const fadeOut = Math.min(Math.floor(sr * 0.012), Math.floor(len * 0.1));
  for (let i = 0; i < fadeOut; i++) {
    out[len - 1 - i] *= i / fadeOut;
  }

  return normalizeSoft(out, 0.85);
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.strips = [];
    this.masterSum = null;
    this.masterTap = null;
    this.masterGain = null;
    this.eqLow = null;
    this.eqMid = null;
    this.eqHigh = null;
    this.widthMidGain = null;
    this.widthSideGain = null;
    this.widthSideNegGain = null;
    this.softClip = null;
    this.limiter = null;
    this.masterAnalyser = null;
    this.masterSplitter = null;
    this.masterAnalyserL = null;
    this.masterAnalyserR = null;

    this.auxAInput = null;
    this.auxADamp = null;
    this.auxAConvolver = null;
    this.auxAReturn = null;
    this.auxBInput = null;
    this.auxBDelayL = null;
    this.auxBDelayR = null;
    this.auxBToneL = null;
    this.auxBToneR = null;
    this.auxBFbL = null;
    this.auxBFbR = null;
    this.auxBReturn = null;
    this.auxTap = null;
    this.auxAnalyser = null;

    this._reverbKey = '';
    this._builtInRaw = new Map();
    this._builtInBuffers = new Map();
    this._builtInPeaks = new Map();
    this._customSamples = new Map(); // trackId -> { name, sampleRate, durationSec, peaks, buffer, raw }
    this._ksCache = new Map();
    this._wavetables = new Map(); // name -> { base: PeriodicWave, morph: PeriodicWave }
    this._noiseBuffer = null;
    this._shBuffer = null;
    this._activeVoices = new Set();
    this._waveformScratch = null;
    this._spectrumScratch = null;
    this._meterScratch = new Float32Array(METER_FFT_SIZE);
    this._meterScratchL = new Float32Array(METER_FFT_SIZE);
    this._meterScratchR = new Float32Array(METER_FFT_SIZE);
    this._auxMeterScratch = new Float32Array(METER_FFT_SIZE);
    this._trackMeterScratch = new Float32Array(METER_FFT_SIZE);
    this._trackWaveformScratches = Array.from({ length: NUM_TRACKS }, () => new Float32Array(METER_FFT_SIZE));
    this._trackSpectrumScratches = Array.from({ length: NUM_TRACKS }, () => new Uint8Array(METER_FFT_SIZE / 2));

    this._trackPeakSmooth = new Array(NUM_TRACKS).fill(0);
    this._trackIsMidi = new Array(NUM_TRACKS).fill(false);
    this._trackAudible = new Array(NUM_TRACKS).fill(true);
    this._notePulse = new Float32Array(NUM_TRACKS);
    this._notePulseAt = new Float64Array(NUM_TRACKS);
    this._masterPeakSmooth = 0;
    this._masterPeakSmoothL = 0;
    this._masterPeakSmoothR = 0;
    this._auxPeakSmooth = 0;
    this._lastMeterTimeMs = -Infinity;
    this._meterCache = null;

    this._soundProteinMode = true;
    this._soundProteinDepth = 0.45;
    this._lastBpm = 108;

    this._initialized = false;
  }

  _ensureBuiltInRaw(exciterName, sampleRate = EXCITER_DEFAULT_SR) {
    const safeName = GRANULAR_EXCITERS.includes(exciterName) ? exciterName : 'acoustic_bow';
    const key = `${safeName}@${sampleRate}`;
    if (!this._builtInRaw.has(key)) {
      const data = synthesizeExciterData(safeName, sampleRate, EXCITER_DURATION_SEC);
      this._builtInRaw.set(key, data);
      this._builtInPeaks.set(`${safeName}:128`, computeNormalizedPeaks(data, 128));
    }
    return this._builtInRaw.get(key);
  }

  _ensureBuiltInBuffer(exciterName) {
    if (!this.ctx) return null;
    const safeName = GRANULAR_EXCITERS.includes(exciterName) ? exciterName : 'acoustic_bow';
    if (this._builtInBuffers.has(safeName)) {
      return this._builtInBuffers.get(safeName);
    }
    const raw = this._ensureBuiltInRaw(safeName, this.ctx.sampleRate);
    const buf = this.ctx.createBuffer(1, raw.length, this.ctx.sampleRate);
    buf.getChannelData(0).set(raw);
    this._builtInBuffers.set(safeName, buf);
    return buf;
  }

  getExciterPeaks(exciterName = 'acoustic_bow', numBins = 128) {
    const safeName = GRANULAR_EXCITERS.includes(exciterName) ? exciterName : 'acoustic_bow';
    const bins = Math.max(8, Math.min(512, Math.floor(Number(numBins) || 128)));
    const cacheKey = `${safeName}:${bins}`;
    if (this._builtInPeaks.has(cacheKey)) {
      return this._builtInPeaks.get(cacheKey).slice();
    }
    const sr = this.ctx ? this.ctx.sampleRate : EXCITER_DEFAULT_SR;
    const raw = this._ensureBuiltInRaw(safeName, sr);
    const peaks = computeNormalizedPeaks(raw, bins);
    this._builtInPeaks.set(cacheKey, peaks);
    return peaks.slice();
  }

  _ensureWavetables() {
    if (!this.ctx || typeof this.ctx.createPeriodicWave !== 'function') return false;
    if (this._wavetables.size === WAVETABLE_NAMES.length) return true;
    for (const name of WAVETABLE_NAMES) {
      if (this._wavetables.has(name)) continue;
      const coeffs = buildWavetablePairCoeffs(name);
      try {
        const base = this.ctx.createPeriodicWave(coeffs.base.real, coeffs.base.imag);
        const morph = this.ctx.createPeriodicWave(coeffs.morph.real, coeffs.morph.imag);
        this._wavetables.set(name, { base, morph });
      } catch {
        // fallback handled in _triggerHybrid
      }
    }
    return this._wavetables.size > 0;
  }

  _ensureNoiseBuffer() {
    if (!this.ctx) return null;
    if (this._noiseBuffer) return this._noiseBuffer;
    const raw = makeWhiteNoiseData(this.ctx.sampleRate, 2.0);
    const buf = this.ctx.createBuffer(1, raw.length, this.ctx.sampleRate);
    buf.getChannelData(0).set(raw);
    this._noiseBuffer = buf;
    return buf;
  }

  _ensureShBuffer() {
    if (!this.ctx) return null;
    if (this._shBuffer) return this._shBuffer;
    const raw = makeShLfoData(this.ctx.sampleRate, 32);
    const buf = this.ctx.createBuffer(1, raw.length, this.ctx.sampleRate);
    buf.getChannelData(0).set(raw);
    this._shBuffer = buf;
    return buf;
  }

  async ensureRunning() {
    if (typeof window === 'undefined' && typeof globalThis === 'undefined') return null;
    const AudioCtx =
      (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) ||
      (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext)) ||
      null;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this._buildGraph();
      this._ensureWavetables();
      for (const name of GRANULAR_EXCITERS) {
        this._ensureBuiltInBuffer(name);
      }
      this._initialized = true;
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // user gesture may still be required
      }
    }
    return this.ctx;
  }

  _buildGraph() {
    const ctx = this.ctx;
    if (!ctx) return;

    // Master summing & 3-band EQ
    this.masterSum = ctx.createGain();
    this.masterSum.gain.value = 0.85;

    this.eqLow = ctx.createBiquadFilter();
    this.eqLow.type = 'lowshelf';
    this.eqLow.frequency.value = 140;
    this.eqLow.gain.value = 0;

    this.eqMid = ctx.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 1200;
    this.eqMid.Q.value = 1.0;
    this.eqMid.gain.value = 0;

    this.eqHigh = ctx.createBiquadFilter();
    this.eqHigh.type = 'highshelf';
    this.eqHigh.frequency.value = 6500;
    this.eqHigh.gain.value = 0;

    // True Mid/Side stereo width matrix:
    // M = 0.5*(L+R), S = 0.5*(L-R), outL = M + w*S, outR = M - w*S
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);

    const mL = ctx.createGain();
    mL.gain.value = 0.5;
    const mR = ctx.createGain();
    mR.gain.value = 0.5;
    const midSum = ctx.createGain();
    midSum.gain.value = 1.0;

    const sL = ctx.createGain();
    sL.gain.value = 0.5;
    const sR = ctx.createGain();
    sR.gain.value = -0.5;
    const sideSum = ctx.createGain();
    sideSum.gain.value = 1.0;

    this.widthMidGain = ctx.createGain();
    this.widthMidGain.gain.value = 1.0;
    this.widthSideGain = ctx.createGain();
    this.widthSideGain.gain.value = 1.0;
    this.widthSideNegGain = ctx.createGain();
    this.widthSideNegGain.gain.value = -1.0;

    split.connect(mL, 0);
    split.connect(mR, 1);
    mL.connect(midSum);
    mR.connect(midSum);

    split.connect(sL, 0);
    split.connect(sR, 1);
    sL.connect(sideSum);
    sR.connect(sideSum);

    midSum.connect(this.widthMidGain);
    sideSum.connect(this.widthSideGain);
    sideSum.connect(this.widthSideNegGain);

    this.widthMidGain.connect(merge, 0, 0);
    this.widthSideGain.connect(merge, 0, 0);
    this.widthMidGain.connect(merge, 0, 1);
    this.widthSideNegGain.connect(merge, 0, 1);

    // Master soft clip + limiter + output gain + tap
    this.softClip = ctx.createWaveShaper();
    this.softClip.curve = makeTanhCurve(1.25, 512);
    this.softClip.oversample = '2x';

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1.5;
    this.limiter.knee.value = 4;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.12;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.85;

    this.masterTap = ctx.createGain();
    this.masterTap.gain.value = 1.0;

    this.masterAnalyser = ctx.createAnalyser();
    this.masterAnalyser.fftSize = METER_FFT_SIZE;
    this.masterAnalyser.smoothingTimeConstant = 0.68;
    this._waveformScratch = new Float32Array(this.masterAnalyser.fftSize);
    this._spectrumScratch = new Uint8Array(this.masterAnalyser.frequencyBinCount);

    this.masterSplitter = ctx.createChannelSplitter(2);
    this.masterAnalyserL = ctx.createAnalyser();
    this.masterAnalyserL.fftSize = METER_FFT_SIZE;
    this.masterAnalyserL.smoothingTimeConstant = 0.68;
    this.masterAnalyserR = ctx.createAnalyser();
    this.masterAnalyserR.fftSize = METER_FFT_SIZE;
    this.masterAnalyserR.smoothingTimeConstant = 0.68;

    this.masterSum.connect(this.eqLow);
    this.eqLow.connect(this.eqMid);
    this.eqMid.connect(this.eqHigh);
    this.eqHigh.connect(split);
    merge.connect(this.softClip);
    this.softClip.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(this.masterTap);
    this.masterTap.connect(this.masterAnalyser);
    this.masterTap.connect(this.masterSplitter);
    this.masterSplitter.connect(this.masterAnalyserL, 0);
    this.masterSplitter.connect(this.masterAnalyserR, 1);
    this.masterTap.connect(ctx.destination);

    // Aux return bus tap + analyser
    this.auxTap = ctx.createGain();
    this.auxTap.gain.value = 1.0;
    this.auxAnalyser = ctx.createAnalyser();
    this.auxAnalyser.fftSize = METER_FFT_SIZE;
    this.auxAnalyser.smoothingTimeConstant = 0.68;
    this.auxTap.connect(this.auxAnalyser);

    this._lastMeterTimeMs = -Infinity;
    this._meterCache = null;

    // Aux A: Convolution stereo reverb
    this.auxAInput = ctx.createGain();
    this.auxAInput.gain.value = 1.0;
    this.auxADamp = ctx.createBiquadFilter();
    this.auxADamp.type = 'lowpass';
    this.auxADamp.frequency.value = 5200;
    this.auxAConvolver = ctx.createConvolver();
    this.auxAReturn = ctx.createGain();
    this.auxAReturn.gain.value = 0.65;

    this.auxAInput.connect(this.auxADamp);
    this.auxADamp.connect(this.auxAConvolver);
    this.auxAConvolver.connect(this.auxAReturn);
    this.auxAReturn.connect(this.masterSum);
    this.auxAReturn.connect(this.auxTap);
    this._rebuildReverbIR(2.6, 0.4);

    // Aux B: Stereo ping-pong tape delay with feedback tone lowpass
    this.auxBInput = ctx.createGain();
    this.auxBInput.gain.value = 1.0;
    const auxBHp = ctx.createBiquadFilter();
    auxBHp.type = 'highpass';
    auxBHp.frequency.value = 95;

    this.auxBDelayL = ctx.createDelay(4.5);
    this.auxBDelayR = ctx.createDelay(4.5);
    this.auxBDelayL.delayTime.value = 0.416;
    this.auxBDelayR.delayTime.value = 0.416;

    this.auxBToneL = ctx.createBiquadFilter();
    this.auxBToneL.type = 'lowpass';
    this.auxBToneL.frequency.value = 3200;
    this.auxBToneR = ctx.createBiquadFilter();
    this.auxBToneR.type = 'lowpass';
    this.auxBToneR.frequency.value = 3200;

    const tapeSatL = ctx.createWaveShaper();
    tapeSatL.curve = makeTanhCurve(1.15, 256);
    const tapeSatR = ctx.createWaveShaper();
    tapeSatR.curve = makeTanhCurve(1.15, 256);

    this.auxBFbL = ctx.createGain();
    this.auxBFbL.gain.value = 0.42;
    this.auxBFbR = ctx.createGain();
    this.auxBFbR.gain.value = 0.42;

    const panL = ctx.createStereoPanner();
    panL.pan.value = -0.68;
    const panR = ctx.createStereoPanner();
    panR.pan.value = 0.68;

    this.auxBReturn = ctx.createGain();
    this.auxBReturn.gain.value = 0.55;

    this.auxBInput.connect(auxBHp);
    auxBHp.connect(this.auxBDelayL);
    this.auxBDelayL.connect(this.auxBToneL);
    this.auxBToneL.connect(tapeSatL);
    tapeSatL.connect(panL);
    tapeSatL.connect(this.auxBFbL);
    this.auxBFbL.connect(this.auxBDelayR);

    this.auxBDelayR.connect(this.auxBToneR);
    this.auxBToneR.connect(tapeSatR);
    tapeSatR.connect(panR);
    tapeSatR.connect(this.auxBFbR);
    this.auxBFbR.connect(this.auxBDelayL);

    panL.connect(this.auxBReturn);
    panR.connect(this.auxBReturn);
    this.auxBReturn.connect(this.masterSum);
    this.auxBReturn.connect(this.auxTap);

    // 8 Track channel strips:
    // trackInputGain -> insert1 -> insert2 -> StereoPannerNode -> faderGain -> (masterSum, auxASend, auxBSend, trackTap, analyser)
    this.strips = [];
    for (let i = 0; i < NUM_TRACKS; i++) {
      const input = ctx.createGain();
      input.gain.value = 1.0;

      const insert1 = this._createInsertSlot();
      const insert2 = this._createInsertSlot();

      const panner = ctx.createStereoPanner();
      panner.pan.value = 0;

      const fader = ctx.createGain();
      fader.gain.value = 0.8;

      const auxASend = ctx.createGain();
      auxASend.gain.value = 0.25;
      const auxBSend = ctx.createGain();
      auxBSend.gain.value = 0.18;

      const tap = ctx.createGain();
      tap.gain.value = 1.0;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = METER_FFT_SIZE;
      analyser.smoothingTimeConstant = 0.68;

      input.connect(insert1.input);
      insert1.output.connect(insert2.input);
      insert2.output.connect(panner);
      panner.connect(fader);

      fader.connect(this.masterSum);
      fader.connect(auxASend);
      auxASend.connect(this.auxAInput);
      fader.connect(auxBSend);
      auxBSend.connect(this.auxBInput);
      fader.connect(tap);
      fader.connect(analyser);

      this.strips.push({
        id: i,
        input,
        inserts: [insert1, insert2],
        panner,
        fader,
        auxASend,
        auxBSend,
        tap,
        analyser,
      });
    }
  }

  _createInsertSlot() {
    const ctx = this.ctx;
    const input = ctx.createGain();
    const output = ctx.createGain();
    input.connect(output);
    return {
      input,
      output,
      type: 'none',
      nodes: [],
      disposables: [],
      params: {},
    };
  }

  _normalizeSlotIndex(slotIndex) {
    if (slotIndex === 0 || slotIndex === 'insert1' || slotIndex === '0') return 0;
    if (slotIndex === 1 || slotIndex === 'insert2' || slotIndex === '1') return 1;
    if (slotIndex === 2 || slotIndex === '2') return 1;
    return 0;
  }

  _disposeInsertSlot(slot) {
    if (!slot) return;
    try {
      slot.input.disconnect();
    } catch {
      // ignore
    }
    for (const d of slot.disposables) {
      try {
        d.stop?.();
      } catch {
        // ignore
      }
      try {
        d.disconnect?.();
      } catch {
        // ignore
      }
    }
    for (const n of slot.nodes) {
      try {
        n.disconnect?.();
      } catch {
        // ignore
      }
    }
    slot.nodes = [];
    slot.disposables = [];
    slot.params = {};
  }

  rebuildInsert(trackId, slotIndex, insertCfg = {}) {
    if (!this.ctx) return;
    const tid = Math.floor(Number(trackId));
    if (!Number.isFinite(tid) || tid < 0 || tid >= NUM_TRACKS) return;
    const strip = this.strips[tid];
    if (!strip) return;

    const sIdx = this._normalizeSlotIndex(slotIndex);
    const slot = strip.inserts[sIdx];
    const type = insertCfg?.type || 'none';
    const amount = clamp(insertCfg?.amount, 0, 1, 0.35);
    const freq = clampFreq(insertCfg?.freq ?? 2400, this.ctx.sampleRate / 2, 50);

    // If same FX type is already built, update params smoothly without tearing down audio nodes
    if (slot.type === type && slot.updateFn) {
      slot.updateFn(amount, freq);
      return;
    }

    this._disposeInsertSlot(slot);
    slot.type = type;
    slot.updateFn = null;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (type === 'svf') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const lpGain = ctx.createGain();
      const bpGain = ctx.createGain();

      slot.input.connect(lp);
      slot.input.connect(bp);
      lp.connect(lpGain);
      bp.connect(bpGain);
      lpGain.connect(slot.output);
      bpGain.connect(slot.output);

      const update = (amt, fq) => {
        const t = ctx.currentTime;
        const safeF = clampFreq(fq, ctx.sampleRate / 2, 60);
        const bpMix = clamp((amt - 0.55) * 1.4, 0, 0.65, 0);
        lp.frequency.setTargetAtTime(safeF, t, 0.015);
        lp.Q.setTargetAtTime(0.75 + amt * 11, t, 0.015);
        bp.frequency.setTargetAtTime(safeF, t, 0.015);
        bp.Q.setTargetAtTime(1.4 + amt * 8, t, 0.015);
        lpGain.gain.setTargetAtTime(1 - bpMix * 0.65, t, 0.015);
        bpGain.gain.setTargetAtTime(bpMix * 0.9, t, 0.015);
      };
      update(amount, freq);
      slot.nodes = [lp, bp, lpGain, bpGain];
      slot.updateFn = update;
      return;
    }

    if (type === 'saturator') {
      const dry = ctx.createGain();
      const pre = ctx.createGain();
      const shaper = ctx.createWaveShaper();
      shaper.oversample = '2x';
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      const wet = ctx.createGain();

      slot.input.connect(dry);
      dry.connect(slot.output);
      slot.input.connect(pre);
      pre.connect(shaper);
      shaper.connect(tone);
      tone.connect(wet);
      wet.connect(slot.output);

      let lastCurveAmt = -1;
      const update = (amt, fq) => {
        const t = ctx.currentTime;
        if (Math.abs(amt - lastCurveAmt) > 0.025) {
          shaper.curve = makeTanhCurve(1.0 + amt * 9.0, 512);
          lastCurveAmt = amt;
        }
        pre.gain.setTargetAtTime(1.0 + amt * 2.4, t, 0.015);
        tone.frequency.setTargetAtTime(clampFreq(fq, ctx.sampleRate / 2, 220), t, 0.02);
        wet.gain.setTargetAtTime(clamp(0.15 + amt * 0.85, 0, 1, 0.5) * 0.78, t, 0.015);
        dry.gain.setTargetAtTime(1 - amt * 0.55, t, 0.015);
      };
      update(amount, freq);
      slot.nodes = [dry, pre, shaper, tone, wet];
      slot.updateFn = update;
      return;
    }

    if (type === 'chorus') {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const delay = ctx.createDelay(0.08);
      delay.delayTime.value = 0.017;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.72;
      const lfoDepth = ctx.createGain();
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';

      slot.input.connect(dry);
      dry.connect(slot.output);
      slot.input.connect(delay);
      delay.connect(tone);
      tone.connect(wet);
      wet.connect(slot.output);
      lfo.connect(lfoDepth);
      lfoDepth.connect(delay.delayTime);
      lfo.start(now);

      const update = (amt, fq) => {
        const t = ctx.currentTime;
        lfo.frequency.setTargetAtTime(0.35 + amt * 2.4, t, 0.03);
        lfoDepth.gain.setTargetAtTime(0.001 + amt * 0.0065, t, 0.02);
        tone.frequency.setTargetAtTime(clampFreq(fq, ctx.sampleRate / 2, 400), t, 0.02);
        wet.gain.setTargetAtTime(clamp(amt * 0.78, 0, 0.82, 0.3), t, 0.015);
        dry.gain.setTargetAtTime(1 - amt * 0.25, t, 0.015);
      };
      update(amount, freq);
      slot.nodes = [dry, wet, delay, lfoDepth, tone];
      slot.disposables = [lfo];
      slot.updateFn = update;
      return;
    }

    if (type === 'bitcrush') {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const shaper = ctx.createWaveShaper();
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';

      slot.input.connect(dry);
      dry.connect(slot.output);
      slot.input.connect(shaper);
      shaper.connect(tone);
      tone.connect(wet);
      wet.connect(slot.output);

      let lastAmt = -1;
      const update = (amt, fq) => {
        const t = ctx.currentTime;
        if (Math.abs(amt - lastAmt) > 0.025) {
          shaper.curve = makeBitcrushCurve(amt, 1024);
          lastAmt = amt;
        }
        tone.frequency.setTargetAtTime(clampFreq(fq, ctx.sampleRate / 2, 300), t, 0.02);
        wet.gain.setTargetAtTime(clamp(0.15 + amt * 0.85, 0, 1, 0.5), t, 0.015);
        dry.gain.setTargetAtTime(clamp(1 - amt * 0.85, 0, 1, 0.5), t, 0.015);
      };
      update(amount, freq);
      slot.nodes = [dry, wet, shaper, tone];
      slot.updateFn = update;
      return;
    }

    if (type === 'comb') {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const delay = ctx.createDelay(0.08);
      const fb = ctx.createGain();
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 5500;

      slot.input.connect(dry);
      dry.connect(slot.output);
      slot.input.connect(delay);
      delay.connect(damp);
      damp.connect(wet);
      wet.connect(slot.output);
      damp.connect(fb);
      fb.connect(delay);

      const update = (amt, fq) => {
        const t = ctx.currentTime;
        const safeFreq = clamp(fq, 50, 2200, 440);
        const dt = clamp(1 / safeFreq, 0.0005, 0.04, 0.005);
        delay.delayTime.setTargetAtTime(dt, t, 0.02);
        fb.gain.setTargetAtTime(clamp(amt * 0.84, 0, 0.88, 0.3), t, 0.02);
        damp.frequency.setTargetAtTime(clampFreq(safeFreq * 6, ctx.sampleRate / 2, 1200), t, 0.02);
        wet.gain.setTargetAtTime(clamp(0.2 + amt * 0.65, 0, 0.85, 0.4), t, 0.015);
        dry.gain.setTargetAtTime(0.85 - amt * 0.25, t, 0.015);
      };
      update(amount, freq);
      slot.nodes = [dry, wet, delay, fb, damp];
      slot.updateFn = update;
      return;
    }

    // 'none' bypass
    slot.type = 'none';
    slot.input.connect(slot.output);
  }

  _rebuildReverbIR(decaySec = 2.6, damp = 0.4) {
    if (!this.ctx || !this.auxAConvolver) return;
    const dec = clamp(decaySec, 0.35, 8.0, 2.6);
    const dmp = clamp(damp, 0, 1, 0.4);
    const key = `${dec.toFixed(1)}:${dmp.toFixed(2)}`;
    if (key === this._reverbKey) return;
    this._reverbKey = key;

    const sr = this.ctx.sampleRate;
    const len = Math.max(4096, Math.floor(sr * dec));
    const ir = this.ctx.createBuffer(2, len, sr);
    const rng = createMulberry32(99173);

    const earlyTaps = [0.007, 0.013, 0.019, 0.027, 0.036, 0.044];
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      let energy = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const frac = i / len;
        const env = Math.pow(1 - frac, 2.1 + dmp * 1.4) * Math.min(1, t / 0.006);
        const white = rng() * 2 - 1;
        const alpha = clamp(0.9 - dmp * 0.65 - frac * 0.35 * dmp, 0.05, 0.92, 0.5);
        lp = lp + alpha * (white - lp);
        const sample = lp * env;
        data[i] = sample;
        energy += sample * sample;
      }
      // Subtle stereo early reflections
      for (let e = 0; e < earlyTaps.length; e++) {
        const idx = Math.floor((earlyTaps[e] + ch * 0.0018) * sr);
        if (idx > 0 && idx < len) {
          data[idx] += (e % 2 === ch ? 1 : -0.8) * 0.32 * Math.pow(0.76, e);
        }
      }
      // RMS normalize to avoid sudden volume leaps when changing decay
      const rms = Math.sqrt(energy / len) || 1;
      const gain = clamp(0.11 / rms, 0.15, 2.5, 0.8);
      for (let i = 0; i < len; i++) {
        data[i] = clamp(data[i] * gain, -1, 1, 0);
      }
    }

    this.auxAConvolver.buffer = ir;
    if (this.auxADamp) {
      const dampHz = 1400 + (1 - dmp) * 11500;
      this.auxADamp.frequency.setTargetAtTime(clampFreq(dampHz, sr / 2, 600), this.ctx.currentTime, 0.02);
    }
  }

  updateTrackMix(track, allTracks = []) {
    if (!track) return;
    const tid = Math.floor(Number(track.id));
    if (!Number.isFinite(tid) || tid < 0 || tid >= NUM_TRACKS) return;

    const anySolo = Array.isArray(allTracks) && allTracks.some((t) => t && t.solo);
    const audible = anySolo ? Boolean(track.solo && !track.mute) : !Boolean(track.mute);
    this._trackIsMidi[tid] = track.engine === 'midi';
    this._trackAudible[tid] = audible;

    if (!this.ctx) return;
    const strip = this.strips[tid];
    if (!strip) return;

    const now = this.ctx.currentTime;

    const targetGain = audible ? clamp(track.gain, 0, 1.5, 0.8) : 0;
    strip.fader.gain.setTargetAtTime(targetGain, now, 0.015);
    strip.panner.pan.setTargetAtTime(clamp(track.pan, -1, 1, 0), now, 0.015);
    strip.auxASend.gain.setTargetAtTime(clamp(track.auxA, 0, 1, 0), now, 0.02);
    strip.auxBSend.gain.setTargetAtTime(clamp(track.auxB, 0, 1, 0), now, 0.02);

    if (track.insert1) this.rebuildInsert(tid, 0, track.insert1);
    if (track.insert2) this.rebuildInsert(tid, 1, track.insert2);
  }

  updateMasterMix(mixer, bpm = 108) {
    if (!this.ctx || !mixer) return;
    const now = this.ctx.currentTime;
    const safeBpm = clamp(bpm, 20, 300, this._lastBpm || 108);
    this._lastBpm = safeBpm;

    if (mixer.auxA) {
      this._rebuildReverbIR(mixer.auxA.decay ?? 2.6, mixer.auxA.damp ?? 0.4);
      this.auxAReturn.gain.setTargetAtTime(clamp(mixer.auxA.returnGain, 0, 1.5, 0.65), now, 0.02);
    }

    if (mixer.auxB) {
      const beats = clamp(mixer.auxB.timeBeats, 0.0625, 4, 0.75);
      const delaySec = clamp((beats * 60) / safeBpm, 0.02, 4.0, 0.4);
      const fb = clamp(mixer.auxB.feedback, 0, 0.88, 0.42);
      const tone = clampFreq(mixer.auxB.tone ?? 3200, this.ctx.sampleRate / 2, 220);

      this.auxBDelayL.delayTime.setTargetAtTime(delaySec, now, 0.04);
      this.auxBDelayR.delayTime.setTargetAtTime(delaySec, now, 0.04);
      this.auxBFbL.gain.setTargetAtTime(fb, now, 0.02);
      this.auxBFbR.gain.setTargetAtTime(fb, now, 0.02);
      this.auxBToneL.frequency.setTargetAtTime(tone, now, 0.02);
      this.auxBToneR.frequency.setTargetAtTime(tone, now, 0.02);
      this.auxBReturn.gain.setTargetAtTime(clamp(mixer.auxB.returnGain, 0, 1.5, 0.55), now, 0.02);
    }

    if (mixer.master) {
      const m = mixer.master;
      this.eqLow.gain.setTargetAtTime(clamp(m.eqLow, -15, 15, 0), now, 0.02);
      this.eqMid.gain.setTargetAtTime(clamp(m.eqMid, -15, 15, 0), now, 0.02);
      this.eqHigh.gain.setTargetAtTime(clamp(m.eqHigh, -15, 15, 0), now, 0.02);
      const width = clamp(m.width, 0, 2.0, 1.0);
      this.widthSideGain.gain.setTargetAtTime(width, now, 0.02);
      this.widthSideNegGain.gain.setTargetAtTime(-width, now, 0.02);
      this.limiter.threshold.setTargetAtTime(clamp(m.limiterThresh, -24, 0, -1.5), now, 0.02);
      this.masterGain.gain.setTargetAtTime(clamp(m.gain, 0, 1.5, 0.85), now, 0.015);
    }
  }

  updateAllMixes(state) {
    if (!state) return;
    if (state.algo) {
      this._soundProteinMode = Boolean(state.algo.soundProteinMode);
      this._soundProteinDepth = clamp(state.algo.soundProteinDepth, 0, 1, 0.45);
    }
    if (Array.isArray(state.tracks)) {
      for (const track of state.tracks) {
        this.updateTrackMix(track, state.tracks);
      }
    }
    if (state.mixer) {
      this.updateMasterMix(state.mixer, state.transport?.bpm ?? 108);
    }
  }

  getTrackTapNode(trackIndex) {
    const idx = Math.floor(Number(trackIndex));
    if (!this.ctx || !Number.isFinite(idx) || idx < 0 || idx >= this.strips.length) return null;
    return this.strips[idx]?.tap || null;
  }

  getAuxTapNode() {
    return this.auxTap || null;
  }

  getMasterTapNode() {
    return this.masterTap || null;
  }

  noteMeterPulse(trackId, velocity = 90) {
    const tid = Math.floor(Number(trackId));
    if (!Number.isFinite(tid) || tid < 0 || tid >= NUM_TRACKS) return;
    const raw = Number(velocity);
    const norm = !Number.isFinite(raw) ? 0.7 : raw > 1 ? clamp(raw / 127, 0, 1, 0.7) : clamp(raw, 0, 1, 0.7);
    this._notePulse[tid] = Math.max(this._notePulse[tid], norm);
    this._notePulseAt[tid] = nowMs();
  }

  applyHybridPreset(track, presetId = 'glass_helix') {
    if (!track || typeof SYNTH_PRESETS[presetId] !== 'function') return null;
    if (!track.engineParams || typeof track.engineParams !== 'object') {
      track.engineParams = {};
    }
    const preset = SYNTH_PRESETS[presetId]();
    track.engine = 'hybrid';
    track.engineParams.hybrid = preset;
    const tid = Math.floor(Number(track.id));
    if (Number.isFinite(tid) && tid >= 0 && tid < NUM_TRACKS) {
      this._trackIsMidi[tid] = false;
    }
    return preset;
  }

  _cloneMeterData(data) {
    return {
      masterPeak: data.masterPeak,
      masterRms: data.masterRms,
      masterPeakL: data.masterPeakL,
      masterPeakR: data.masterPeakR,
      masterDbL: data.masterDbL,
      masterDbR: data.masterDbR,
      auxPeak: data.auxPeak,
      auxDb: data.auxDb,
      trackPeaks: data.trackPeaks.slice(),
      trackDb: data.trackDb.slice(),
    };
  }

  getMeterData() {
    if (!this.ctx || !this.masterAnalyser) {
      return {
        masterPeak: 0,
        masterRms: 0,
        masterPeakL: 0,
        masterPeakR: 0,
        masterDbL: METER_MIN_DB,
        masterDbR: METER_MIN_DB,
        auxPeak: 0,
        auxDb: METER_MIN_DB,
        trackPeaks: new Array(NUM_TRACKS).fill(0),
        trackDb: new Array(NUM_TRACKS).fill(METER_MIN_DB),
      };
    }

    const tMs = nowMs();
    if (this._meterCache && tMs - this._lastMeterTimeMs < METER_CACHE_MS) {
      return this._cloneMeterData(this._meterCache);
    }

    const buf = this._meterScratch;
    readAnalyserTimeDomain(this.masterAnalyser, buf);
    const masterStats = measurePeakRms(buf);
    this._masterPeakSmooth = Math.max(masterStats.peak, this._masterPeakSmooth * METER_DECAY);

    let peakL = masterStats.peak;
    if (this.masterAnalyserL && readAnalyserTimeDomain(this.masterAnalyserL, this._meterScratchL)) {
      peakL = measurePeakRms(this._meterScratchL).peak;
    }
    let peakR = masterStats.peak;
    if (this.masterAnalyserR && readAnalyserTimeDomain(this.masterAnalyserR, this._meterScratchR)) {
      peakR = measurePeakRms(this._meterScratchR).peak;
    }
    this._masterPeakSmoothL = Math.max(peakL, this._masterPeakSmoothL * METER_DECAY);
    this._masterPeakSmoothR = Math.max(peakR, this._masterPeakSmoothR * METER_DECAY);

    let auxPeakRaw = 0;
    if (this.auxAnalyser && readAnalyserTimeDomain(this.auxAnalyser, this._auxMeterScratch)) {
      auxPeakRaw = measurePeakRms(this._auxMeterScratch).peak;
    }
    this._auxPeakSmooth = Math.max(auxPeakRaw, this._auxPeakSmooth * METER_DECAY);

    const trackPeaks = new Array(NUM_TRACKS).fill(0);
    const trackDb = new Array(NUM_TRACKS).fill(METER_MIN_DB);
    const tBuf = this._trackMeterScratch;

    for (let t = 0; t < NUM_TRACKS; t++) {
      const strip = this.strips[t];
      let measuredAmp = 0;
      if (strip?.analyser && readAnalyserTimeDomain(strip.analyser, tBuf)) {
        measuredAmp = measurePeakRms(tBuf).peak;
      }

      if (this._trackIsMidi[t] && this._trackAudible[t] && this._notePulse[t] > 0.001) {
        const ageSec = Math.max(0, (tMs - this._notePulseAt[t]) / 1000);
        const midiAmp = this._notePulse[t] * Math.exp(-ageSec * 4.5);
        if (midiAmp < 0.002) {
          this._notePulse[t] = 0;
        }
        measuredAmp = Math.max(measuredAmp, midiAmp);
      } else if (this._notePulse[t] > 0 && tMs - this._notePulseAt[t] > 500) {
        this._notePulse[t] = 0;
      }

      this._trackPeakSmooth[t] = Math.max(measuredAmp, this._trackPeakSmooth[t] * METER_DECAY);
      trackDb[t] = dbFromAmp(this._trackPeakSmooth[t]);
      trackPeaks[t] = ampToMeterNorm(this._trackPeakSmooth[t]);
    }

    const snapshot = {
      masterPeak: ampToMeterNorm(this._masterPeakSmooth),
      masterRms: clamp(masterStats.rms, 0, 1, 0),
      masterPeakL: ampToMeterNorm(this._masterPeakSmoothL),
      masterPeakR: ampToMeterNorm(this._masterPeakSmoothR),
      masterDbL: dbFromAmp(this._masterPeakSmoothL),
      masterDbR: dbFromAmp(this._masterPeakSmoothR),
      auxPeak: ampToMeterNorm(this._auxPeakSmooth),
      auxDb: dbFromAmp(this._auxPeakSmooth),
      trackPeaks,
      trackDb,
    };

    this._lastMeterTimeMs = tMs;
    this._meterCache = snapshot;
    return this._cloneMeterData(snapshot);
  }

  getWaveformData(targetArray) {
    const out =
      targetArray instanceof Float32Array
        ? targetArray
        : this._waveformScratch || new Float32Array(METER_FFT_SIZE);
    if (!this.ctx || !this.masterAnalyser) {
      out.fill(0);
      return out;
    }
    if (!readAnalyserTimeDomain(this.masterAnalyser, out)) {
      out.fill(0);
    }
    return out;
  }

  getSpectrumData(targetArray) {
    const out =
      targetArray instanceof Uint8Array
        ? targetArray
        : this._spectrumScratch || new Uint8Array(METER_FFT_SIZE / 2);
    if (!this.ctx || !this.masterAnalyser || typeof this.masterAnalyser.getByteFrequencyData !== 'function') {
      out.fill(0);
      return out;
    }
    this.masterAnalyser.getByteFrequencyData(out);
    return out;
  }

  getTrackWaveformData(trackId, targetArray) {
    const tid = Math.floor(Number(trackId));
    const safeTid = Number.isFinite(tid) && tid >= 0 && tid < NUM_TRACKS ? tid : -1;
    const out =
      targetArray instanceof Float32Array
        ? targetArray
        : safeTid >= 0
          ? this._trackWaveformScratches[safeTid]
          : this._waveformScratch || new Float32Array(METER_FFT_SIZE);
    const analyser =
      (safeTid >= 0 && this.strips[safeTid]?.analyser) || this.masterAnalyser || null;
    if (!this.ctx || !analyser || !readAnalyserTimeDomain(analyser, out)) {
      out.fill(0);
    }
    return out;
  }

  getTrackSpectrumData(trackId, targetArray) {
    const tid = Math.floor(Number(trackId));
    const safeTid = Number.isFinite(tid) && tid >= 0 && tid < NUM_TRACKS ? tid : -1;
    const out =
      targetArray instanceof Uint8Array
        ? targetArray
        : safeTid >= 0
          ? this._trackSpectrumScratches[safeTid]
          : this._spectrumScratch || new Uint8Array(METER_FFT_SIZE / 2);
    const analyser =
      (safeTid >= 0 && this.strips[safeTid]?.analyser) || this.masterAnalyser || null;
    if (!this.ctx || !analyser || typeof analyser.getByteFrequencyData !== 'function') {
      out.fill(0);
      return out;
    }
    analyser.getByteFrequencyData(out);
    return out;
  }

  async loadCustomSample(trackId, arrayBuffer, filename = 'sample.wav') {
    const tid = Math.floor(Number(trackId));
    if (!Number.isFinite(tid) || tid < 0 || tid >= NUM_TRACKS) {
      throw new Error(`Invalid trackId: ${trackId}`);
    }
    const ctx = await this.ensureRunning();
    if (!ctx) throw new Error('AudioContext is not available');
    if (!arrayBuffer || arrayBuffer.byteLength === 0) {
      throw new Error('Empty audio buffer');
    }

    const copy = arrayBuffer.slice(0);
    const decoded = await ctx.decodeAudioData(copy);
    const len = decoded.length;
    const chCount = decoded.numberOfChannels;
    const mono = new Float32Array(len);

    for (let c = 0; c < chCount; c++) {
      const chData = decoded.getChannelData(c);
      for (let i = 0; i < len; i++) {
        mono[i] += chData[i] / chCount;
      }
    }

    // Prevent clipping while preserving dynamics for quiet samples softly
    let maxAbs = 0;
    for (let i = 0; i < len; i++) {
      const a = Math.abs(mono[i]);
      if (a > maxAbs) maxAbs = a;
    }
    if (maxAbs > 1.0 || (maxAbs > 1e-4 && maxAbs < 0.25)) {
      const scale = 0.88 / maxAbs;
      for (let i = 0; i < len; i++) mono[i] *= scale;
    }

    const monoBuf = ctx.createBuffer(1, len, decoded.sampleRate);
    monoBuf.getChannelData(0).set(mono);

    const peaks = computeNormalizedPeaks(mono, 128);
    const meta = {
      name: String(filename || 'sample.wav'),
      sampleRate: decoded.sampleRate,
      durationSec: Number(decoded.duration.toFixed(3)),
      peaks,
    };
    this._customSamples.set(tid, { ...meta, buffer: monoBuf, raw: mono });
    return meta;
  }

  clearCustomSample(trackId) {
    const tid = Math.floor(Number(trackId));
    this._customSamples.delete(tid);
  }

  getCustomSampleMeta(trackId) {
    const tid = Math.floor(Number(trackId));
    const entry = this._customSamples.get(tid);
    if (!entry) return null;
    return {
      name: entry.name,
      sampleRate: entry.sampleRate,
      durationSec: entry.durationSec,
      peaks: entry.peaks.slice(),
    };
  }

  _registerVoice(voice) {
    const now = this.ctx ? this.ctx.currentTime : 0;
    // Prune expired voices
    for (const v of this._activeVoices) {
      if (now > v.endTime + 0.08) {
        this._activeVoices.delete(v);
      }
    }

    // Enforce per-track voice limit
    const trackVoices = [];
    for (const v of this._activeVoices) {
      if (v.trackId === voice.trackId) trackVoices.push(v);
    }
    if (trackVoices.length >= MAX_TRACK_VOICES) {
      trackVoices.sort((a, b) => a.startTime - b.startTime);
      const stealCount = trackVoices.length - MAX_TRACK_VOICES + 1;
      for (let i = 0; i < stealCount; i++) {
        this._stealVoice(trackVoices[i]);
      }
    }

    // Enforce global voice limit
    if (this._activeVoices.size >= MAX_GLOBAL_VOICES) {
      const sorted = Array.from(this._activeVoices).sort((a, b) => a.startTime - b.startTime);
      const stealCount = sorted.length - MAX_GLOBAL_VOICES + 1;
      for (let i = 0; i < stealCount; i++) {
        this._stealVoice(sorted[i]);
      }
    }

    this._activeVoices.add(voice);
  }

  _stealVoice(voice, fadeSec = 0.015) {
    if (!voice) return;
    this._activeVoices.delete(voice);
    try {
      voice.stop(fadeSec);
    } catch {
      // ignore already stopped sources
    }
  }

  stopAllVoices() {
    const list = Array.from(this._activeVoices);
    this._activeVoices.clear();
    for (const v of list) {
      try {
        v.stop(0.01);
      } catch {
        // ignore
      }
    }
  }

  _makeVoiceOut(strip, panOffset = 0) {
    const ctx = this.ctx;
    const outGain = ctx.createGain();
    outGain.gain.value = 1.0;

    let panner = null;
    if (Number.isFinite(panOffset) && Math.abs(panOffset) > 0.01) {
      panner = ctx.createStereoPanner();
      panner.pan.value = clamp(panOffset, -1, 1, 0);
      outGain.connect(panner);
      panner.connect(strip.input);
    } else {
      outGain.connect(strip.input);
    }

    return { outGain, panner };
  }

  _createVoiceCleanupHandle(trackId, startTime, endTime, outGain, nodesToStop = [], nodesToDisconnect = []) {
    let stopped = false;
    let autoTimerId = null;
    const ctx = this.ctx;
    const handle = {
      trackId,
      startTime,
      endTime,
      stop: (fadeSec = 0.012) => {
        if (stopped) return;
        stopped = true;
        if (autoTimerId !== null) {
          clearTimeout(autoTimerId);
          autoTimerId = null;
        }
        this._activeVoices.delete(handle);
        const now = ctx ? ctx.currentTime : 0;
        try {
          outGain.gain.cancelScheduledValues(now);
          const cur = Math.max(0.0001, outGain.gain.value || 0.0001);
          outGain.gain.setValueAtTime(cur, now);
          outGain.gain.linearRampToValueAtTime(0, now + fadeSec);
        } catch {
          // ignore
        }
        for (const n of nodesToStop) {
          try {
            n.stop(now + fadeSec + 0.01);
          } catch {
            // ignore
          }
        }
        const discTimer = setTimeout(() => {
          for (const d of nodesToDisconnect) {
            try {
              d.disconnect();
            } catch {
              // ignore
            }
          }
          try {
            outGain.disconnect();
          } catch {
            // ignore
          }
        }, Math.ceil((fadeSec + 0.05) * 1000));
        if (typeof discTimer?.unref === 'function') discTimer.unref();
      },
    };
    const autoDelayMs = Math.max(20, Math.ceil((endTime - (ctx ? ctx.currentTime : 0) + 0.08) * 1000));
    autoTimerId = setTimeout(() => {
      autoTimerId = null;
      handle.stop(0.01);
    }, autoDelayMs);
    if (typeof autoTimerId?.unref === 'function') autoTimerId.unref();
    return handle;
  }

  auditionCodon(track, freqHz, velocity = 95, durationSec = 0.35) {
    if (!track || !Number.isFinite(Number(freqHz)) || Number(freqHz) <= 0) return;
    const ev = {
      freqHz: Number(freqHz),
      velocity: clamp(velocity, 1, 127, 95),
      durationSec: clamp(durationSec, 0.05, 6.0, 0.35),
      panOffset: 0,
      modValue: 0.5,
      isComplement: false,
      isEcho: false,
    };
    if (this.ctx && this.ctx.state === 'running') {
      this.triggerEvent(track, ev, this.ctx.currentTime + 0.005, this._lastBpm);
    } else {
      this.ensureRunning()
        .then((ctx) => {
          if (ctx) {
            this.updateTrackMix(track);
            this.triggerEvent(track, ev, ctx.currentTime + 0.01, this._lastBpm);
          }
        })
        .catch(() => {});
    }
  }

  triggerEvent(track, ev, audioTime, bpm = 108) {
    if (!track || !ev) return;
    const tid = Math.floor(Number(track.id));
    if (!Number.isFinite(tid) || tid < 0 || tid >= NUM_TRACKS) return;

    if (track.engine === 'midi') {
      this._trackIsMidi[tid] = true;
      this.noteMeterPulse(tid, ev.velocity);
      return;
    }

    if (!this.ctx) return;
    const freqHz = Number(ev.freqHz);
    if (!Number.isFinite(freqHz) || freqHz <= 0) return;

    const strip = this.strips[tid];
    if (!strip) return;

    this._trackIsMidi[tid] = false;
    this._lastBpm = clamp(bpm, 20, 300, 108);
    const velNorm = clamp(ev.velocity, 1, 127, 90) / 127;
    const startTime = Math.max(this.ctx.currentTime, Number.isFinite(audioTime) ? audioTime : this.ctx.currentTime);
    const durSec = clamp(ev.durationSec, 0.03, 10.0, 0.32);
    const modValue = this._soundProteinMode && Number.isFinite(ev.modValue) ? clamp(ev.modValue, 0, 1, 0.5) : 0.5;
    const modDelta = (modValue - 0.5) * 2 * (this._soundProteinMode ? this._soundProteinDepth : 0);

    switch (track.engine) {
      case 'hybrid':
        this._triggerHybrid(track, strip, startTime, freqHz, velNorm, durSec, ev.panOffset || 0, modDelta, ev);
        break;
      case 'granular':
        this._triggerGranular(track, strip, startTime, freqHz, velNorm, durSec, ev.panOffset || 0, modDelta);
        break;
      case 'analog':
        this._triggerAnalog(track, strip, startTime, freqHz, velNorm, durSec, ev.panOffset || 0, modDelta);
        break;
      case 'fm':
        this._triggerFm(track, strip, startTime, freqHz, velNorm, durSec, ev.panOffset || 0, modDelta);
        break;
      case 'tamboura':
        this._triggerTamboura(track, strip, startTime, freqHz, velNorm, durSec, ev.panOffset || 0, modDelta);
        break;
      case 'guitar':
        this._triggerGuitar(track, strip, startTime, freqHz, velNorm, durSec, ev.panOffset || 0, modDelta);
        break;
      default:
        this._triggerHybrid(track, strip, startTime, freqHz, velNorm, durSec, ev.panOffset || 0, modDelta, ev);
        break;
    }
  }

  _triggerHybrid(track, strip, startTime, freqHz, velNorm, durSec, panOffset, modDelta, ev = {}) {
    const ctx = this.ctx;
    const nyquist = ctx.sampleRate / 2;
    const defaults = SYNTH_PRESETS.glass_helix();
    const raw = track.engineParams?.hybrid || {};

    const oscA = { ...defaults.oscA, ...(raw.oscA || {}) };
    const oscB = { ...defaults.oscB, ...(raw.oscB || {}) };
    const gr = { ...defaults.granular, ...(raw.granular || {}) };
    const res = { ...defaults.resonator, ...(raw.resonator || {}) };
    const flt = { ...defaults.filter, ...(raw.filter || {}) };
    const env1 = { ...defaults.env1, ...(raw.env1 || {}) };
    const env2 = { ...defaults.env2, ...(raw.env2 || {}) };
    const lfos = Array.isArray(raw.lfos) && raw.lfos.length > 0 ? raw.lfos : defaults.lfos;
    const modMatrix = Array.isArray(raw.modMatrix) ? raw.modMatrix : defaults.modMatrix;

    // 1. Evaluate 3x LFOs and 6-slot DNA Mod Matrix
    const lfoValues = [0, 1, 2].map((i) => evalLfoInstant(lfos[i] || defaults.lfos[i], startTime, i));
    const evDec = Number.isFinite(Number(ev?.dec)) ? Number(ev.dec) : 32;
    const evModVal = Number.isFinite(Number(ev?.modValue)) ? clamp(ev.modValue, 0, 1, 0.5) : 0.5;
    const sourceValues = {
      none: 0,
      dna_c1: clamp(evDec / 63, 0, 1, 0.5),
      dna_c2: velNorm,
      dna_c3: clamp(durSec / 2, 0, 1, 0.2),
      dna_c4: evModVal,
      lfo1: lfoValues[0],
      lfo2: lfoValues[1],
      lfo3: lfoValues[2],
      env2: 1.0,
      velocity: velNorm,
    };

    const modOffsets = {
      cutoffA: 0,
      resA: 0,
      fmIndex: 0,
      wavefold: 0,
      oscAMorph: 0,
      grainPos: 0,
      grainSize: 0,
      resBright: 0,
      resDecay: 0,
      pitch: 0,
      pan: 0,
    };
    const audioLfoRoutes = [];
    let env2ToFmAmt = 0;
    let env2ToFoldAmt = 0;

    for (let s = 0; s < Math.min(6, modMatrix.length); s++) {
      const slot = modMatrix[s];
      if (!slot) continue;
      const src = VALID_MOD_SOURCES.has(slot.src) ? slot.src : 'none';
      const dst = VALID_MOD_TARGETS.has(slot.dst) ? slot.dst : 'none';
      const amt = clamp(slot.amt, -1, 1, 0);
      if (src === 'none' || dst === 'none' || Math.abs(amt) < 0.001) continue;

      if ((src === 'lfo1' || src === 'lfo2' || src === 'lfo3') && (dst === 'cutoffA' || dst === 'pitch')) {
        const lfoIdx = src === 'lfo1' ? 0 : src === 'lfo2' ? 1 : 2;
        const lfoCfg = lfos[lfoIdx] || defaults.lfos[lfoIdx];
        if (clamp(lfoCfg?.depth, 0, 1, 0) > 0.01) {
          audioLfoRoutes.push({ lfoIdx, lfoCfg, dst, amt });
          continue;
        }
      }

      if (src === 'env2' && dst === 'fmIndex') {
        env2ToFmAmt += amt;
        continue;
      }
      if (src === 'env2' && dst === 'wavefold') {
        env2ToFoldAmt += amt;
        continue;
      }

      const srcVal = sourceValues[src] ?? 0;
      modOffsets[dst] = (modOffsets[dst] || 0) + srcVal * amt;
    }

    // 2. Monotonic envelopes (env1 amp, env2 mod)
    const e1Atk = clamp(env1.attack, 0.002, 2.5, 0.018);
    const e1Dec = clamp(env1.decay, 0.015, 4.0, 0.32);
    const e1Sus = clamp(env1.sustain, 0.01, 1.0, 0.42);
    const e1Rel = clamp(env1.release, 0.02, 4.5, 0.55);

    const e1AtkEnd = startTime + e1Atk;
    const e1DecEnd = e1AtkEnd + e1Dec;
    const e1SusEnd = Math.max(e1DecEnd + 0.005, startTime + Math.max(0.03, durSec));
    const e1End = e1SusEnd + e1Rel;

    const e2Atk = clamp(env2.attack, 0.002, 2.5, 0.012);
    const e2Dec = clamp(env2.decay, 0.015, 4.0, 0.26);
    const e2Sus = clamp(env2.sustain, 0.0, 1.0, 0.18);
    const e2Rel = clamp(env2.release, 0.02, 4.0, 0.35);

    const e2AtkEnd = startTime + e2Atk;
    const e2DecEnd = e2AtkEnd + e2Dec;
    const e2SusEnd = Math.max(e2DecEnd + 0.005, startTime + Math.max(0.03, durSec));
    const e2End = e2SusEnd + e2Rel;

    // 3. Voice output + modulated pan
    const totalPan = clamp((panOffset || 0) + modOffsets.pan * 0.85, -1, 1, 0);
    const { outGain, panner } = this._makeVoiceOut(strip, totalPan);
    const autoStartNodes = [];
    const nodesToStop = [];
    const nodesToDisconnect = [];
    if (panner) nodesToDisconnect.push(panner);

    // 4. OSC A (PeriodicWave wavetable morph + unison 1..3)
    const tableName = VALID_WAVETABLES.has(oscA.table) ? oscA.table : 'glass';
    const morph = clamp(oscA.morph + modOffsets.oscAMorph * 0.85, 0, 1, 0.32);
    const oct = clamp(Math.round(Number(oscA.oct) || 0), -2, 2, 0);
    const semi = clamp(oscA.semi, -12, 12, 0) + modOffsets.pitch * 12;
    const detune = clamp(oscA.detune, 0, 40, 7);
    const unison = Math.max(1, Math.min(3, Math.round(Number(oscA.unison) || 1)));
    const oscALevel = clamp(oscA.level, 0, 1.2, 0.72);
    const oscAFreq = clampFreq(freqHz * Math.pow(2, oct + semi / 12), nyquist, 24);

    const hasWavetables = this._ensureWavetables();
    const tablePair = hasWavetables ? this._wavetables.get(tableName) : null;
    const fallbackWave =
      tableName === 'saw'
        ? 'sawtooth'
        : tableName === 'pulse'
          ? 'square'
          : tableName === 'fold_tri'
            ? 'triangle'
            : 'sine';

    const oscSum = ctx.createGain();
    oscSum.gain.value = 1.0;
    nodesToDisconnect.push(oscSum);

    const baseMorphWeight = Math.cos(morph * Math.PI * 0.5);
    const upperMorphWeight = Math.sin(morph * Math.PI * 0.5);
    const unisonGainScale = (oscALevel * 0.42) / Math.sqrt(unison);
    const detuneOffsets =
      unison === 1 ? [0] : unison === 2 ? [-detune * 0.5, detune * 0.5] : [-detune, 0, detune];

    const oscANodes = [];
    for (let u = 0; u < unison; u++) {
      const detCents = detuneOffsets[u];
      const oBase = ctx.createOscillator();
      const oMorph = ctx.createOscillator();

      if (tablePair && typeof oBase.setPeriodicWave === 'function') {
        oBase.setPeriodicWave(tablePair.base);
        oMorph.setPeriodicWave(tablePair.morph);
      } else {
        oBase.type = fallbackWave;
        oMorph.type = fallbackWave === 'sine' ? 'triangle' : 'sawtooth';
      }

      oBase.frequency.setValueAtTime(oscAFreq, startTime);
      oMorph.frequency.setValueAtTime(oscAFreq, startTime);
      if (detCents !== 0) {
        oBase.detune.setValueAtTime(detCents, startTime);
        oMorph.detune.setValueAtTime(detCents, startTime);
      }

      const gBase = ctx.createGain();
      const gMorph = ctx.createGain();
      gBase.gain.value = unisonGainScale * baseMorphWeight;
      gMorph.gain.value = unisonGainScale * upperMorphWeight;

      oBase.connect(gBase);
      oMorph.connect(gMorph);
      gBase.connect(oscSum);
      gMorph.connect(oscSum);

      oscANodes.push(oBase, oMorph);
      autoStartNodes.push(oBase, oMorph);
      nodesToStop.push(oBase, oMorph);
      nodesToDisconnect.push(oBase, oMorph, gBase, gMorph);
    }

    // 5. OSC B (sine/tri/saw/sq/noise) + audio-rate FM + sub (-1 oct triangle)
    const oscBWave = VALID_OSC_B_WAVES.has(oscB.wave) ? oscB.wave : 'sine';
    const oscBRatio = clamp(oscB.ratio, 0.25, 16, 2.0);
    const oscBLevel = clamp(oscB.level, 0, 1.2, 0.34);
    const fmIndexBase = clamp((oscB.fmIndex ?? 1.8) + modOffsets.fmIndex * 5.0, 0, 16, 1.8);
    const subLevel = clamp(oscB.subLevel, 0, 1.2, 0.18);
    const wavefold = clamp((oscB.wavefold ?? 0.22) + modOffsets.wavefold * 0.85, 0, 1, 0.22);

    const needsOscB = oscBLevel > 0.005 || fmIndexBase > 0.005 || Math.abs(env2ToFmAmt) > 0.005;
    if (needsOscB) {
      let oscBSource;
      if (oscBWave === 'noise') {
        const noiseBuf = this._ensureNoiseBuffer();
        oscBSource = ctx.createBufferSource();
        oscBSource.buffer = noiseBuf;
        oscBSource.loop = true;
        oscBSource.playbackRate.setValueAtTime(clamp(oscBRatio * 0.5, 0.25, 4.0, 1.0), startTime);
      } else {
        oscBSource = ctx.createOscillator();
        oscBSource.type = VALID_WAVES.has(oscBWave) ? oscBWave : 'sine';
        oscBSource.frequency.setValueAtTime(clampFreq(oscAFreq * oscBRatio, nyquist, 12), startTime);
      }
      autoStartNodes.push(oscBSource);
      nodesToStop.push(oscBSource);
      nodesToDisconnect.push(oscBSource);

      if (oscBLevel > 0.005) {
        const gB = ctx.createGain();
        gB.gain.value = oscBLevel * 0.24;
        oscBSource.connect(gB);
        gB.connect(oscSum);
        nodesToDisconnect.push(gB);
      }

      if (fmIndexBase > 0.005 || Math.abs(env2ToFmAmt) > 0.005) {
        const fmGain = ctx.createGain();
        const baseDev = clamp(oscAFreq * fmIndexBase * (0.6 + velNorm * 0.4), 0, nyquist * 0.65, 0);
        const peakDev = clamp(
          oscAFreq * clamp(fmIndexBase + env2ToFmAmt * 5.0, 0, 16, fmIndexBase) * (0.6 + velNorm * 0.4),
          0,
          nyquist * 0.65,
          baseDev
        );
        const susDev = baseDev + (peakDev - baseDev) * e2Sus;

        fmGain.gain.setValueAtTime(baseDev, startTime);
        if (Math.abs(env2ToFmAmt) > 0.005) {
          fmGain.gain.linearRampToValueAtTime(peakDev, e2AtkEnd);
          fmGain.gain.linearRampToValueAtTime(susDev, e2DecEnd);
          fmGain.gain.setValueAtTime(susDev, e2SusEnd);
          fmGain.gain.linearRampToValueAtTime(baseDev, e2End);
        }

        oscBSource.connect(fmGain);
        for (const carrier of oscANodes) {
          fmGain.connect(carrier.frequency);
        }
        nodesToDisconnect.push(fmGain);
      }
    }

    if (subLevel > 0.005) {
      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(clampFreq(oscAFreq * 0.5, nyquist, 18), startTime);
      const gSub = ctx.createGain();
      gSub.gain.value = subLevel * 0.34;
      subOsc.connect(gSub);
      gSub.connect(oscSum);
      autoStartNodes.push(subOsc);
      nodesToStop.push(subOsc);
      nodesToDisconnect.push(subOsc, gSub);
    }

    // 6. Wavefolder stage on OSC sum
    const oscPost = ctx.createGain();
    const useFolder = wavefold > 0.008 || Math.abs(env2ToFoldAmt) > 0.01;
    oscPost.gain.value = useFolder ? 1 / (1 + wavefold * 0.22) : 1.0;
    nodesToDisconnect.push(oscPost);

    if (useFolder) {
      const foldDrive = ctx.createGain();
      const foldBase = 1.0;
      const foldPeak = clamp(1.0 + env2ToFoldAmt * 1.4, 0.25, 2.8, 1.0);
      const foldSus = foldBase + (foldPeak - foldBase) * e2Sus;
      foldDrive.gain.setValueAtTime(foldBase, startTime);
      if (Math.abs(env2ToFoldAmt) > 0.01) {
        foldDrive.gain.linearRampToValueAtTime(foldPeak, e2AtkEnd);
        foldDrive.gain.linearRampToValueAtTime(foldSus, e2DecEnd);
        foldDrive.gain.setValueAtTime(foldSus, e2SusEnd);
        foldDrive.gain.linearRampToValueAtTime(foldBase, e2End);
      }

      const folder = ctx.createWaveShaper();
      const curveAmt = Math.max(wavefold, Math.abs(env2ToFoldAmt) > 0.01 ? 0.32 : 0);
      folder.curve = makeWavefoldCurve(curveAmt, 1024);
      if ('oversample' in folder) folder.oversample = '2x';

      oscSum.connect(foldDrive);
      foldDrive.connect(folder);
      folder.connect(oscPost);
      nodesToDisconnect.push(foldDrive, folder);
    } else {
      oscSum.connect(oscPost);
    }

    // 7. Voice mix sum + optional integrated Granular .WAV layer
    const voiceMixSum = ctx.createGain();
    voiceMixSum.gain.value = 1.0;
    oscPost.connect(voiceMixSum);
    nodesToDisconnect.push(voiceMixSum);

    let latestGrainEnd = e1End;
    const grainMix = clamp(gr.mix, 0, 1, 0);
    if (gr.enabled && grainMix > 0.01) {
      const custom = this._customSamples.get(track.id);
      const gBuf = custom?.buffer || this._ensureBuiltInBuffer(gr.exciter || 'acoustic_bow');
      if (gBuf && gBuf.duration > 0.02) {
        const gPos = clamp((gr.position ?? 0.28) + modOffsets.grainPos * 0.65, 0, 1, 0.28);
        const gSizeSec = clamp(((gr.grainSizeMs ?? 95) / 1000) + modOffsets.grainSize * 0.16, 0.015, 0.48, 0.095);
        const gDensity = clamp(gr.density, 1, 16, 6);
        const gSpray = clamp(gr.spray, 0, 1, 0.22);
        const gPitchSemis = clamp(gr.pitch, -24, 24, 0) + modDelta * 1.5;

        const gBus = ctx.createGain();
        gBus.gain.value = grainMix * 0.82;
        gBus.connect(voiceMixSum);
        nodesToDisconnect.push(gBus);

        const gCount = Math.max(1, Math.min(8, Math.round(gDensity * clamp(durSec / 0.42, 0.5, 1.5, 1))));
        const baseRate = Math.pow(2, gPitchSemis / 12);
        const spreadSpan = Math.max(0.02, Math.min(durSec, 1.6) * 0.85);
        const bufDur = gBuf.duration;

        for (let g = 0; g < gCount; g++) {
          const gStart = startTime + (gCount === 1 ? 0 : (g / gCount) * spreadSpan + Math.random() * 0.01);
          const gDur = Math.min(gSizeSec, bufDur * 0.92);
          const gEnd = gStart + Math.max(0.012, gDur);
          if (gEnd > latestGrainEnd) latestGrainEnd = gEnd;

          const gSrc = ctx.createBufferSource();
          gSrc.buffer = gBuf;
          const detRatio = Math.pow(2, ((Math.random() * 2 - 1) * gSpray * 40) / 1200);
          gSrc.playbackRate.setValueAtTime(clamp(baseRate * detRatio, 0.125, 4.0, 1.0), gStart);

          const gEnv = ctx.createGain();
          const peakG = 0.65 / Math.sqrt(gCount);
          const halfG = Math.max(0.006, (gEnd - gStart) * 0.5);
          gEnv.gain.setValueAtTime(0.0001, gStart);
          gEnv.gain.linearRampToValueAtTime(peakG, gStart + halfG);
          gEnv.gain.linearRampToValueAtTime(0.0001, gEnd);

          const maxOffset = Math.max(0, bufDur - gDur - 0.004);
          const span = Math.max(0.01, maxOffset);
          const rawOff = gPos * maxOffset + (Math.random() * 2 - 1) * gSpray * bufDur * 0.35;
          const safeOff = clamp(((rawOff % span) + span) % span, 0, maxOffset, 0);

          gSrc.connect(gEnv);
          gEnv.connect(gBus);
          gSrc.start(gStart, safeOff, gDur + 0.01);
          gSrc.stop(gEnd + 0.02);
          nodesToStop.push(gSrc);
          nodesToDisconnect.push(gSrc, gEnv);
        }
      }
    }

    // 8. Optional 6-band Harmonic Modal Resonator
    const resMode = RESONATOR_MODES.includes(res.mode) ? res.mode : 'bypass';
    const resMix = clamp(res.mix, 0, 1, 0);
    const resOut = ctx.createGain();
    resOut.gain.value = 1.0;
    nodesToDisconnect.push(resOut);

    if (resMode !== 'bypass' && resMix > 0.01) {
      const resDecay = clamp((res.decay ?? 0.58) + modOffsets.resDecay * 0.55, 0.05, 1.0, 0.58);
      const resBright = clamp((res.brightness ?? 0.65) + modOffsets.resBright * 0.6, 0.05, 1.0, 0.65);

      const resDry = ctx.createGain();
      resDry.gain.value = 1 - resMix * 0.78;
      const resWet = ctx.createGain();
      resWet.gain.value = resMix * 1.1;

      voiceMixSum.connect(resDry);
      resDry.connect(resOut);
      resWet.connect(resOut);
      nodesToDisconnect.push(resDry, resWet);

      const ratios = RESONATOR_RATIOS[resMode] || RESONATOR_RATIOS.glass;
      const baseQ =
        resMode === 'glass' ? 24 : resMode === 'bell' ? 22 : resMode === 'string' ? 18 : resMode === 'wood' ? 8 : 12;
      const modeQ = baseQ + resDecay * (resMode === 'wood' ? 18 : 60);

      for (let i = 0; i < 6; i++) {
        const tf = oscAFreq * ratios[i];
        if (tf > nyquist * 0.88) continue;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(clampFreq(tf, nyquist, 36), startTime);
        bp.Q.setValueAtTime(modeQ * (1 - i * 0.07), startTime);

        const bg = ctx.createGain();
        const tilt = Math.pow(0.28 + resBright * 0.66, i);
        bg.gain.value = tilt * (resMode === 'wood' ? 0.52 : 0.4);

        voiceMixSum.connect(bp);
        bp.connect(bg);
        bg.connect(resWet);
        nodesToDisconnect.push(bp, bg);
      }
    } else {
      voiceMixSum.connect(resOut);
    }

    // 9. Warm drive WaveShaper
    const drive = clamp(flt.drive, 0, 1, 0.18);
    const driveNode = ctx.createWaveShaper();
    driveNode.curve = makeTanhCurve(1.0 + drive * 5.0, 256);
    resOut.connect(driveNode);
    nodesToDisconnect.push(driveNode);

    // 10. Dual Filter A + B (series or parallel) with keytrack & env2 sweep
    const routing = VALID_FILTER_ROUTINGS.has(flt.routing) ? flt.routing : 'series';
    const typeA = VALID_FILTER_TYPES.has(flt.typeA) ? flt.typeA : 'lowpass';
    const typeB = VALID_FILTER_TYPES.has(flt.typeB) ? flt.typeB : 'bandpass';
    const keytrack = clamp(flt.keytrack, 0, 1, 0.45);
    const envAmt = clamp(flt.envAmt, -1, 1, 0.42);
    const keyMult = Math.pow(2, keytrack * Math.log2(clamp(oscAFreq / 261.63, 0.125, 8.0, 1.0)));

    const baseCutA = clampFreq(
      (flt.cutoffA ?? 3400) * keyMult * Math.pow(2, modOffsets.cutoffA * 2.5 + modDelta * 0.55),
      nyquist,
      45
    );
    const peakCutA = clampFreq(baseCutA * Math.pow(2, envAmt * 3.8 + (velNorm - 0.5) * 0.5), nyquist, 45);
    const susCutA = clampFreq(baseCutA * Math.pow(2, envAmt * 3.8 * e2Sus), nyquist, 45);
    const resAVal = clamp((flt.resA ?? 2.4) + modOffsets.resA * 8.0, 0.2, 18, 2.4);

    const baseCutB = clampFreq((flt.cutoffB ?? 1850) * keyMult * Math.pow(2, modDelta * 0.35), nyquist, 45);
    const peakCutB = clampFreq(baseCutB * Math.pow(2, envAmt * 2.6), nyquist, 45);
    const susCutB = clampFreq(baseCutB * Math.pow(2, envAmt * 2.6 * e2Sus), nyquist, 45);
    const resBVal = clamp(flt.resB, 0.2, 18, 1.2);

    const filterA = ctx.createBiquadFilter();
    filterA.type = typeA;
    filterA.Q.setValueAtTime(resAVal, startTime);
    filterA.frequency.setValueAtTime(baseCutA, startTime);
    filterA.frequency.exponentialRampToValueAtTime(peakCutA, e2AtkEnd);
    filterA.frequency.exponentialRampToValueAtTime(susCutA, e2DecEnd);
    filterA.frequency.setValueAtTime(susCutA, e2SusEnd);
    filterA.frequency.exponentialRampToValueAtTime(baseCutA, e2End);

    const filterB = ctx.createBiquadFilter();
    filterB.type = typeB;
    filterB.Q.setValueAtTime(resBVal, startTime);
    filterB.frequency.setValueAtTime(baseCutB, startTime);
    filterB.frequency.exponentialRampToValueAtTime(peakCutB, e2AtkEnd);
    filterB.frequency.exponentialRampToValueAtTime(susCutB, e2DecEnd);
    filterB.frequency.setValueAtTime(susCutB, e2SusEnd);
    filterB.frequency.exponentialRampToValueAtTime(baseCutB, e2End);

    const filterOut = ctx.createGain();
    filterOut.gain.value = 1.0;
    if (routing === 'parallel') {
      const pGainA = ctx.createGain();
      const pGainB = ctx.createGain();
      pGainA.gain.value = 0.68;
      pGainB.gain.value = 0.68;
      driveNode.connect(filterA);
      driveNode.connect(filterB);
      filterA.connect(pGainA);
      filterB.connect(pGainB);
      pGainA.connect(filterOut);
      pGainB.connect(filterOut);
      nodesToDisconnect.push(pGainA, pGainB);
    } else {
      driveNode.connect(filterA);
      filterA.connect(filterB);
      filterB.connect(filterOut);
    }
    nodesToDisconnect.push(filterA, filterB, filterOut);

    // 11. Real audio-rate LFOs for cutoffA and pitch routes
    for (const route of audioLfoRoutes) {
      const shape = VALID_LFO_SHAPES.has(route.lfoCfg?.shape) ? route.lfoCfg.shape : 'sine';
      const rate = clamp(route.lfoCfg?.rate, 0.05, 16, 0.5);
      const depth = clamp(route.lfoCfg?.depth, 0, 1, 0);
      let lfoSrc;
      if (shape === 'sh') {
        const shBuf = this._ensureShBuffer();
        lfoSrc = ctx.createBufferSource();
        lfoSrc.buffer = shBuf;
        lfoSrc.loop = true;
        lfoSrc.playbackRate.setValueAtTime(clamp(rate / 32, 0.01, 8.0, 0.1), startTime);
      } else {
        lfoSrc = ctx.createOscillator();
        lfoSrc.type = shape;
        lfoSrc.frequency.setValueAtTime(rate, startTime);
      }
      const lfoGain = ctx.createGain();
      if (route.dst === 'cutoffA') {
        lfoGain.gain.value = clamp(baseCutA * Math.abs(route.amt) * depth * 0.72, 0, nyquist * 0.4, 0) * Math.sign(route.amt || 1);
        lfoSrc.connect(lfoGain);
        lfoGain.connect(filterA.frequency);
      } else {
        // pitch vibrato in cents
        lfoGain.gain.value = route.amt * depth * 120;
        lfoSrc.connect(lfoGain);
        for (const carrier of oscANodes) {
          lfoGain.connect(carrier.detune);
        }
      }
      autoStartNodes.push(lfoSrc);
      nodesToStop.push(lfoSrc);
      nodesToDisconnect.push(lfoSrc, lfoGain);
    }

    // 12. Amp Env (env1) with strictly monotonic ramps
    const amp = ctx.createGain();
    const peakAmp = 0.48 * velNorm;
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(Math.max(0.0002, peakAmp), e1AtkEnd);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0005, peakAmp * e1Sus), e1DecEnd);
    amp.gain.setValueAtTime(Math.max(0.0005, peakAmp * e1Sus), e1SusEnd);
    amp.gain.exponentialRampToValueAtTime(0.0001, e1End);

    filterOut.connect(amp);
    amp.connect(outGain);
    nodesToDisconnect.push(amp);

    const stopAt = Math.max(e1End, e2End, latestGrainEnd) + 0.04;
    for (const srcNode of autoStartNodes) {
      srcNode.start(startTime);
      srcNode.stop(stopAt);
    }

    const handle = this._createVoiceCleanupHandle(track.id, startTime, stopAt, outGain, nodesToStop, nodesToDisconnect);
    this._registerVoice(handle);
  }

  _triggerGranular(track, strip, startTime, freqHz, velNorm, durSec, panOffset, modDelta) {
    const ctx = this.ctx;
    const nyquist = ctx.sampleRate / 2;
    const p = track.engineParams?.granular || {};
    const custom = this._customSamples.get(track.id);
    const buf = custom?.buffer || this._ensureBuiltInBuffer(p.exciter || 'acoustic_bow');
    if (!buf) return;

    const position = clamp(p.position, 0, 1, 0.28);
    const grainSizeSec = clamp((p.grainSizeMs ?? 95) / 1000, 0.015, 0.48, 0.095);
    const density = clamp(p.density, 1, 16, 6);
    const spray = clamp(p.spray, 0, 1, 0.22);
    const pitchSemis = clamp(p.pitch, -24, 24, 0) + modDelta * 2.5;
    const resMode = RESONATOR_MODES.includes(p.resMode) ? p.resMode : 'glass';
    const decay = clamp((p.decay ?? 0.62) + modDelta * 0.22, 0.05, 1.0, 0.62);
    const brightness = clamp((p.brightness ?? 0.64) + modDelta * 0.35, 0.05, 1.0, 0.64);
    const wetDry = clamp(p.wetDry, 0, 1, 0.72);

    const { outGain, panner } = this._makeVoiceOut(strip, panOffset);
    const amp = ctx.createGain();
    const exciterSum = ctx.createGain();
    const dryGain = ctx.createGain();
    const wetSum = ctx.createGain();

    dryGain.gain.value = (1 - wetDry) * 0.85;
    wetSum.gain.value = wetDry * 1.15;

    exciterSum.connect(dryGain);
    dryGain.connect(amp);
    wetSum.connect(amp);
    amp.connect(outGain);

    // 6-band tuned Harmonic Modal Resonator filter bank
    const ratios = RESONATOR_RATIOS[resMode] || RESONATOR_RATIOS.glass;
    const baseQ =
      resMode === 'glass' ? 28 : resMode === 'bell' ? 24 : resMode === 'string' ? 20 : resMode === 'wood' ? 9 : 14;
    const modeQ = baseQ + decay * (resMode === 'wood' ? 20 : 68);
    const resNodes = [exciterSum, dryGain, wetSum, amp];
    if (panner) resNodes.push(panner);

    for (let i = 0; i < 6; i++) {
      const targetFreq = freqHz * ratios[i];
      if (targetFreq > nyquist * 0.88) continue;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clampFreq(targetFreq, nyquist, 36), startTime);
      bp.Q.setValueAtTime(modeQ * (1 - i * 0.07), startTime);

      const bandGain = ctx.createGain();
      const tilt = Math.pow(0.28 + brightness * 0.66, i);
      const scaleComp = resMode === 'wood' ? 0.55 : 0.42;
      bandGain.gain.value = tilt * scaleComp;

      exciterSum.connect(bp);
      bp.connect(bandGain);
      bandGain.connect(wetSum);
      resNodes.push(bp, bandGain);
    }

    // Windowed grain bursts
    const grainCount = Math.max(1, Math.min(10, Math.round(density * clamp(durSec / 0.42, 0.5, 1.8, 1))));
    const baseRate = Math.pow(2, pitchSemis / 12);
    const spreadSpan = Math.max(0.02, durSec * 0.85);
    const sources = [];
    const bufDur = buf.duration;
    let latestGrainEnd = startTime + Math.max(0.03, durSec);

    for (let g = 0; g < grainCount; g++) {
      const gStart = startTime + (grainCount === 1 ? 0 : (g / grainCount) * spreadSpan + Math.random() * 0.012);
      const gDur = Math.min(grainSizeSec, bufDur * 0.92);
      const gEnd = gStart + Math.max(0.012, gDur);
      if (gEnd > latestGrainEnd) latestGrainEnd = gEnd;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      const detuneRatio = Math.pow(2, ((Math.random() * 2 - 1) * spray * 45) / 1200);
      src.playbackRate.setValueAtTime(clamp(baseRate * detuneRatio, 0.125, 4.0, 1.0), gStart);

      const gEnv = ctx.createGain();
      const peakG = (0.62 / Math.sqrt(grainCount)) * velNorm;
      const halfG = Math.max(0.006, (gEnd - gStart) * 0.5);
      gEnv.gain.setValueAtTime(0.0001, gStart);
      gEnv.gain.linearRampToValueAtTime(peakG, gStart + halfG);
      gEnv.gain.linearRampToValueAtTime(0.0001, gEnd);

      const maxOffset = Math.max(0, bufDur - gDur - 0.004);
      const span = Math.max(0.01, maxOffset);
      const rawOffset = position * maxOffset + (Math.random() * 2 - 1) * spray * bufDur * 0.4;
      const safeOffset = clamp(((rawOffset % span) + span) % span, 0, maxOffset, 0);

      src.connect(gEnv);
      gEnv.connect(exciterSum);
      src.start(gStart, safeOffset, gDur + 0.01);
      src.stop(gEnd + 0.02);
      sources.push(src);
      resNodes.push(src, gEnv);
    }

    const tailSec = 0.12 + decay * 0.85;
    const endTime = latestGrainEnd + tailSec;
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(0.95, startTime + 0.014);
    amp.gain.setValueAtTime(0.95, Math.max(startTime + 0.02, latestGrainEnd));
    amp.gain.exponentialRampToValueAtTime(0.0001, endTime);

    const handle = this._createVoiceCleanupHandle(track.id, startTime, endTime, outGain, sources, resNodes);
    this._registerVoice(handle);
  }

  _triggerAnalog(track, strip, startTime, freqHz, velNorm, durSec, panOffset, modDelta) {
    const ctx = this.ctx;
    const nyquist = ctx.sampleRate / 2;
    const p = track.engineParams?.analog || {};

    const wave1 = VALID_WAVES.has(p.wave1) ? p.wave1 : 'sawtooth';
    const wave2 = VALID_WAVES.has(p.wave2) ? p.wave2 : 'triangle';
    const detune = clamp(p.detuneCents, 0, 50, 9);
    const subLevel = clamp(p.subLevel, 0, 1, 0.3);
    const baseCutoff = clampFreq((p.cutoff ?? 1650) * Math.pow(2, modDelta * 1.4), nyquist, 80);
    const resonance = clamp(p.resonance, 0.2, 18, 3.4);
    const filterEnv = clamp(p.filterEnv, 0, 1, 0.55);
    const atk = clamp(p.attack, 0.002, 2.0, 0.015);
    const dec = clamp(p.decay, 0.02, 3.0, 0.24);
    const sus = clamp(p.sustain, 0.02, 1.0, 0.45);
    const rel = clamp(p.release, 0.02, 4.0, 0.38);
    const drive = clamp(p.drive, 0, 1, 0.22);

    const atkEnd = startTime + atk;
    const decEnd = atkEnd + dec;
    const susEnd = Math.max(decEnd, startTime + Math.max(0.03, durSec));
    const endTime = susEnd + rel;

    const { outGain, panner } = this._makeVoiceOut(strip, panOffset);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const sub = ctx.createOscillator();
    osc1.type = wave1;
    osc2.type = wave2;
    sub.type = 'triangle';

    // Subtle organic analog drift
    const driftCents = (Math.random() * 2 - 1) * 3.2;
    osc1.frequency.setValueAtTime(clampFreq(freqHz, nyquist, 28), startTime);
    osc2.frequency.setValueAtTime(clampFreq(freqHz, nyquist, 28), startTime);
    sub.frequency.setValueAtTime(clampFreq(freqHz * 0.5, nyquist, 20), startTime);
    osc1.detune.setValueAtTime(-detune * 0.5 + driftCents, startTime);
    osc2.detune.setValueAtTime(detune * 0.5 + driftCents, startTime);
    osc1.detune.linearRampToValueAtTime(-detune * 0.5 - driftCents * 0.6, endTime);
    osc2.detune.linearRampToValueAtTime(detune * 0.5 + driftCents * 1.1, endTime);

    const mix = ctx.createGain();
    const osc1G = ctx.createGain();
    const osc2G = ctx.createGain();
    const subG = ctx.createGain();
    osc1G.gain.value = 0.44;
    osc2G.gain.value = 0.38;
    subG.gain.value = subLevel * 0.45;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(resonance, startTime);
    const peakCutoff = clampFreq(baseCutoff * (1 + filterEnv * 4.2 + velNorm * 0.9), nyquist, 90);
    filter.frequency.setValueAtTime(Math.max(70, baseCutoff * 0.72), startTime);
    filter.frequency.exponentialRampToValueAtTime(peakCutoff, Math.max(startTime + 0.004, atkEnd));
    filter.frequency.exponentialRampToValueAtTime(Math.max(70, baseCutoff), Math.max(startTime + 0.01, decEnd));

    const sat = ctx.createWaveShaper();
    sat.curve = makeTanhCurve(1.0 + drive * 4.5, 256);

    const amp = ctx.createGain();
    const peakAmp = 0.38 * velNorm;

    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(peakAmp, atkEnd);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0005, peakAmp * sus), decEnd);
    amp.gain.setValueAtTime(Math.max(0.0005, peakAmp * sus), susEnd);
    amp.gain.exponentialRampToValueAtTime(0.0001, endTime);

    osc1.connect(osc1G);
    osc2.connect(osc2G);
    sub.connect(subG);
    osc1G.connect(mix);
    osc2G.connect(mix);
    subG.connect(mix);
    mix.connect(sat);
    sat.connect(filter);
    filter.connect(amp);
    amp.connect(outGain);

    osc1.start(startTime);
    osc2.start(startTime);
    sub.start(startTime);
    osc1.stop(endTime + 0.03);
    osc2.stop(endTime + 0.03);
    sub.stop(endTime + 0.03);

    const nodes = [osc1, osc2, sub, osc1G, osc2G, subG, mix, sat, filter, amp];
    if (panner) nodes.push(panner);
    const handle = this._createVoiceCleanupHandle(track.id, startTime, endTime, outGain, [osc1, osc2, sub], nodes);
    this._registerVoice(handle);
  }

  _triggerFm(track, strip, startTime, freqHz, velNorm, durSec, panOffset, modDelta) {
    const ctx = this.ctx;
    const nyquist = ctx.sampleRate / 2;
    const p = track.engineParams?.fm || {};

    const ratio = clamp(p.ratio, 0.25, 16, 2.0);
    const baseModIndex = clamp((p.modIndex ?? 3.2) * (1 + modDelta * 0.65), 0, 18, 3.2);
    const feedback = clamp(p.feedback, 0, 1, 0.15);
    const modDecay = clamp(p.modDecay, 0.02, 4.0, 0.42);
    const op2Ratio = clamp(p.op2Ratio, 0.25, 16, 3.0);
    const op2Amount = clamp(p.op2Amount, 0, 1, 0.25);
    const atk = clamp(p.attack, 0.002, 2.0, 0.01);
    const dec = clamp(p.decay, 0.02, 3.0, 0.32);
    const sus = clamp(p.sustain, 0.02, 1.0, 0.35);
    const rel = clamp(p.release, 0.02, 4.0, 0.55);

    const atkEnd = startTime + atk;
    const decEnd = atkEnd + dec;
    const susEnd = Math.max(decEnd, startTime + Math.max(0.03, durSec));
    const endTime = susEnd + rel;

    const { outGain, panner } = this._makeVoiceOut(strip, panOffset);
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(clampFreq(freqHz, nyquist, 28), startTime);

    const mod1 = ctx.createOscillator();
    mod1.type = 'sine';
    const mod1Freq = clampFreq(freqHz * ratio, nyquist, 10);
    mod1.frequency.setValueAtTime(mod1Freq, startTime);

    const mod1Shape = ctx.createWaveShaper();
    mod1Shape.curve = makeFmFeedbackCurve(feedback, 256);

    const mod1Gain = ctx.createGain();
    const maxDev = clamp(freqHz * baseModIndex * (0.55 + velNorm * 0.75), 0.5, nyquist * 0.65, freqHz);
    mod1Gain.gain.setValueAtTime(maxDev, startTime);
    mod1Gain.gain.exponentialRampToValueAtTime(Math.max(0.5, maxDev * 0.12), startTime + modDecay);

    const mod2 = ctx.createOscillator();
    mod2.type = 'sine';
    const mod2Freq = clampFreq(freqHz * op2Ratio, nyquist, 10);
    mod2.frequency.setValueAtTime(mod2Freq, startTime);
    const mod2Gain = ctx.createGain();
    const op2Dev = clamp(mod1Freq * op2Amount * 2.4, 0.1, nyquist * 0.45, 0.1);
    mod2Gain.gain.setValueAtTime(op2Amount > 0.001 ? op2Dev : 0.0001, startTime);
    mod2Gain.gain.exponentialRampToValueAtTime(
      op2Amount > 0.001 ? Math.max(0.1, op2Dev * 0.08) : 0.0001,
      startTime + modDecay * 0.75
    );

    const amp = ctx.createGain();
    const peakAmp = 0.42 * velNorm;
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(peakAmp, atkEnd);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0005, peakAmp * sus), decEnd);
    amp.gain.setValueAtTime(Math.max(0.0005, peakAmp * sus), susEnd);
    amp.gain.exponentialRampToValueAtTime(0.0001, endTime);

    mod2.connect(mod2Gain);
    mod2Gain.connect(mod1.frequency);
    mod1.connect(mod1Shape);
    mod1Shape.connect(mod1Gain);
    mod1Gain.connect(carrier.frequency);
    carrier.connect(amp);
    amp.connect(outGain);

    carrier.start(startTime);
    mod1.start(startTime);
    mod2.start(startTime);
    carrier.stop(endTime + 0.03);
    mod1.stop(endTime + 0.03);
    mod2.stop(endTime + 0.03);

    const nodes = [carrier, mod1, mod2, mod1Shape, mod1Gain, mod2Gain, amp];
    if (panner) nodes.push(panner);
    const handle = this._createVoiceCleanupHandle(track.id, startTime, endTime, outGain, [carrier, mod1, mod2], nodes);
    this._registerVoice(handle);
  }

  _getOrSynthesizeKsBuffer(key, params) {
    if (this._ksCache.has(key)) {
      return this._ksCache.get(key);
    }
    const raw = synthesizeKarplusStrong(params);
    const buf = this.ctx.createBuffer(1, raw.length, this.ctx.sampleRate);
    buf.getChannelData(0).set(raw);
    if (this._ksCache.size >= 40) {
      const oldestKey = this._ksCache.keys().next().value;
      this._ksCache.delete(oldestKey);
    }
    this._ksCache.set(key, buf);
    return buf;
  }

  _triggerTamboura(track, strip, startTime, freqHz, velNorm, durSec, panOffset, modDelta) {
    const ctx = this.ctx;
    const nyquist = ctx.sampleRate / 2;
    const p = track.engineParams?.tamboura || {};

    const jawari = clamp((p.jawari ?? 0.48) + modDelta * 0.25, 0, 1, 0.48);
    const damping = clamp(p.damping, 0.05, 0.95, 0.38);
    const sympathetic = clamp(p.sympathetic, 0, 1, 0.52);
    const detune = clamp(p.detune, 0, 1, 0.18);
    const decay = clamp(p.decay, 0.35, 4.5, 1.85);
    const brightness = clamp((p.brightness ?? 0.6) + modDelta * 0.28, 0.05, 1, 0.6);

    const totalDur = clamp(Math.max(durSec, decay * 0.85) + 0.4, 0.8, 4.4, 2.0);
    const atk = clamp(p.attack, 0.005, Math.max(0.05, totalDur * 0.45), 0.04);
    const safeFreq = clampFreq(freqHz, Math.min(nyquist * 0.4, 2600), 36);
    const cacheKey = `tb:${Math.round(safeFreq * 4)}:${Math.round(jawari * 10)}:${Math.round(damping * 10)}:${Math.round(decay * 5)}`;
    const buf = this._getOrSynthesizeKsBuffer(cacheKey, {
      sampleRate: ctx.sampleRate,
      freqHz: safeFreq,
      durationSec: totalDur,
      decaySec: decay,
      damping,
      hardness: 0.42 + brightness * 0.4,
      pluckPos: 0.16,
      jawari,
    });

    const { outGain, panner } = this._makeVoiceOut(strip, panOffset);

    // Primary string + subtle detuned shimmer twin drone
    const srcA = ctx.createBufferSource();
    srcA.buffer = buf;
    const srcB = ctx.createBufferSource();
    srcB.buffer = buf;
    srcB.detune.setValueAtTime(detune * 11, startTime);

    const bridgeShape = ctx.createWaveShaper();
    bridgeShape.curve = makeJawariCurve(jawari, 512);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(clampFreq(700 + brightness * 6800, nyquist, 300), startTime);

    const srcMix = ctx.createGain();
    const gA = ctx.createGain();
    const gB = ctx.createGain();
    gA.gain.value = 0.68;
    gB.gain.value = 0.36 * (0.35 + detune * 0.65);

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.82;
    const sympSum = ctx.createGain();
    sympSum.gain.value = sympathetic * 0.9;

    const nodes = [srcA, srcB, gA, gB, srcMix, bridgeShape, toneFilter, dryGain, sympSum];
    if (panner) nodes.push(panner);

    // Sympathetic octave / fifth drone resonators
    const sympRatios = [1.0, 1.5, 2.0, 3.0];
    for (let i = 0; i < sympRatios.length; i++) {
      const rf = safeFreq * sympRatios[i];
      if (rf > nyquist * 0.82) continue;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(rf, startTime);
      bp.Q.setValueAtTime(22 + i * 6, startTime);
      const bg = ctx.createGain();
      bg.gain.value = i === 0 ? 0.5 : i === 1 ? 0.42 : 0.32;
      toneFilter.connect(bp);
      bp.connect(bg);
      bg.connect(sympSum);
      nodes.push(bp, bg);
    }

    const amp = ctx.createGain();
    const endTime = startTime + totalDur;
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(0.56 * velNorm, startTime + atk);
    amp.gain.exponentialRampToValueAtTime(0.0001, endTime);

    srcA.connect(gA);
    srcB.connect(gB);
    gA.connect(srcMix);
    gB.connect(srcMix);
    srcMix.connect(bridgeShape);
    bridgeShape.connect(toneFilter);
    toneFilter.connect(dryGain);
    dryGain.connect(amp);
    sympSum.connect(amp);
    amp.connect(outGain);
    nodes.push(amp);

    srcA.start(startTime);
    srcB.start(startTime);
    srcA.stop(endTime + 0.02);
    srcB.stop(endTime + 0.02);

    const handle = this._createVoiceCleanupHandle(track.id, startTime, endTime, outGain, [srcA, srcB], nodes);
    this._registerVoice(handle);
  }

  _triggerGuitar(track, strip, startTime, freqHz, velNorm, durSec, panOffset, modDelta) {
    const ctx = this.ctx;
    const nyquist = ctx.sampleRate / 2;
    const p = track.engineParams?.guitar || {};

    const pluckPos = clamp((p.pluckPos ?? 0.26) + modDelta * 0.14, 0.06, 0.9, 0.26);
    const hardness = clamp((p.hardness ?? 0.58) + modDelta * 0.2, 0.05, 1, 0.58);
    const damping = clamp(p.damping, 0.05, 0.95, 0.36);
    const decay = clamp(p.decay, 0.15, 3.8, 0.78);
    const bodyRes = clamp(p.bodyRes, 0, 1, 0.45);

    const totalDur = clamp(Math.max(durSec, decay) + 0.25, 0.35, 3.6, 1.1);
    const safeFreq = clampFreq(freqHz, Math.min(nyquist * 0.42, 3200), 55);
    const cacheKey = `gt:${Math.round(safeFreq * 4)}:${Math.round(pluckPos * 10)}:${Math.round(hardness * 10)}:${Math.round(damping * 10)}:${Math.round(decay * 5)}`;
    const buf = this._getOrSynthesizeKsBuffer(cacheKey, {
      sampleRate: ctx.sampleRate,
      freqHz: safeFreq,
      durationSec: totalDur,
      decaySec: decay,
      damping,
      hardness,
      pluckPos,
      jawari: 0,
    });

    const { outGain, panner } = this._makeVoiceOut(strip, panOffset);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Wooden acoustic guitar body formant resonators
    const bodySpecs = [
      { f: 108, q: 3.8, g: 0.65 },
      { f: 225, q: 4.5, g: 0.52 },
      { f: 440, q: 3.2, g: 0.38 },
      { f: 2350, q: 1.8, g: 0.26 },
    ];
    const directGain = ctx.createGain();
    directGain.gain.value = 1 - bodyRes * 0.4;
    const bodySum = ctx.createGain();
    bodySum.gain.value = bodyRes * 0.95;

    const nodes = [src, directGain, bodySum];
    if (panner) nodes.push(panner);

    for (const spec of bodySpecs) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clampFreq(spec.f, nyquist, 60), startTime);
      bp.Q.setValueAtTime(spec.q, startTime);
      const bg = ctx.createGain();
      bg.gain.value = spec.g;
      src.connect(bp);
      bp.connect(bg);
      bg.connect(bodySum);
      nodes.push(bp, bg);
    }

    const amp = ctx.createGain();
    const endTime = startTime + totalDur;
    const sustainHoldEnd = Math.max(startTime + 0.015, startTime + Math.min(durSec, totalDur * 0.65));
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(0.76 * velNorm, startTime + 0.004);
    amp.gain.setValueAtTime(0.76 * velNorm, sustainHoldEnd);
    amp.gain.exponentialRampToValueAtTime(0.0001, endTime);

    src.connect(directGain);
    directGain.connect(amp);
    bodySum.connect(amp);
    amp.connect(outGain);
    nodes.push(amp);

    src.start(startTime);
    src.stop(endTime + 0.02);

    const handle = this._createVoiceCleanupHandle(track.id, startTime, endTime, outGain, [src], nodes);
    this._registerVoice(handle);
  }
}
