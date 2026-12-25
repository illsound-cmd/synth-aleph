// Face 3 (-Z Back): SYNTH LAB — Hybrid Bio-Modular Synthesizer
// Pure ES module, zero external dependencies, strict 3-color Midnight Blueprint palette.

import {
  ENGINE_TYPES,
  FILTER_ROUTINGS,
  FILTER_TYPES,
  GRANULAR_EXCITERS,
  LFO_SHAPES,
  MOD_SOURCES,
  MOD_TARGETS,
  OSC_B_WAVES,
  RESONATOR_MODES,
  SYNTH_PRESETS,
  SYNTH_PRESET_LABELS,
  WAVETABLE_NAMES,
  bus,
  createDefaultEngineParams,
  midiToFreq,
  midiToNoteName,
} from '../contracts.js';

const STYLE_ID = 'synthlab-blueprint-styles';

const SUB_TABS = [
  { id: 'osc', label: 'OSC & FOLD' },
  { id: 'granular', label: 'GRANULAR .WAV' },
  { id: 'filter', label: 'FILTER & ENVS' },
  { id: 'mod', label: 'DNA MOD MATRIX' },
];

const EXCITER_LABELS = {
  acoustic_bow: 'BOW',
  metallic_shimmer: 'METAL',
  pink_noise: 'PINK',
  harmonic_organ: 'ORGAN',
  wood_mallet: 'WOOD',
};

const MOD_SOURCE_LABELS = {
  none: '— OFF',
  dna_c1: 'DNA C1 (P)',
  dna_c2: 'DNA C2 (V)',
  dna_c3: 'DNA C3 (D)',
  dna_c4: 'DNA C4 (MOD)',
  lfo1: 'LFO 1',
  lfo2: 'LFO 2',
  lfo3: 'LFO 3',
  env2: 'MOD ENV 2',
  velocity: 'VELOCITY',
};

const MOD_TARGET_LABELS = {
  none: '— OFF',
  cutoffA: 'FILTER A CUT',
  resA: 'FILTER A RES',
  fmIndex: 'FM INDEX',
  wavefold: 'WAVEFOLD',
  oscAMorph: 'OSC A MORPH',
  grainPos: 'GRAIN POS',
  grainSize: 'GRAIN SIZE',
  resBright: 'RES BRIGHT',
  resDecay: 'RES DECAY',
  pitch: 'PITCH',
  pan: 'PAN',
};

const FILTER_TYPE_LABELS = {
  lowpass: 'LP',
  bandpass: 'BP',
  highpass: 'HP',
  notch: 'NT',
};

const LFO_SHAPE_LABELS = {
  sine: 'SINE',
  triangle: 'TRI',
  sawtooth: 'SAW',
  sh: 'S&H',
};

const ENGINE_LABELS = {
  hybrid: 'HYBRID',
  granular: 'GRANULAR',
  tamboura: 'TAMBOURA',
  guitar: 'GUITAR',
  midi: 'MIDI OUT',
};

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return n < lo ? lo : n > hi ? hi : n;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function logToNorm(val, min, max) {
  const lo = Math.max(1e-6, min);
  const hi = Math.max(lo * 1.001, max);
  const v = clamp(val, lo, hi);
  return Math.log(v / lo) / Math.log(hi / lo);
}

function normToLog(t, min, max) {
  const lo = Math.max(1e-6, min);
  const hi = Math.max(lo * 1.001, max);
  const x = clamp(t, 0, 1);
  return lo * Math.pow(hi / lo, x);
}

function fmtHz(hz) {
  const n = clamp(hz, 1, 24000);
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 1 : 2)} kHz`;
  return `${Math.round(n)} Hz`;
}

function fmtSec(sec) {
  const s = clamp(sec, 0.001, 10);
  if (s >= 1) return `${s.toFixed(2)} s`;
  return `${Math.round(s * 1000)} ms`;
}

function fmtPct(v, signed = false) {
  const p = Math.round(clamp(v, signed ? -1 : 0, 1) * 100);
  if (signed && p > 0) return `+${p}%`;
  return `${p}%`;
}

function fmtRate(hz) {
  const n = clamp(hz, 0.01, 40);
  return n >= 10 ? `${n.toFixed(1)} Hz` : `${n.toFixed(2)} Hz`;
}

function fmtDb(db) {
  if (!Number.isFinite(db) || db <= -58) return '-∞ dB';
  if (db >= -0.5) return 'CLIP';
  return `${db.toFixed(1)} dB`;
}

function shortGene(gene) {
  const s = String(gene || '').trim();
  if (!s) return '---';
  return s.length > 6 ? s.slice(0, 6) : s;
}

function evalLfoShape(shape, phase01) {
  const p = ((phase01 % 1) + 1) % 1;
  switch (shape) {
    case 'triangle':
      return p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
    case 'sawtooth':
      return 2 * p - 1;
    case 'sh': {
      const idx = Math.floor(phase01);
      const x = Math.sin(idx * 12.9898 + 78.233) * 43758.5453;
      return (x - Math.floor(x)) * 2 - 1;
    }
    case 'sine':
    default:
      return Math.sin(p * Math.PI * 2);
  }
}

function sampleWavetable(table, phase01, morph = 0) {
  const p = ((phase01 % 1) + 1) % 1;
  const th = p * Math.PI * 2;
  const m = clamp(morph, 0, 1);
  let base = 0;
  let upper = 0;
  switch (table) {
    case 'saw': {
      for (let h = 1; h <= 8; h++) base += Math.sin(h * th) / h;
      base *= 0.62;
      upper = Math.sin(th) * 0.55 + Math.sin(2 * th) * 0.35 + Math.sin(4 * th) * 0.28 + Math.sin(7 * th) * 0.22;
      break;
    }
    case 'pulse': {
      const pw = 0.5 - m * 0.34;
      base = p < pw ? 0.85 : -0.85;
      upper = base * 0.75 + Math.sin(3 * th) * 0.25;
      break;
    }
    case 'glass': {
      base = Math.sin(th) * 0.65 + Math.sin(3 * th) * 0.25 + Math.sin(5 * th) * 0.14;
      upper = Math.sin(th) * 0.4 + Math.sin(4 * th) * 0.35 + Math.sin(7 * th) * 0.25 + Math.sin(9 * th) * 0.18;
      break;
    }
    case 'formant': {
      base = Math.sin(th) * 0.5 + Math.sin(3 * th) * 0.45 + Math.sin(5 * th) * 0.2;
      upper = Math.sin(2 * th) * 0.4 + Math.sin(6 * th) * 0.45 + Math.sin(8 * th) * 0.25;
      break;
    }
    case 'bell': {
      base = Math.sin(th) * 0.55 + Math.sin(2 * th) * 0.25 + Math.sin(3.5 * th) * 0.35;
      upper = Math.sin(th) * 0.3 + Math.sin(4.2 * th) * 0.38 + Math.sin(6.8 * th) * 0.32;
      break;
    }
    case 'fold_tri': {
      const tri = 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25));
      base = tri * 0.9;
      upper = Math.sin(tri * Math.PI * (1 + m * 2.2));
      break;
    }
    case 'biospectral': {
      base = Math.sin(th) * 0.5 + Math.sin(2 * th + 0.4) * 0.26 + Math.sin(3 * th) * 0.2 + Math.sin(5 * th) * 0.14;
      upper = Math.sin(th + 0.2) * 0.3 + Math.sin(3 * th) * 0.3 + Math.sin(6 * th) * 0.25 + Math.sin(10 * th) * 0.22;
      break;
    }
    case 'sine':
    default: {
      base = Math.sin(th);
      upper = Math.sin(th) * 0.72 + Math.sin(2 * th) * 0.32 + Math.sin(3 * th) * 0.14;
      break;
    }
  }
  return clamp((1 - m) * base + m * upper, -1, 1);
}

function sampleOscBWave(wave, phase01, fold = 0) {
  const p = ((phase01 % 1) + 1) % 1;
  let y = 0;
  switch (wave) {
    case 'triangle':
      y = p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
      break;
    case 'sawtooth':
      y = 2 * p - 1;
      break;
    case 'square':
      y = p < 0.5 ? 0.92 : -0.92;
      break;
    case 'noise': {
      const x = Math.sin(p * 1234.567) * 43758.5453;
      y = (x - Math.floor(x)) * 2 - 1;
      break;
    }
    case 'sine':
    default:
      y = Math.sin(p * Math.PI * 2);
      break;
  }
  const f = clamp(fold, 0, 1);
  if (f > 0.005) {
    const drive = 1 + f * 3.8;
    y = Math.sin(y * drive * Math.PI * 0.5);
  }
  return clamp(y, -1, 1);
}

function computeFilterMag(type, cutoffHz, resQ, freqHz) {
  const fc = clamp(cutoffHz, 20, 20000);
  const f = clamp(freqHz, 15, 22000);
  const q = clamp(resQ, 0.4, 20);
  const r = f / fc;
  const r2 = r * r;
  const denom = Math.sqrt((1 - r2) * (1 - r2) + (r / q) * (r / q)) || 1e-6;
  if (type === 'highpass') return r2 / denom;
  if (type === 'bandpass') return (r / q) / denom;
  if (type === 'notch') return Math.abs(1 - r2) / denom;
  return 1 / denom;
}

function makeFallbackExciterPeaks(exciterName, bins = 128) {
  const out = new Float32Array(bins);
  for (let i = 0; i < bins; i++) {
    const t = i / Math.max(1, bins - 1);
    let v = 0.2;
    if (exciterName === 'metallic_shimmer') {
      v = (0.35 + 0.6 * Math.abs(Math.sin(t * 28.5))) * (0.45 + 0.55 * Math.sin(t * Math.PI));
    } else if (exciterName === 'pink_noise') {
      const h = Math.sin(i * 12.9898) * 43758.5453;
      v = 0.3 + 0.55 * (h - Math.floor(h));
    } else if (exciterName === 'harmonic_organ') {
      v = 0.55 + 0.3 * Math.sin(t * Math.PI * 6) + 0.1 * Math.cos(t * Math.PI * 14);
    } else if (exciterName === 'wood_mallet') {
      const strike = (t * 4) % 1;
      v = Math.exp(-strike * 5.2) * (0.65 + 0.35 * Math.abs(Math.sin(t * 41)));
    } else {
      // acoustic_bow
      v = (0.28 + 0.62 * Math.sin(t * Math.PI)) * (0.72 + 0.28 * Math.sin(t * 19));
    }
    out[i] = clamp(v, 0.04, 0.98);
  }
  return out;
}

function buildOscASvgPath(table, morph, w = 136, h = 34) {
  const pts = [];
  const mid = h / 2;
  const amp = h * 0.4;
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (t * w).toFixed(1);
    const y = (mid - sampleWavetable(table, t, morph) * amp).toFixed(1);
    pts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  return pts.join(' ');
}

function buildOscBSvgPath(wave, wavefold, w = 136, h = 34) {
  const pts = [];
  const mid = h / 2;
  const amp = h * 0.4;
  const steps = 72;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (t * w).toFixed(1);
    const y = (mid - sampleOscBWave(wave, t, wavefold) * amp).toFixed(1);
    pts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  return pts.join(' ');
}

function buildAdsrSvgData(env, w = 180, h = 50) {
  const padX = 6;
  const padY = 6;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  const aW = Math.max(4, Math.sqrt(clamp(env.attack, 0.001, 2.5) / 2.5) * innerW * 0.28);
  const dW = Math.max(6, Math.sqrt(clamp(env.decay, 0.01, 2.5) / 2.5) * innerW * 0.28);
  const rW = Math.max(6, Math.sqrt(clamp(env.release, 0.01, 3.5) / 3.5) * innerW * 0.30);
  const used = aW + dW + rW;
  const sW = Math.max(18, innerW - Math.min(used, innerW - 18));
  const scale = used > innerW - 18 ? (innerW - 18) / used : 1;

  const x0 = padX;
  const y0 = padY + innerH;
  const x1 = x0 + aW * scale;
  const y1 = padY;
  const x2 = x1 + dW * scale;
  const y2 = padY + innerH * (1 - clamp(env.sustain, 0, 1));
  const x3 = x2 + sW;
  const y3 = y2;
  const x4 = Math.min(w - padX, x3 + rW * scale);
  const y4 = y0;

  const linePath = `M${x0.toFixed(1)},${y0.toFixed(1)} L${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} L${x3.toFixed(1)},${y3.toFixed(1)} L${x4.toFixed(1)},${y4.toFixed(1)}`;
  const areaPath = `${linePath} L${x4.toFixed(1)},${y0.toFixed(1)} Z`;
  const nodes = [
    [x1, y1],
    [x2, y2],
    [x3, y3],
  ];
  return { linePath, areaPath, nodes };
}

function buildFilterSvgData(flt, w = 220, h = 44) {
  const padX = 4;
  const padY = 5;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  const steps = 68;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const freq = normToLog(t, 28, 18000);
    const mA = computeFilterMag(flt.typeA, flt.cutoffA, flt.resA, freq);
    const mB = computeFilterMag(flt.typeB, flt.cutoffB, flt.resB, freq);
    const mag = flt.routing === 'parallel' ? 0.55 * (mA + mB) : mA * mB;
    const db = 20 * Math.log10(Math.max(mag, 0.008));
    // Map -36 dB .. +14 dB into canvas height
    const yNorm = clamp((db + 36) / 50, 0, 1);
    const x = padX + t * innerW;
    const y = padY + innerH * (1 - yNorm);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  const linePath = pts.join(' ');
  const areaPath = `${linePath} L${(padX + innerW).toFixed(1)},${(padY + innerH).toFixed(1)} L${padX.toFixed(1)},${(padY + innerH).toFixed(1)} Z`;
  const cutAX = (padX + logToNorm(flt.cutoffA, 28, 18000) * innerW).toFixed(1);
  const cutBX = (padX + logToNorm(flt.cutoffB, 28, 18000) * innerW).toFixed(1);
  return { linePath, areaPath, cutAX, cutBX };
}

function buildLfoSvgPath(shape, w = 44, h = 18) {
  const pts = [];
  const mid = h / 2;
  const amp = h * 0.36;
  if (shape === 'sh') {
    const vals = [0.6, -0.5, 0.85, -0.15, 0.25, -0.8];
    const stepW = w / vals.length;
    vals.forEach((val, idx) => {
      const x0 = (idx * stepW).toFixed(1);
      const x1 = ((idx + 1) * stepW).toFixed(1);
      const y = (mid - val * amp).toFixed(1);
      pts.push(`${idx === 0 ? 'M' : 'L'}${x0},${y} L${x1},${y}`);
    });
    return pts.join(' ');
  }
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (t * w).toFixed(1);
    const y = (mid - evalLfoShape(shape, t) * amp).toFixed(1);
    pts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  return pts.join(' ');
}

function injectStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
/* SYNTHא v2 — Face 3 (-Z Back) SYNTH LAB Scoped Midnight Blueprint Styles */
.sl-root {
  --sl-void: #060824;
  --sl-panel: #080B32;
  --sl-recess: #04061B;
  --sl-ice: #E6ECFF;
  --sl-ice-70: rgba(230, 236, 255, 0.72);
  --sl-ice-48: rgba(230, 236, 255, 0.48);
  --sl-ice-24: rgba(230, 236, 255, 0.24);
  --sl-ice-14: rgba(230, 236, 255, 0.14);
  --sl-ice-08: rgba(230, 236, 255, 0.08);
  --sl-ice-04: rgba(230, 236, 255, 0.04);
  --sl-yellow: #F2EC8B;
  --sl-yellow-62: rgba(242, 236, 139, 0.62);
  --sl-yellow-22: rgba(242, 236, 139, 0.22);
  --sl-yellow-10: rgba(242, 236, 139, 0.10);
  --sl-red: #E84855;
  --sl-red-20: rgba(232, 72, 85, 0.20);
  --sl-font: 'IBM Plex Mono', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 8px;
  gap: 6px;
  box-sizing: border-box;
  background: var(--sl-void);
  color: var(--sl-ice);
  font-family: var(--sl-font);
  font-size: 10px;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  user-select: none;
}

.sl-root *, .sl-root *::before, .sl-root *::after {
  box-sizing: border-box;
}

/* Header */
.sl-header {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex-shrink: 0;
}

.sl-header-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex-wrap: nowrap;
}

.sl-brand {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 7px;
  height: 24px;
  background: var(--sl-panel);
  border: 1px solid var(--sl-ice-24);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  white-space: nowrap;
  flex-shrink: 0;
}

.sl-brand-axis {
  color: var(--sl-yellow);
  font-weight: 600;
  font-size: 9px;
}

.sl-track-strip {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.sl-track-pill {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0px;
  height: 28px;
  padding: 1px 2px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-14);
  color: var(--sl-ice-70);
  font-family: var(--sl-font);
  font-size: 8.5px;
  letter-spacing: 0.02em;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 90ms ease, background 90ms ease, color 90ms ease;
}

.sl-root.sl-wide .sl-track-pill {
  flex-direction: row;
  gap: 3px;
  height: 24px;
  padding: 0 4px;
  font-size: 9px;
}

.sl-track-pill:hover {
  border-color: var(--sl-ice-48);
  color: var(--sl-ice);
}

.sl-track-pill.is-selected {
  background: var(--sl-panel);
  border-color: var(--sl-yellow);
  color: var(--sl-ice);
  box-shadow: inset 0 0 0 1px rgba(242, 236, 139, 0.22);
}

.sl-track-pill.is-muted {
  opacity: 0.48;
}

.sl-track-top {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  line-height: 1;
}

.sl-track-dot {
  width: 4.5px;
  height: 4.5px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--sl-ice-24);
  transition: background 60ms linear, box-shadow 60ms linear;
}

.sl-track-pill.is-selected .sl-track-dot {
  background: var(--sl-ice-70);
}

.sl-track-dot.is-flash {
  background: var(--sl-yellow) !important;
  box-shadow: 0 0 7px var(--sl-yellow);
}

.sl-track-num {
  font-weight: 700;
  line-height: 1;
  color: inherit;
}

.sl-track-gene {
  display: block;
  max-width: 100%;
  font-size: 7.2px;
  line-height: 1.05;
  color: var(--sl-ice-48);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sl-track-pill.is-selected .sl-track-gene {
  color: var(--sl-yellow);
}

.sl-root.sl-wide .sl-track-gene {
  font-size: 8.5px;
}

.sl-root.sl-narrow .sl-track-gene {
  display: none;
}

.sl-ctrl-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.sl-field-inline {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.sl-field-inline.is-engine {
  flex: 0.82;
}

.sl-field-inline.is-preset {
  flex: 1.28;
}

.sl-tag {
  font-size: 8.5px;
  letter-spacing: 0.08em;
  color: var(--sl-ice-48);
  text-transform: uppercase;
  white-space: nowrap;
  flex-shrink: 0;
}

.sl-select {
  width: 100%;
  min-width: 0;
  height: 24px;
  padding: 0 6px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-24);
  color: var(--sl-ice);
  font-family: var(--sl-font);
  font-size: 10px;
  letter-spacing: 0.02em;
  outline: none;
  cursor: pointer;
}

.sl-select:hover, .sl-select:focus {
  border-color: var(--sl-yellow);
}

.sl-select-compact {
  height: 21px;
  font-size: 9px;
  padding: 0 4px;
}

.sl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 24px;
  padding: 0 10px;
  background: var(--sl-panel);
  border: 1px solid var(--sl-ice-24);
  color: var(--sl-ice);
  font-family: var(--sl-font);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  white-space: nowrap;
  cursor: pointer;
  transition: background 90ms ease, border-color 90ms ease, color 90ms ease;
}

.sl-btn:hover {
  border-color: var(--sl-ice);
  background: rgba(230, 236, 255, 0.09);
}

.sl-btn-accent {
  border-color: var(--sl-yellow-62);
  color: var(--sl-yellow);
  background: var(--sl-yellow-10);
}

.sl-btn-accent:hover {
  border-color: var(--sl-yellow);
  background: var(--sl-yellow-22);
}

.sl-btn-danger {
  border-color: rgba(232, 72, 85, 0.65);
  color: var(--sl-red);
  background: var(--sl-red-20);
}

.sl-btn-danger:hover {
  border-color: var(--sl-red);
  background: rgba(232, 72, 85, 0.34);
}

.sl-btn-sm {
  height: 20px;
  padding: 0 7px;
  font-size: 8.5px;
}

/* Scope Canvas */
.sl-scope-wrap {
  position: relative;
  height: 94px;
  flex-shrink: 0;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-24);
  overflow: hidden;
}

.sl-root.sl-wide .sl-scope-wrap {
  height: 118px;
}

.sl-scope-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

/* Submodule Segmented Tabs */
.sl-subtabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 3px;
  flex-shrink: 0;
}

.sl-subtab {
  height: 25px;
  padding: 0 4px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-14);
  color: var(--sl-ice-48);
  font-family: var(--sl-font);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: border-color 90ms ease, background 90ms ease, color 90ms ease;
}

.sl-subtab:hover {
  border-color: var(--sl-ice-48);
  color: var(--sl-ice);
}

.sl-subtab.is-active {
  background: var(--sl-yellow-10);
  border-color: var(--sl-yellow);
  color: var(--sl-yellow);
}

/* Deck Body */
.sl-deck {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 1px;
}

.sl-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.sl-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}

.sl-root.sl-narrow .sl-grid-2,
.sl-root.sl-narrow .sl-grid-3 {
  grid-template-columns: minmax(0, 1fr);
}

.sl-module {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 7px 8px;
  background: var(--sl-panel);
  border: 1px solid var(--sl-ice-14);
  min-width: 0;
}

.sl-module::before,
.sl-module::after {
  content: '';
  position: absolute;
  width: 5px;
  height: 5px;
  pointer-events: none;
}

.sl-module::before {
  top: -1px;
  left: -1px;
  border-top: 1px solid var(--sl-ice-48);
  border-left: 1px solid var(--sl-ice-48);
}

.sl-module::after {
  bottom: -1px;
  right: -1px;
  border-bottom: 1px solid var(--sl-ice-48);
  border-right: 1px solid var(--sl-ice-48);
}

.sl-mod-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--sl-ice-14);
}

.sl-mod-title {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--sl-ice);
  white-space: nowrap;
}

.sl-mod-sub {
  font-size: 8.5px;
  color: var(--sl-yellow);
  letter-spacing: 0.06em;
  white-space: nowrap;
}

/* Inline SVG Preview Boxes */
.sl-svg-box {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 36px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-14);
  overflow: hidden;
}

.sl-svg-box.is-tall {
  height: 50px;
}

.sl-svg-box.is-filter {
  height: 44px;
}

.sl-svg-box svg {
  display: block;
  width: 100%;
  height: 100%;
}

/* Parameter Sliders */
.sl-params {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.sl-params-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 8px;
}

.sl-params-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px 8px;
}

.sl-params-grid-4 {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px 6px;
}

.sl-param {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sl-param-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
}

.sl-param-label {
  font-size: 8.5px;
  letter-spacing: 0.07em;
  color: var(--sl-ice-48);
  white-space: nowrap;
}

.sl-param-val {
  font-size: 9px;
  font-weight: 700;
  color: var(--sl-ice);
  white-space: nowrap;
}

.sl-param.is-accent .sl-param-val {
  color: var(--sl-yellow);
}

.sl-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 14px;
  margin: 0;
  background: transparent;
  cursor: pointer;
}

.sl-range:focus {
  outline: none;
}

.sl-range::-webkit-slider-runnable-track {
  height: 3px;
  background: linear-gradient(
    to right,
    var(--sl-ice-70) 0%,
    var(--sl-ice-70) var(--fill, 50%),
    var(--sl-ice-14) var(--fill, 50%),
    var(--sl-ice-14) 100%
  );
  border: 1px solid var(--sl-ice-08);
}

.sl-range.is-accent::-webkit-slider-runnable-track {
  background: linear-gradient(
    to right,
    var(--sl-yellow) 0%,
    var(--sl-yellow) var(--fill, 50%),
    var(--sl-ice-14) var(--fill, 50%),
    var(--sl-ice-14) 100%
  );
}

.sl-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 7px;
  height: 12px;
  margin-top: -5px;
  background: var(--sl-ice);
  border: 1px solid var(--sl-void);
}

.sl-range.is-accent::-webkit-slider-thumb {
  background: var(--sl-yellow);
}

.sl-range::-moz-range-track {
  height: 3px;
  background: var(--sl-ice-14);
}

.sl-range::-moz-range-progress {
  height: 3px;
  background: var(--sl-ice-70);
}

.sl-range.is-accent::-moz-range-progress {
  background: var(--sl-yellow);
}

.sl-range::-moz-range-thumb {
  width: 7px;
  height: 12px;
  border-radius: 0;
  background: var(--sl-ice);
  border: 1px solid var(--sl-void);
}

.sl-range.is-accent::-moz-range-thumb {
  background: var(--sl-yellow);
}

/* Segmented pills / chips */
.sl-seg {
  display: inline-flex;
  gap: 2px;
}

.sl-seg-btn {
  height: 20px;
  padding: 0 7px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-14);
  color: var(--sl-ice-48);
  font-family: var(--sl-font);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  cursor: pointer;
}

.sl-seg-btn:hover {
  border-color: var(--sl-ice-48);
  color: var(--sl-ice);
}

.sl-seg-btn.is-active {
  background: var(--sl-yellow-10);
  border-color: var(--sl-yellow);
  color: var(--sl-yellow);
}

.sl-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}

.sl-chip {
  height: 21px;
  padding: 0 7px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-14);
  color: var(--sl-ice-70);
  font-family: var(--sl-font);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  cursor: pointer;
}

.sl-chip:hover {
  border-color: var(--sl-ice-48);
  color: var(--sl-ice);
}

.sl-chip.is-active {
  background: var(--sl-yellow-10);
  border-color: var(--sl-yellow);
  color: var(--sl-yellow);
}

/* Granular Dropzone & Waveform */
.sl-dropzone {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  background: var(--sl-recess);
  border: 1px dashed var(--sl-ice-48);
  cursor: pointer;
  transition: border-color 110ms ease, background 110ms ease;
}

.sl-dropzone:hover,
.sl-dropzone.is-dragover {
  border-color: var(--sl-yellow);
  background: var(--sl-yellow-10);
}

.sl-drop-meta {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
}

.sl-drop-title {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.07em;
  color: var(--sl-ice);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sl-drop-title.is-loaded {
  color: var(--sl-yellow);
}

.sl-drop-sub {
  font-size: 8.5px;
  color: var(--sl-ice-48);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sl-drop-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.sl-grain-canvas-wrap {
  position: relative;
  height: 66px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-14);
  overflow: hidden;
}

.sl-root.sl-wide .sl-grain-canvas-wrap {
  height: 90px;
}

.sl-grain-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

/* Toggle Switch */
.sl-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 7px;
  height: 20px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-24);
  color: var(--sl-ice-48);
  font-family: var(--sl-font);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  cursor: pointer;
}

.sl-toggle-dot {
  width: 6px;
  height: 6px;
  border: 1px solid var(--sl-ice-48);
}

.sl-toggle.is-on {
  border-color: var(--sl-yellow);
  color: var(--sl-yellow);
  background: var(--sl-yellow-10);
}

.sl-toggle.is-on .sl-toggle-dot {
  background: var(--sl-yellow);
  border-color: var(--sl-yellow);
}

/* Mod Matrix */
.sl-matrix-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sl-matrix-row {
  display: grid;
  grid-template-columns: 16px minmax(0, 1.05fr) 12px minmax(0, 1.05fr) minmax(72px, 1fr) 36px 52px;
  align-items: center;
  gap: 4px;
  padding: 3px 4px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-08);
}

.sl-root.sl-narrow .sl-matrix-row {
  grid-template-columns: 16px minmax(0, 1fr) 10px minmax(0, 1fr) 56px 32px;
}

.sl-root.sl-narrow .sl-matrix-meter {
  display: none;
}

.sl-matrix-idx {
  font-size: 8.5px;
  color: var(--sl-ice-48);
  text-align: center;
}

.sl-matrix-arrow {
  font-size: 9px;
  color: var(--sl-yellow);
  text-align: center;
}

.sl-matrix-val {
  font-size: 8.5px;
  font-weight: 700;
  color: var(--sl-ice);
  text-align: right;
}

.sl-matrix-meter {
  position: relative;
  height: 8px;
  background: rgba(230, 236, 255, 0.06);
  border: 1px solid var(--sl-ice-14);
  overflow: hidden;
}

.sl-matrix-meter-zero {
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--sl-ice-48);
}

.sl-matrix-meter-fill {
  position: absolute;
  top: 1px;
  bottom: 1px;
  left: 50%;
  width: 0%;
  background: var(--sl-yellow);
  opacity: 0.9;
}

.sl-lfo-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 5px 6px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-14);
}

.sl-lfo-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.sl-lfo-name {
  font-size: 9px;
  font-weight: 700;
  color: var(--sl-yellow);
  letter-spacing: 0.07em;
}

.sl-lfo-svg {
  width: 44px;
  height: 18px;
  flex-shrink: 0;
  border: 1px solid var(--sl-ice-14);
  background: var(--sl-void);
}

/* MIDI & Dedicated Engine Panels */
.sl-notice {
  padding: 8px 10px;
  background: var(--sl-recess);
  border-left: 2px solid var(--sl-yellow);
  border-top: 1px solid var(--sl-ice-14);
  border-right: 1px solid var(--sl-ice-14);
  border-bottom: 1px solid var(--sl-ice-14);
  color: var(--sl-ice-70);
  font-size: 9.5px;
  line-height: 1.4;
}

.sl-string-diagram {
  height: 54px;
  background: var(--sl-recess);
  border: 1px solid var(--sl-ice-14);
}

.sl-inline-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.sl-deck::-webkit-scrollbar {
  width: 5px;
}

.sl-deck::-webkit-scrollbar-track {
  background: var(--sl-recess);
}

.sl-deck::-webkit-scrollbar-thumb {
  background: var(--sl-ice-24);
}

.sl-deck::-webkit-scrollbar-thumb:hover {
  background: var(--sl-yellow-62);
}
`;
  document.head.appendChild(style);
}

export class FaceSynthLab {
  constructor({ rootEl, state, audioEngine, midiBridge = null, onSelectTrack, onStateChange, onToast } = {}) {
    this.rootEl = rootEl || null;
    this.state = state || null;
    this.audioEngine = audioEngine || null;
    this.midiBridge = midiBridge || null;
    this.onSelectTrack = typeof onSelectTrack === 'function' ? onSelectTrack : () => {};
    this.onStateChange = typeof onStateChange === 'function' ? onStateChange : () => {};
    this.onToast = typeof onToast === 'function' ? onToast : () => {};

    this._subTab = 'osc';
    this._visible = false;
    this._needsRender = false;
    this._destroyed = false;
    this._rafId = null;
    this._resizeObserver = null;

    // Live audio visualization buffers
    this._waveBuf = new Float32Array(512);
    this._specBuf = new Uint8Array(256);
    this._scopeCanvas = null;
    this._scopeCtx = null;
    this._grainCanvas = null;
    this._grainCtx = null;

    // Cached live DOM refs (zero rerender on note:trigger / rAF)
    this._trackDotEls = [];
    this._trackFlashAt = new Float64Array(8);
    this._matrixFillEls = [];
    this._grainMarkers = [];
    this._lastTriggerInfo = null;
    this._env2TriggerAt = 0;
    this._env2Vel = 0;
    this._dnaVals = [0.22, 0.72, 0.45, 0.5];
    this._lastNoteTime = 0;
    this._lastSentMidiText = 'NONE';
    this._peakDb = -60;
    this._lastPeakReadAt = 0;

    // Cached SVG update targets
    this._oscAPathEl = null;
    this._oscBPathEl = null;
    this._env1Els = null;
    this._env2Els = null;
    this._filterEls = null;
    this._stringSvgEl = null;

    this._unsubs = [
      bus.on('track:selected', () => this._handleTrackSelected()),
      bus.on('genome:loaded', () => this._handleGenomeLoaded()),
      bus.on('note:trigger', (payload) => this._handleNoteTrigger(payload)),
    ];

    injectStyles();
  }

  _toast(message, kind = 'info') {
    this.onToast(message, kind);
  }

  _getSelectedTrackId() {
    return clamp(Math.floor(Number(this.state?.selectedTrackId ?? 0)), 0, 7);
  }

  _getTrack(trackId = this._getSelectedTrackId()) {
    const tracks = this.state?.tracks;
    if (!Array.isArray(tracks) || tracks.length === 0) return null;
    return tracks[clamp(trackId, 0, tracks.length - 1)] || tracks[0];
  }

  _ensureEngineParams(track) {
    if (!track) return null;
    if (!track.engineParams || typeof track.engineParams !== 'object') {
      track.engineParams = createDefaultEngineParams('glass_helix');
    }
    const defaults = createDefaultEngineParams('glass_helix');
    if (!track.engineParams.hybrid) {
      track.engineParams.hybrid = defaults.hybrid;
    } else {
      const h = track.engineParams.hybrid;
      h.oscA = { ...defaults.hybrid.oscA, ...(h.oscA || {}) };
      h.oscB = { ...defaults.hybrid.oscB, ...(h.oscB || {}) };
      h.granular = { ...defaults.hybrid.granular, ...(h.granular || {}) };
      h.resonator = { ...defaults.hybrid.resonator, ...(h.resonator || {}) };
      h.filter = { ...defaults.hybrid.filter, ...(h.filter || {}) };
      h.env1 = { ...defaults.hybrid.env1, ...(h.env1 || {}) };
      h.env2 = { ...defaults.hybrid.env2, ...(h.env2 || {}) };
      if (!Array.isArray(h.lfos) || h.lfos.length < 3) {
        h.lfos = defaults.hybrid.lfos.map((d, i) => ({ ...d, ...(h.lfos?.[i] || {}) }));
      }
      if (!Array.isArray(h.modMatrix) || h.modMatrix.length < 6) {
        h.modMatrix = defaults.hybrid.modMatrix.map((d, i) => ({ ...d, ...(h.modMatrix?.[i] || {}) }));
      }
    }
    if (!track.engineParams.granular) {
      track.engineParams.granular = defaults.granular;
    } else {
      track.engineParams.granular = { ...defaults.granular, ...track.engineParams.granular };
    }
    if (!track.engineParams.tamboura) {
      track.engineParams.tamboura = defaults.tamboura;
    } else {
      track.engineParams.tamboura = { ...defaults.tamboura, ...track.engineParams.tamboura };
    }
    if (!track.engineParams.guitar) {
      track.engineParams.guitar = defaults.guitar;
    } else {
      track.engineParams.guitar = { ...defaults.guitar, ...track.engineParams.guitar };
    }
    return track.engineParams;
  }

  _handleTrackSelected() {
    if (this._destroyed || this._selectingTrack) return;
    if (!this._visible) {
      this._needsRender = true;
      return;
    }
    this.render();
  }

  _handleGenomeLoaded() {
    if (this._destroyed) return;
    if (!this._visible) {
      this._needsRender = true;
      return;
    }
    this.render();
  }

  _handleNoteTrigger(payload) {
    if (this._destroyed || !payload) return;
    const tid = Number(payload.trackId);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (Number.isFinite(tid) && tid >= 0 && tid < 8) {
      this._trackFlashAt[tid] = now;
      const dot = this._trackDotEls[tid];
      if (dot) dot.classList.add('is-flash');
    }

    const selId = this._getSelectedTrackId();
    if (tid === selId) {
      const dec = Number.isFinite(Number(payload.dec)) ? Number(payload.dec) : 0;
      const vel = clamp(Number(payload.velocity ?? 96), 0, 127);
      const dur = clamp(Number(payload.durationSec ?? 0.35), 0.01, 6);
      const mod = clamp(Number(payload.modValue ?? 0.5), 0, 1);

      this._lastTriggerInfo = {
        codon: payload.codon || '---',
        dec,
        noteName: payload.noteName || midiToNoteName(payload.midi ?? 60),
        freqHz: Number(payload.freqHz) || midiToFreq(payload.midi ?? 60),
        velocity: vel,
        durationSec: dur,
        timeMs: now,
      };
      this._lastNoteTime = now;
      this._env2TriggerAt = now;
      this._env2Vel = vel / 127;
      this._dnaVals = [clamp(dec / 63, 0, 1), vel / 127, clamp(dur / 2, 0, 1), mod];

      // Spawn animated grain marker on granular canvas
      const track = this._getTrack(selId);
      const gCfg = track?.engine === 'granular'
        ? track.engineParams?.granular
        : track?.engineParams?.hybrid?.granular;
      if (gCfg) {
        const basePos = clamp(gCfg.position ?? 0.25, 0, 1);
        const spray = clamp(gCfg.spray ?? 0.2, 0, 1);
        const count = clamp(Math.round((gCfg.density ?? 6) / 2), 1, 5);
        for (let i = 0; i < count; i++) {
          const jitter = (Math.random() - 0.5) * spray;
          this._grainMarkers.push({
            pos: clamp(basePos + jitter, 0.01, 0.99),
            bornAt: now + i * 28,
            lifeMs: 420 + Math.random() * 260,
          });
        }
        if (this._grainMarkers.length > 32) {
          this._grainMarkers.splice(0, this._grainMarkers.length - 32);
        }
      }
    }
  }

  _isOrbiting() {
    if (this.state?.cubeOrbit) return true;
    try {
      return Boolean(this.rootEl?.closest?.('.orbit-mode, .is-turning'));
    } catch {
      return false;
    }
  }

  _emitState(trackId) {
    this.onStateChange({ type: 'track', trackId });
  }

  _updateSizeClasses() {
    if (!this.rootEl) return;
    const w = this.rootEl.clientWidth || 0;
    const isWide = Boolean(this.state?.wideMode) || w >= 760;
    const isNarrow = !isWide && w > 0 && w < 520;
    this.rootEl.classList.toggle('sl-wide', isWide);
    this.rootEl.classList.toggle('sl-narrow', isNarrow);
  }

  render() {
    if (this._destroyed || !this.rootEl) return;
    const track = this._getTrack();
    if (!track) return;
    this._ensureEngineParams(track);
    this._needsRender = false;

    const prevDeck = this.rootEl.querySelector('.sl-deck');
    const prevScrollTop = prevDeck ? prevDeck.scrollTop : 0;

    this._updateSizeClasses();

    const html = `
      <div class="sl-root${this.state?.wideMode || (this.rootEl.clientWidth || 0) >= 760 ? ' sl-wide' : ''}${(this.rootEl.clientWidth || 0) > 0 && (this.rootEl.clientWidth || 0) < 520 ? ' sl-narrow' : ''}">
        ${this._renderHeader(track)}
        <div class="sl-scope-wrap">
          <canvas class="sl-scope-canvas" data-role="scope-canvas"></canvas>
        </div>
        ${track.engine === 'hybrid' ? this._renderSubTabs() : ''}
        <div class="sl-deck" data-role="deck">
          ${this._renderDeckBody(track)}
        </div>
      </div>
    `;

    this.rootEl.innerHTML = html;

    // Cache live refs
    const innerRoot = this.rootEl.firstElementChild;
    if (innerRoot && this.rootEl.clientWidth >= 760) innerRoot.classList.add('sl-wide');
    this._trackDotEls = Array.from({ length: 8 }, (_, i) =>
      this.rootEl.querySelector(`[data-track-dot="${i}"]`)
    );
    this._scopeCanvas = this.rootEl.querySelector('[data-role="scope-canvas"]');
    this._scopeCtx = this._scopeCanvas ? this._scopeCanvas.getContext('2d') : null;
    this._grainCanvas = this.rootEl.querySelector('[data-role="grain-canvas"]');
    this._grainCtx = this._grainCanvas ? this._grainCanvas.getContext('2d') : null;
    this._matrixFillEls = Array.from({ length: 6 }, (_, i) =>
      this.rootEl.querySelector(`[data-matrix-fill="${i}"]`)
    );
    this._oscAPathEl = this.rootEl.querySelector('[data-svg="oscA-path"]');
    this._oscBPathEl = this.rootEl.querySelector('[data-svg="oscB-path"]');
    this._filterEls = {
      line: this.rootEl.querySelector('[data-svg="filter-line"]'),
      area: this.rootEl.querySelector('[data-svg="filter-area"]'),
      cutA: this.rootEl.querySelector('[data-svg="filter-cutA"]'),
      cutB: this.rootEl.querySelector('[data-svg="filter-cutB"]'),
    };
    this._env1Els = this._queryEnvSvg('env1');
    this._env2Els = this._queryEnvSvg('env2');
    this._stringSvgEl = this.rootEl.querySelector('[data-svg="string-diagram"]');

    this._bindEvents(track);
    this._sizeCanvases();
    this._drawScopeFrame(typeof performance !== 'undefined' ? performance.now() : Date.now());
    this._drawGrainFrame(typeof performance !== 'undefined' ? performance.now() : Date.now());

    const deck = this.rootEl.querySelector('.sl-deck');
    if (deck && prevScrollTop > 0) deck.scrollTop = prevScrollTop;

    this._setupResizeObserver();
    if (this._visible || this._isOrbiting()) {
      this._startLoop();
    }
  }

  _queryEnvSvg(prefix) {
    const line = this.rootEl?.querySelector(`[data-svg="${prefix}-line"]`);
    if (!line) return null;
    return {
      line,
      area: this.rootEl.querySelector(`[data-svg="${prefix}-area"]`),
      n0: this.rootEl.querySelector(`[data-svg="${prefix}-n0"]`),
      n1: this.rootEl.querySelector(`[data-svg="${prefix}-n1"]`),
      n2: this.rootEl.querySelector(`[data-svg="${prefix}-n2"]`),
    };
  }

  _renderHeader(track) {
    const selId = track.id;
    const tracks = Array.isArray(this.state?.tracks) ? this.state.tracks : [];
    const pills = tracks
      .slice(0, 8)
      .map((t, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        const cls = [
          'sl-track-pill',
          idx === selId ? 'is-selected' : '',
          t.mute ? 'is-muted' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `<button type="button" class="${cls}" data-action="select-track" data-track-id="${idx}" title="Track ${num}: ${esc(t.gene)} (${esc(t.engine)})">
          <span class="sl-track-top">
            <span class="sl-track-dot" data-track-dot="${idx}"></span>
            <span class="sl-track-num">${num}</span>
          </span>
          <span class="sl-track-gene">${esc(shortGene(t.gene))}</span>
        </button>`;
      })
      .join('');

    const engineOpts = ENGINE_TYPES.map(
      (eng) =>
        `<option value="${eng}"${track.engine === eng ? ' selected' : ''}>${ENGINE_LABELS[eng] || eng.toUpperCase()}</option>`
    ).join('');

    const currentPreset = track.engine === 'hybrid' ? track.engineParams?.hybrid?.preset || '' : '';
    const presetOpts = Object.keys(SYNTH_PRESETS)
      .map(
        (id) =>
          `<option value="${id}"${currentPreset === id ? ' selected' : ''}>${esc(SYNTH_PRESET_LABELS[id] || id)}</option>`
      )
      .join('');

    return `
      <header class="sl-header">
        <div class="sl-header-row">
          <div class="sl-brand">
            <span>SYNTH LAB</span>
            <span class="sl-brand-axis">-Z</span>
          </div>
          <div class="sl-track-strip" role="tablist" aria-label="Track selector">
            ${pills}
          </div>
        </div>
        <div class="sl-ctrl-bar">
          <label class="sl-field-inline is-engine">
            <span class="sl-tag">ENG</span>
            <select class="sl-select" data-action="engine-select" aria-label="Synth engine">
              ${engineOpts}
            </select>
          </label>
          <label class="sl-field-inline is-preset">
            <span class="sl-tag">PATCH</span>
            <select class="sl-select" data-action="preset-select" aria-label="Hybrid sound preset">
              ${!currentPreset ? '<option value="" selected>— LOAD PRESET —</option>' : ''}
              ${presetOpts}
            </select>
          </label>
          <button type="button" class="sl-btn sl-btn-accent" data-action="audition" title="Audition current track">
            ♪ AUDITION
          </button>
        </div>
      </header>
    `;
  }

  _renderSubTabs() {
    return `
      <nav class="sl-subtabs" role="tablist" aria-label="Hybrid synth submodules">
        ${SUB_TABS.map(
          (tab) => `<button type="button" class="sl-subtab${this._subTab === tab.id ? ' is-active' : ''}" data-action="subtab" data-subtab="${tab.id}" role="tab" aria-selected="${this._subTab === tab.id ? 'true' : 'false'}">${tab.label}</button>`
        ).join('')}
      </nav>
    `;
  }

  _renderDeckBody(track) {
    switch (track.engine) {
      case 'granular':
        return this._renderStandaloneGranular(track);
      case 'tamboura':
        return this._renderTambouraPanel(track);
      case 'guitar':
        return this._renderGuitarPanel(track);
      case 'midi':
        return this._renderMidiPanel(track);
      case 'hybrid':
      default:
        return this._renderHybridSubTab(track);
    }
  }

  _renderHybridSubTab(track) {
    const h = track.engineParams.hybrid;
    switch (this._subTab) {
      case 'granular':
        return this._renderHybridGranular(track, h);
      case 'filter':
        return this._renderHybridFilterEnvs(h);
      case 'mod':
        return this._renderHybridModMatrix(h);
      case 'osc':
      default:
        return this._renderHybridOscFold(h);
    }
  }

  _renderSlider({ path, label, value, min, max, step, display, accent = false, log = false }) {
    const norm = log ? logToNorm(value, min, max) : clamp((value - min) / Math.max(1e-9, max - min), 0, 1);
    const fillPct = `${(norm * 100).toFixed(1)}%`;
    const sliderVal = log ? norm.toFixed(4) : String(value);
    const sliderMin = log ? '0' : String(min);
    const sliderMax = log ? '1' : String(max);
    const sliderStep = log ? '0.002' : String(step);
    return `
      <div class="sl-param${accent ? ' is-accent' : ''}">
        <div class="sl-param-head">
          <span class="sl-param-label">${esc(label)}</span>
          <span class="sl-param-val" data-val-for="${esc(path)}">${esc(display)}</span>
        </div>
        <input
          type="range"
          class="sl-range${accent ? ' is-accent' : ''}"
          style="--fill:${fillPct}"
          data-param="${esc(path)}"
          data-log="${log ? '1' : '0'}"
          data-orig-min="${min}"
          data-orig-max="${max}"
          min="${sliderMin}"
          max="${sliderMax}"
          step="${sliderStep}"
          value="${sliderVal}"
          aria-label="${esc(label)}"
        />
      </div>
    `;
  }

  _renderHybridOscFold(h) {
    const oscA = h.oscA;
    const oscB = h.oscB;
    const tableOpts = WAVETABLE_NAMES.map(
      (n) => `<option value="${n}"${oscA.table === n ? ' selected' : ''}>${n.toUpperCase()}</option>`
    ).join('');
    const waveOpts = OSC_B_WAVES.map(
      (n) => `<option value="${n}"${oscB.wave === n ? ' selected' : ''}>${n.toUpperCase()}</option>`
    ).join('');

    return `
      <div class="sl-grid-2">
        <section class="sl-module">
          <div class="sl-mod-head">
            <span class="sl-mod-title">OSC A // WAVETABLE MORPH</span>
            <span class="sl-mod-sub">${esc(String(oscA.table).toUpperCase())}</span>
          </div>
          <div class="sl-svg-box">
            <svg viewBox="0 0 136 34" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" y1="17" x2="136" y2="17" stroke="rgba(230,236,255,0.16)" stroke-dasharray="2 3" stroke-width="0.7" />
              <line x1="68" y1="0" x2="68" y2="34" stroke="rgba(230,236,255,0.1)" stroke-width="0.7" />
              <path data-svg="oscA-path" d="${buildOscASvgPath(oscA.table, oscA.morph)}" fill="none" stroke="#E6ECFF" stroke-width="1.35" />
            </svg>
          </div>
          <div class="sl-inline-row" style="justify-content:space-between;">
            <label class="sl-field-inline" style="flex:1;">
              <span class="sl-tag">TBL</span>
              <select class="sl-select sl-select-compact" data-select-param="hybrid.oscA.table">${tableOpts}</select>
            </label>
            <div class="sl-seg" title="Unison voices">
              ${[1, 2, 3]
                .map(
                  (u) => `<button type="button" class="sl-seg-btn${Number(oscA.unison) === u ? ' is-active' : ''}" data-action="set-unison" data-val="${u}">${u}U</button>`
                )
                .join('')}
            </div>
          </div>
          <div class="sl-params">
            ${this._renderSlider({ path: 'hybrid.oscA.morph', label: 'MORPH', value: oscA.morph, min: 0, max: 1, step: 0.01, display: fmtPct(oscA.morph), accent: true })}
            <div class="sl-params-grid">
              ${this._renderSlider({ path: 'hybrid.oscA.oct', label: 'OCT', value: oscA.oct, min: -2, max: 2, step: 1, display: `${oscA.oct > 0 ? '+' : ''}${Math.round(oscA.oct)}` })}
              ${this._renderSlider({ path: 'hybrid.oscA.semi', label: 'SEMI', value: oscA.semi, min: -12, max: 12, step: 1, display: `${oscA.semi > 0 ? '+' : ''}${Math.round(oscA.semi)} st` })}
            </div>
            <div class="sl-params-grid">
              ${this._renderSlider({ path: 'hybrid.oscA.detune', label: 'DETUNE', value: oscA.detune, min: 0, max: 40, step: 0.5, display: `${Number(oscA.detune).toFixed(1)} ct` })}
              ${this._renderSlider({ path: 'hybrid.oscA.level', label: 'LEVEL', value: oscA.level, min: 0, max: 1, step: 0.01, display: fmtPct(oscA.level) })}
            </div>
          </div>
        </section>

        <section class="sl-module">
          <div class="sl-mod-head">
            <span class="sl-mod-title">OSC B // FM &amp; WAVEFOLD</span>
            <span class="sl-mod-sub">${esc(String(oscB.wave).toUpperCase())}</span>
          </div>
          <div class="sl-svg-box">
            <svg viewBox="0 0 136 34" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" y1="17" x2="136" y2="17" stroke="rgba(230,236,255,0.16)" stroke-dasharray="2 3" stroke-width="0.7" />
              <line x1="68" y1="0" x2="68" y2="34" stroke="rgba(230,236,255,0.1)" stroke-width="0.7" />
              <path data-svg="oscB-path" d="${buildOscBSvgPath(oscB.wave, oscB.wavefold)}" fill="none" stroke="#F2EC8B" stroke-width="1.35" />
            </svg>
          </div>
          <label class="sl-field-inline">
            <span class="sl-tag">WAVE</span>
            <select class="sl-select sl-select-compact" data-select-param="hybrid.oscB.wave">${waveOpts}</select>
          </label>
          <div class="sl-params">
            ${this._renderSlider({ path: 'hybrid.oscB.ratio', label: 'FM RATIO', value: oscB.ratio, min: 0.25, max: 8, step: 0.05, display: `${Number(oscB.ratio).toFixed(2)}×` })}
            <div class="sl-params-grid">
              ${this._renderSlider({ path: 'hybrid.oscB.fmIndex', label: 'FM INDEX', value: oscB.fmIndex, min: 0, max: 12, step: 0.05, display: Number(oscB.fmIndex).toFixed(2), accent: true })}
              ${this._renderSlider({ path: 'hybrid.oscB.wavefold', label: 'WAVEFOLD', value: oscB.wavefold, min: 0, max: 1, step: 0.01, display: fmtPct(oscB.wavefold), accent: true })}
            </div>
            <div class="sl-params-grid">
              ${this._renderSlider({ path: 'hybrid.oscB.subLevel', label: 'SUB -1 OCT', value: oscB.subLevel, min: 0, max: 1, step: 0.01, display: fmtPct(oscB.subLevel) })}
              ${this._renderSlider({ path: 'hybrid.oscB.level', label: 'LEVEL', value: oscB.level, min: 0, max: 1, step: 0.01, display: fmtPct(oscB.level) })}
            </div>
          </div>
        </section>
      </div>
    `;
  }

  _getSampleMeta(track) {
    return track.customSample || this.audioEngine?.getCustomSampleMeta?.(track.id) || null;
  }

  _renderDropzoneAndCanvas(track, gCfg) {
    const meta = this._getSampleMeta(track);
    const hasCustom = Boolean(meta && meta.name);
    const title = hasCustom
      ? `WAV // ${meta.name}`
      : 'DROP .WAV SAMPLE OR CLICK TO LOAD';
    const sub = hasCustom
      ? `${Number(meta.durationSec || 0).toFixed(2)} s · ${Math.round(meta.sampleRate || 44100)} Hz · Custom Grain Source`
      : `Using built-in exciter: ${EXCITER_LABELS[gCfg.exciter] || gCfg.exciter}`;

    return `
      <div class="sl-dropzone" data-action="wav-dropzone" title="Drop audio file (.wav, .mp3, .ogg, .flac, .aiff) or click to pick">
        <div class="sl-drop-meta">
          <div class="sl-drop-title${hasCustom ? ' is-loaded' : ''}">${esc(title)}</div>
          <div class="sl-drop-sub">${esc(sub)}</div>
        </div>
        <div class="sl-drop-actions">
          <button type="button" class="sl-btn sl-btn-sm sl-btn-accent" data-action="wav-browse">LOAD .WAV</button>
          ${hasCustom ? '<button type="button" class="sl-btn sl-btn-sm" data-action="wav-clear">CLEAR</button>' : ''}
        </div>
        <input type="file" data-role="wav-input" accept=".wav,.mp3,.ogg,.flac,.m4a,.aif,.aiff,audio/*" hidden />
      </div>
      <div class="sl-grain-canvas-wrap">
        <canvas class="sl-grain-canvas" data-role="grain-canvas"></canvas>
      </div>
    `;
  }

  _renderExciterChips(activeExciter, scope) {
    return `
      <div class="sl-chip-row" role="group" aria-label="Built-in exciters">
        ${GRANULAR_EXCITERS.map(
          (ex) => `<button type="button" class="sl-chip${activeExciter === ex ? ' is-active' : ''}" data-action="set-exciter" data-scope="${scope}" data-val="${ex}" title="${esc(ex)}">${EXCITER_LABELS[ex] || ex.toUpperCase()}</button>`
        ).join('')}
      </div>
    `;
  }

  _renderHybridGranular(track, h) {
    const g = h.granular;
    const r = h.resonator;
    const resOpts = RESONATOR_MODES.map(
      (m) => `<option value="${m}"${r.mode === m ? ' selected' : ''}>${m.toUpperCase()}</option>`
    ).join('');

    return `
      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">GRANULAR LAYER // DROP-IN .WAV &amp; EXCITERS</span>
          <button type="button" class="sl-toggle${g.enabled ? ' is-on' : ''}" data-action="toggle-granular">
            <span class="sl-toggle-dot"></span>
            <span>${g.enabled ? 'ENABLED' : 'BYPASSED'}</span>
          </button>
        </div>
        ${this._renderDropzoneAndCanvas(track, g)}
        <div class="sl-inline-row" style="justify-content:space-between;">
          <span class="sl-tag">EXCITERS</span>
          ${this._renderExciterChips(g.exciter, 'hybrid')}
        </div>
        <div class="sl-params-grid-3">
          ${this._renderSlider({ path: 'hybrid.granular.mix', label: 'MIX', value: g.mix, min: 0, max: 1, step: 0.01, display: fmtPct(g.mix), accent: true })}
          ${this._renderSlider({ path: 'hybrid.granular.position', label: 'POS', value: g.position, min: 0, max: 1, step: 0.005, display: fmtPct(g.position), accent: true })}
          ${this._renderSlider({ path: 'hybrid.granular.grainSizeMs', label: 'SIZE MS', value: g.grainSizeMs, min: 12, max: 400, step: 1, display: `${Math.round(g.grainSizeMs)} ms` })}
          ${this._renderSlider({ path: 'hybrid.granular.density', label: 'DENSITY', value: g.density, min: 1, max: 16, step: 1, display: `${Math.round(g.density)} gr` })}
          ${this._renderSlider({ path: 'hybrid.granular.spray', label: 'SPRAY', value: g.spray, min: 0, max: 1, step: 0.01, display: fmtPct(g.spray) })}
          ${this._renderSlider({ path: 'hybrid.granular.pitch', label: 'PITCH', value: g.pitch, min: -24, max: 24, step: 1, display: `${g.pitch > 0 ? '+' : ''}${Math.round(g.pitch)} st` })}
        </div>
      </section>

      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">6-BAND MODAL RESONATOR</span>
          <span class="sl-mod-sub">${esc(String(r.mode).toUpperCase())}</span>
        </div>
        <div class="sl-params-grid-4" style="align-items:end;">
          <label class="sl-param">
            <span class="sl-param-label">MODE</span>
            <select class="sl-select sl-select-compact" data-select-param="hybrid.resonator.mode">${resOpts}</select>
          </label>
          ${this._renderSlider({ path: 'hybrid.resonator.decay', label: 'DECAY', value: r.decay, min: 0, max: 1, step: 0.01, display: fmtPct(r.decay) })}
          ${this._renderSlider({ path: 'hybrid.resonator.brightness', label: 'BRIGHT', value: r.brightness, min: 0, max: 1, step: 0.01, display: fmtPct(r.brightness) })}
          ${this._renderSlider({ path: 'hybrid.resonator.mix', label: 'MIX', value: r.mix, min: 0, max: 1, step: 0.01, display: fmtPct(r.mix), accent: true })}
        </div>
      </section>
    `;
  }

  _renderEnvCard(prefix, title, env, accent) {
    const data = buildAdsrSvgData(env);
    const stroke = accent ? '#F2EC8B' : '#E6ECFF';
    const fill = accent ? 'rgba(242,236,139,0.11)' : 'rgba(230,236,255,0.09)';
    return `
      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">${title}</span>
          <span class="sl-mod-sub">${accent ? 'MOD' : 'AMP'}</span>
        </div>
        <div class="sl-svg-box is-tall">
          <svg viewBox="0 0 180 50" preserveAspectRatio="none" aria-hidden="true">
            <line x1="6" y1="25" x2="174" y2="25" stroke="rgba(230,236,255,0.1)" stroke-dasharray="2 3" stroke-width="0.7" />
            <line x1="6" y1="44" x2="174" y2="44" stroke="rgba(230,236,255,0.22)" stroke-width="0.7" />
            <path data-svg="${prefix}-area" d="${data.areaPath}" fill="${fill}" />
            <path data-svg="${prefix}-line" d="${data.linePath}" fill="none" stroke="${stroke}" stroke-width="1.5" />
            ${data.nodes
              .map(
                ([nx, ny], i) => `<circle data-svg="${prefix}-n${i}" cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="2.4" fill="${stroke}" />`
              )
              .join('')}
          </svg>
        </div>
        <div class="sl-params-grid">
          ${this._renderSlider({ path: `hybrid.${prefix}.attack`, label: 'A', value: env.attack, min: 0.001, max: 2.0, step: 0.001, display: fmtSec(env.attack), log: true, accent })}
          ${this._renderSlider({ path: `hybrid.${prefix}.decay`, label: 'D', value: env.decay, min: 0.01, max: 2.5, step: 0.005, display: fmtSec(env.decay), log: true, accent })}
          ${this._renderSlider({ path: `hybrid.${prefix}.sustain`, label: 'S', value: env.sustain, min: 0, max: 1, step: 0.01, display: fmtPct(env.sustain), accent })}
          ${this._renderSlider({ path: `hybrid.${prefix}.release`, label: 'R', value: env.release, min: 0.01, max: 3.5, step: 0.005, display: fmtSec(env.release), log: true, accent })}
        </div>
      </section>
    `;
  }

  _renderHybridFilterEnvs(h) {
    const f = h.filter;
    const fData = buildFilterSvgData(f);
    const typeAOpts = FILTER_TYPES.map(
      (t) => `<option value="${t}"${f.typeA === t ? ' selected' : ''}>${FILTER_TYPE_LABELS[t] || t.toUpperCase()}</option>`
    ).join('');
    const typeBOpts = FILTER_TYPES.map(
      (t) => `<option value="${t}"${f.typeB === t ? ' selected' : ''}>${FILTER_TYPE_LABELS[t] || t.toUpperCase()}</option>`
    ).join('');

    return `
      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">DUAL FILTER A + B</span>
          <div class="sl-seg" role="group" aria-label="Filter routing">
            ${FILTER_ROUTINGS.map(
              (rt) => `<button type="button" class="sl-seg-btn${f.routing === rt ? ' is-active' : ''}" data-action="set-routing" data-val="${rt}">${rt.toUpperCase()}</button>`
            ).join('')}
          </div>
        </div>
        <div class="sl-svg-box is-filter">
          <svg viewBox="0 0 220 44" preserveAspectRatio="none" aria-hidden="true">
            <line x1="4" y1="22" x2="216" y2="22" stroke="rgba(230,236,255,0.1)" stroke-dasharray="2 3" stroke-width="0.7" />
            <line data-svg="filter-cutA" x1="${fData.cutAX}" y1="2" x2="${fData.cutAX}" y2="42" stroke="rgba(242,236,139,0.52)" stroke-dasharray="2 2" stroke-width="0.8" />
            <line data-svg="filter-cutB" x1="${fData.cutBX}" y1="2" x2="${fData.cutBX}" y2="42" stroke="rgba(230,236,255,0.34)" stroke-dasharray="2 2" stroke-width="0.8" />
            <path data-svg="filter-area" d="${fData.areaPath}" fill="rgba(230,236,255,0.08)" />
            <path data-svg="filter-line" d="${fData.linePath}" fill="none" stroke="#E6ECFF" stroke-width="1.35" />
          </svg>
        </div>
        <div class="sl-params-grid-3" style="align-items:end;">
          <label class="sl-param">
            <span class="sl-param-label">TYPE A</span>
            <select class="sl-select sl-select-compact" data-select-param="hybrid.filter.typeA">${typeAOpts}</select>
          </label>
          ${this._renderSlider({ path: 'hybrid.filter.cutoffA', label: 'CUTOFF A', value: f.cutoffA, min: 40, max: 16000, step: 1, display: fmtHz(f.cutoffA), log: true, accent: true })}
          ${this._renderSlider({ path: 'hybrid.filter.resA', label: 'RES A', value: f.resA, min: 0.5, max: 18, step: 0.1, display: `${Number(f.resA).toFixed(1)} Q` })}
          <label class="sl-param">
            <span class="sl-param-label">TYPE B</span>
            <select class="sl-select sl-select-compact" data-select-param="hybrid.filter.typeB">${typeBOpts}</select>
          </label>
          ${this._renderSlider({ path: 'hybrid.filter.cutoffB', label: 'CUTOFF B', value: f.cutoffB, min: 40, max: 16000, step: 1, display: fmtHz(f.cutoffB), log: true })}
          ${this._renderSlider({ path: 'hybrid.filter.resB', label: 'RES B', value: f.resB, min: 0.5, max: 18, step: 0.1, display: `${Number(f.resB).toFixed(1)} Q` })}
          ${this._renderSlider({ path: 'hybrid.filter.drive', label: 'DRIVE', value: f.drive, min: 0, max: 1, step: 0.01, display: fmtPct(f.drive) })}
          ${this._renderSlider({ path: 'hybrid.filter.keytrack', label: 'KEYTRACK', value: f.keytrack, min: 0, max: 1, step: 0.01, display: fmtPct(f.keytrack) })}
          ${this._renderSlider({ path: 'hybrid.filter.envAmt', label: 'ENV2 AMT', value: f.envAmt, min: 0, max: 1, step: 0.01, display: fmtPct(f.envAmt), accent: true })}
        </div>
      </section>

      <div class="sl-grid-2">
        ${this._renderEnvCard('env1', 'AMP ENV 1', h.env1, false)}
        ${this._renderEnvCard('env2', 'MOD ENV 2', h.env2, true)}
      </div>
    `;
  }

  _renderHybridModMatrix(h) {
    const lfoCards = h.lfos
      .slice(0, 3)
      .map((lfo, idx) => {
        const shapeOpts = LFO_SHAPES.map(
          (s) => `<option value="${s}"${lfo.shape === s ? ' selected' : ''}>${LFO_SHAPE_LABELS[s] || s.toUpperCase()}</option>`
        ).join('');
        return `
          <div class="sl-lfo-card">
            <div class="sl-lfo-head">
              <span class="sl-lfo-name">LFO ${idx + 1}</span>
              <svg class="sl-lfo-svg" viewBox="0 0 44 18" aria-hidden="true">
                <line x1="0" y1="9" x2="44" y2="9" stroke="rgba(230,236,255,0.16)" stroke-dasharray="2 2" stroke-width="0.6" />
                <path data-svg="lfo-${idx}-path" d="${buildLfoSvgPath(lfo.shape)}" fill="none" stroke="#F2EC8B" stroke-width="1.25" />
              </svg>
            </div>
            <select class="sl-select sl-select-compact" data-select-param="hybrid.lfos.${idx}.shape" aria-label="LFO ${idx + 1} shape">${shapeOpts}</select>
            ${this._renderSlider({ path: `hybrid.lfos.${idx}.rate`, label: 'RATE', value: lfo.rate, min: 0.05, max: 16, step: 0.01, display: fmtRate(lfo.rate), log: true })}
            ${this._renderSlider({ path: `hybrid.lfos.${idx}.depth`, label: 'DEPTH', value: lfo.depth, min: 0, max: 1, step: 0.01, display: fmtPct(lfo.depth), accent: true })}
          </div>
        `;
      })
      .join('');

    const rows = h.modMatrix
      .slice(0, 6)
      .map((slot, idx) => {
        const srcOpts = MOD_SOURCES.map(
          (s) => `<option value="${s}"${slot.src === s ? ' selected' : ''}>${MOD_SOURCE_LABELS[s] || s.toUpperCase()}</option>`
        ).join('');
        const dstOpts = MOD_TARGETS.map(
          (d) => `<option value="${d}"${slot.dst === d ? ' selected' : ''}>${MOD_TARGET_LABELS[d] || d.toUpperCase()}</option>`
        ).join('');
        const amtNorm = clamp((slot.amt + 1) / 2, 0, 1);
        return `
          <div class="sl-matrix-row">
            <span class="sl-matrix-idx">0${idx + 1}</span>
            <select class="sl-select sl-select-compact" data-select-param="hybrid.modMatrix.${idx}.src" aria-label="Mod slot ${idx + 1} source">${srcOpts}</select>
            <span class="sl-matrix-arrow">→</span>
            <select class="sl-select sl-select-compact" data-select-param="hybrid.modMatrix.${idx}.dst" aria-label="Mod slot ${idx + 1} destination">${dstOpts}</select>
            <input
              type="range"
              class="sl-range is-accent"
              style="--fill:${(amtNorm * 100).toFixed(1)}%"
              data-param="hybrid.modMatrix.${idx}.amt"
              data-log="0"
              min="-1"
              max="1"
              step="0.01"
              value="${Number(slot.amt ?? 0)}"
              aria-label="Mod slot ${idx + 1} amount"
            />
            <span class="sl-matrix-val" data-val-for="hybrid.modMatrix.${idx}.amt">${fmtPct(slot.amt ?? 0, true)}</span>
            <div class="sl-matrix-meter" aria-hidden="true">
              <div class="sl-matrix-meter-zero"></div>
              <div class="sl-matrix-meter-fill" data-matrix-fill="${idx}"></div>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">3× LFO MODULATORS</span>
          <span class="sl-mod-sub">AUDIO / CTRL</span>
        </div>
        <div class="sl-grid-3">${lfoCards}</div>
      </section>

      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">DNA MOD MATRIX (6 SLOTS)</span>
          <span class="sl-mod-sub">LIVE BIPOLAR</span>
        </div>
        <div class="sl-matrix-list">${rows}</div>
      </section>
    `;
  }

  _renderStandaloneGranular(track) {
    const g = track.engineParams.granular;
    const resOpts = RESONATOR_MODES.map(
      (m) => `<option value="${m}"${g.resMode === m ? ' selected' : ''}>${m.toUpperCase()}</option>`
    ).join('');

    return `
      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">GRANULAR ENGINE // STANDALONE .WAV &amp; MODAL BANK</span>
          <span class="sl-mod-sub">${esc(EXCITER_LABELS[g.exciter] || g.exciter)}</span>
        </div>
        ${this._renderDropzoneAndCanvas(track, g)}
        <div class="sl-inline-row" style="justify-content:space-between;">
          <span class="sl-tag">EXCITERS</span>
          ${this._renderExciterChips(g.exciter, 'granular')}
        </div>
        <div class="sl-params-grid-3">
          ${this._renderSlider({ path: 'granular.position', label: 'POS', value: g.position, min: 0, max: 1, step: 0.005, display: fmtPct(g.position), accent: true })}
          ${this._renderSlider({ path: 'granular.grainSizeMs', label: 'SIZE MS', value: g.grainSizeMs, min: 12, max: 400, step: 1, display: `${Math.round(g.grainSizeMs)} ms` })}
          ${this._renderSlider({ path: 'granular.density', label: 'DENSITY', value: g.density, min: 1, max: 16, step: 1, display: `${Math.round(g.density)} gr` })}
          ${this._renderSlider({ path: 'granular.spray', label: 'SPRAY', value: g.spray, min: 0, max: 1, step: 0.01, display: fmtPct(g.spray) })}
          ${this._renderSlider({ path: 'granular.pitch', label: 'PITCH', value: g.pitch, min: -24, max: 24, step: 1, display: `${g.pitch > 0 ? '+' : ''}${Math.round(g.pitch)} st` })}
          ${this._renderSlider({ path: 'granular.wetDry', label: 'WET / DRY', value: g.wetDry, min: 0, max: 1, step: 0.01, display: fmtPct(g.wetDry), accent: true })}
        </div>
      </section>

      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">6-BAND MODAL RESONATOR</span>
          <span class="sl-mod-sub">${esc(String(g.resMode).toUpperCase())}</span>
        </div>
        <div class="sl-params-grid-3" style="align-items:end;">
          <label class="sl-param">
            <span class="sl-param-label">RES MODE</span>
            <select class="sl-select sl-select-compact" data-select-param="granular.resMode">${resOpts}</select>
          </label>
          ${this._renderSlider({ path: 'granular.decay', label: 'DECAY', value: g.decay, min: 0, max: 1, step: 0.01, display: fmtPct(g.decay) })}
          ${this._renderSlider({ path: 'granular.brightness', label: 'BRIGHT', value: g.brightness, min: 0, max: 1, step: 0.01, display: fmtPct(g.brightness) })}
        </div>
      </section>
    `;
  }

  _buildTambouraSvg(t) {
    const j = clamp(t.jawari, 0, 1);
    const cy = 27;
    const bulge = 3 + j * 11;
    return `
      <svg viewBox="0 0 240 54" preserveAspectRatio="none" aria-hidden="true">
        <line x1="12" y1="${cy}" x2="228" y2="${cy}" stroke="rgba(230,236,255,0.22)" stroke-dasharray="3 3" stroke-width="0.7" />
        <path d="M12,${cy} Q120,${(cy - bulge * 1.4).toFixed(1)} 228,${cy}" fill="none" stroke="rgba(230,236,255,0.35)" stroke-width="1" />
        <path d="M12,${cy} Q120,${(cy + bulge * 1.4).toFixed(1)} 228,${cy}" fill="none" stroke="rgba(230,236,255,0.35)" stroke-width="1" />
        <path d="M12,${cy} C72,${(cy - bulge).toFixed(1)} 168,${(cy + bulge).toFixed(1)} 228,${cy}" fill="none" stroke="#F2EC8B" stroke-width="1.35" />
        <path d="M198,${cy + 8} Q214,${cy + 2} 228,${cy + 8}" fill="none" stroke="#E6ECFF" stroke-width="1.3" />
        <text x="14" y="13" fill="rgba(230,236,255,0.55)" font-size="8" font-family="monospace">JAWARI BRIDGE // HARMONIC DRONE</text>
      </svg>
    `;
  }

  _renderTambouraPanel(track) {
    const t = track.engineParams.tamboura;
    return `
      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">TAMBOURA // KARPLUS-STRONG JAWARI DRONE</span>
          <span class="sl-mod-sub">PHYSICAL MODEL</span>
        </div>
        <div class="sl-string-diagram" data-svg="string-diagram">${this._buildTambouraSvg(t)}</div>
        <div class="sl-params-grid">
          ${this._renderSlider({ path: 'tamboura.jawari', label: 'JAWARI BUZZ', value: t.jawari, min: 0, max: 1, step: 0.01, display: fmtPct(t.jawari), accent: true })}
          ${this._renderSlider({ path: 'tamboura.sympathetic', label: 'SYMPATHETIC', value: t.sympathetic, min: 0, max: 1, step: 0.01, display: fmtPct(t.sympathetic), accent: true })}
          ${this._renderSlider({ path: 'tamboura.damping', label: 'DAMPING', value: t.damping, min: 0, max: 1, step: 0.01, display: fmtPct(t.damping) })}
          ${this._renderSlider({ path: 'tamboura.detune', label: 'DRONE DETUNE', value: t.detune, min: 0, max: 1, step: 0.01, display: fmtPct(t.detune) })}
          ${this._renderSlider({ path: 'tamboura.attack', label: 'ATTACK', value: t.attack, min: 0.005, max: 1.2, step: 0.005, display: fmtSec(t.attack), log: true })}
          ${this._renderSlider({ path: 'tamboura.decay', label: 'DECAY', value: t.decay, min: 0.2, max: 6.0, step: 0.05, display: fmtSec(t.decay), log: true })}
        </div>
        ${this._renderSlider({ path: 'tamboura.brightness', label: 'BRIGHTNESS', value: t.brightness, min: 0, max: 1, step: 0.01, display: fmtPct(t.brightness) })}
      </section>
    `;
  }

  _buildGuitarSvg(g) {
    const px = 16 + clamp(g.pluckPos, 0.02, 0.98) * 208;
    const hgt = 7 + clamp(g.hardness, 0, 1) * 14;
    return `
      <svg viewBox="0 0 240 54" preserveAspectRatio="none" aria-hidden="true">
        <line x1="12" y1="27" x2="228" y2="27" stroke="rgba(230,236,255,0.22)" stroke-dasharray="3 3" stroke-width="0.7" />
        <polyline points="12,27 ${px.toFixed(1)},${(27 - hgt).toFixed(1)} 228,27" fill="none" stroke="#F2EC8B" stroke-width="1.35" />
        <line x1="${px.toFixed(1)}" y1="10" x2="${px.toFixed(1)}" y2="44" stroke="rgba(242,236,139,0.5)" stroke-dasharray="2 2" stroke-width="0.8" />
        <circle cx="${px.toFixed(1)}" cy="${(27 - hgt).toFixed(1)}" r="2.6" fill="#F2EC8B" />
        <text x="14" y="13" fill="rgba(230,236,255,0.55)" font-size="8" font-family="monospace">PLUCK NODE ${Math.round(g.pluckPos * 100)}%</text>
      </svg>
    `;
  }

  _renderGuitarPanel(track) {
    const g = track.engineParams.guitar;
    return `
      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">GUITAR // PLUCKED WAVEGUIDE</span>
          <span class="sl-mod-sub">PHYSICAL MODEL</span>
        </div>
        <div class="sl-string-diagram" data-svg="string-diagram">${this._buildGuitarSvg(g)}</div>
        <div class="sl-params-grid">
          ${this._renderSlider({ path: 'guitar.pluckPos', label: 'PLUCK POS', value: g.pluckPos, min: 0.05, max: 0.95, step: 0.01, display: fmtPct(g.pluckPos), accent: true })}
          ${this._renderSlider({ path: 'guitar.hardness', label: 'PICK HARDNESS', value: g.hardness, min: 0, max: 1, step: 0.01, display: fmtPct(g.hardness), accent: true })}
          ${this._renderSlider({ path: 'guitar.damping', label: 'DAMPING', value: g.damping, min: 0, max: 1, step: 0.01, display: fmtPct(g.damping) })}
          ${this._renderSlider({ path: 'guitar.decay', label: 'DECAY', value: g.decay, min: 0.1, max: 2.5, step: 0.01, display: fmtSec(g.decay) })}
        </div>
        ${this._renderSlider({ path: 'guitar.bodyRes', label: 'BODY RESONANCE', value: g.bodyRes, min: 0, max: 1, step: 0.01, display: fmtPct(g.bodyRes) })}
      </section>
    `;
  }

  _renderMidiPanel(track) {
    const ch = clamp(Math.round(track.midiChannel ?? track.id + 1), 1, 16);
    const chOpts = Array.from({ length: 16 }, (_, i) => {
      const c = i + 1;
      return `<option value="${c}"${ch === c ? ' selected' : ''}>CH ${String(c).padStart(2, '0')}</option>`;
    }).join('');

    const hasBridge = Boolean(this.midiBridge && typeof this.midiBridge.sendNote === 'function');
    const outId = this.state?.mixer?.midiOutputId || '';

    return `
      <section class="sl-module">
        <div class="sl-mod-head">
          <span class="sl-mod-title">MIDI OUTPUT // EXTERNAL HARDWARE ROUTING</span>
          <span class="sl-mod-sub">CH ${String(ch).padStart(2, '0')}</span>
        </div>
        <div class="sl-notice">
          Track <strong>${String(track.id + 1).padStart(2, '0')} (${esc(track.gene)})</strong> bypasses internal DSP synthesis and transmits real-time codon events as WebMIDI Note On/Off messages. Select target device in <strong>MIXER [5]</strong>${outId ? ' (output configured)' : ''}.
          ${!hasBridge ? '<br/>Note: Live MIDI bridge handle is unavailable in this view — use Mixer or main transport for external MIDI output.' : ''}
        </div>
        <div class="sl-params-grid" style="align-items:end;">
          <label class="sl-param">
            <span class="sl-param-label">MIDI CHANNEL</span>
            <select class="sl-select" data-action="midi-channel">${chOpts}</select>
          </label>
          <div class="sl-param">
            <span class="sl-param-label">TRANSMIT</span>
            <button type="button" class="sl-toggle${track.midiEnabled ? ' is-on' : ''}" style="height:24px;width:100%;justify-content:center;" data-action="toggle-midi">
              <span class="sl-toggle-dot"></span>
              <span>${track.midiEnabled ? 'MIDI ACTIVE' : 'MIDI MUTED'}</span>
            </button>
          </div>
        </div>
        <div class="sl-inline-row" style="justify-content:space-between;padding-top:4px;">
          <div class="sl-inline-row">
            <button type="button" class="sl-btn sl-btn-accent" data-action="midi-test">♪ TEST NOTE</button>
            <button type="button" class="sl-btn sl-btn-danger" data-action="midi-panic">■ PANIC</button>
          </div>
          <span class="sl-tag">LAST: <strong style="color:var(--sl-ice);">${esc(this._lastSentMidiText)}</strong></span>
        </div>
      </section>
    `;
  }

  _bindEvents(track) {
    // Track selector pills
    this.rootEl.querySelectorAll('[data-action="select-track"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number(btn.dataset.trackId);
        if (!Number.isFinite(tid)) return;
        this.state.selectedTrackId = tid;
        this._selectingTrack = true;
        try {
          this.onSelectTrack(tid);
        } finally {
          this._selectingTrack = false;
        }
        this.render();
      });
    });

    // Engine dropdown
    const engSel = this.rootEl.querySelector('[data-action="engine-select"]');
    if (engSel) {
      engSel.addEventListener('change', () => {
        track.engine = engSel.value;
        if (track.engine === 'midi') track.midiEnabled = true;
        this._ensureEngineParams(track);
        this._emitState(track.id);
        this.render();
      });
    }

    // Preset dropdown (loads fresh deep clone into hybrid engine)
    const presetSel = this.rootEl.querySelector('[data-action="preset-select"]');
    if (presetSel) {
      presetSel.addEventListener('change', () => {
        const id = presetSel.value;
        if (!id || typeof SYNTH_PRESETS[id] !== 'function') return;
        track.engine = 'hybrid';
        this._ensureEngineParams(track);
        track.engineParams.hybrid = SYNTH_PRESETS[id]();
        this._emitState(track.id);
        this._toast(`Loaded preset: ${SYNTH_PRESET_LABELS[id] || id}`, 'info');
        this.render();
      });
    }

    // Audition button
    const audBtn = this.rootEl.querySelector('[data-action="audition"]');
    if (audBtn) {
      audBtn.addEventListener('click', () => this._audition(track));
    }

    // Sub-tabs
    this.rootEl.querySelectorAll('[data-action="subtab"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.subtab;
        if (!next || next === this._subTab) return;
        this._subTab = next;
        this.render();
      });
    });

    // Range sliders (live update w/ zero rerender)
    this.rootEl.querySelectorAll('input[type="range"][data-param]').forEach((input) => {
      input.addEventListener('input', () => {
        const path = input.dataset.param;
        const isLog = input.dataset.log === '1';
        const raw = Number(input.value);
        const min = Number(input.dataset.origMin ?? input.min);
        const max = Number(input.dataset.origMax ?? input.max);
        const val = isLog ? normToLog(raw, min, max) : raw;
        const fill = isLog ? raw : clamp((raw - min) / Math.max(1e-9, max - min), 0, 1);
        input.style.setProperty('--fill', `${(fill * 100).toFixed(1)}%`);
        this._setParamPath(track, path, val);
        const readout = this.rootEl.querySelector(`[data-val-for="${path}"]`);
        if (readout) readout.textContent = this._formatParam(path, val);
        this._updateLiveSvgs(track, path);
      });
      input.addEventListener('change', () => {
        this._emitState(track.id);
      });
    });

    // Select params
    this.rootEl.querySelectorAll('select[data-select-param]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const path = sel.dataset.selectParam;
        this._setParamPath(track, path, sel.value);
        this._emitState(track.id);
        this._updateLiveSvgs(track, path);
        // Update small header badges or LFO preview
        if (path.startsWith('hybrid.lfos.')) {
          const idx = path.split('.')[2];
          const p = this.rootEl.querySelector(`[data-svg="lfo-${idx}-path"]`);
          if (p) p.setAttribute('d', buildLfoSvgPath(sel.value));
        } else if (path === 'hybrid.oscA.table' || path === 'hybrid.oscB.wave' || path === 'hybrid.resonator.mode' || path === 'granular.resMode') {
          const modSub = sel.closest('.sl-module')?.querySelector('.sl-mod-sub');
          if (modSub) modSub.textContent = String(sel.value).toUpperCase();
        }
      });
    });

    // Unison buttons
    this.rootEl.querySelectorAll('[data-action="set-unison"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = clamp(Number(btn.dataset.val), 1, 3);
        track.engineParams.hybrid.oscA.unison = u;
        this.rootEl.querySelectorAll('[data-action="set-unison"]').forEach((b) => {
          b.classList.toggle('is-active', Number(b.dataset.val) === u);
        });
        this._emitState(track.id);
      });
    });

    // Filter routing
    this.rootEl.querySelectorAll('[data-action="set-routing"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rt = btn.dataset.val === 'parallel' ? 'parallel' : 'series';
        track.engineParams.hybrid.filter.routing = rt;
        this.rootEl.querySelectorAll('[data-action="set-routing"]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.val === rt);
        });
        this._updateLiveSvgs(track, 'hybrid.filter.routing');
        this._emitState(track.id);
      });
    });

    // Granular enable toggle
    const granToggle = this.rootEl.querySelector('[data-action="toggle-granular"]');
    if (granToggle) {
      granToggle.addEventListener('click', () => {
        const g = track.engineParams.hybrid.granular;
        g.enabled = !g.enabled;
        this._emitState(track.id);
        this.render();
      });
    }

    // Exciter chips
    this.rootEl.querySelectorAll('[data-action="set-exciter"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = btn.dataset.val;
        const scope = btn.dataset.scope;
        if (scope === 'granular') {
          track.engineParams.granular.exciter = ex;
        } else {
          track.engineParams.hybrid.granular.exciter = ex;
        }
        this._emitState(track.id);
        this.render();
      });
    });

    // WAV Dropzone & picker
    const dropzone = this.rootEl.querySelector('[data-action="wav-dropzone"]');
    const fileInput = this.rootEl.querySelector('[data-role="wav-input"]');
    const browseBtn = this.rootEl.querySelector('[data-action="wav-browse"]');
    const clearBtn = this.rootEl.querySelector('[data-action="wav-clear"]');

    if (browseBtn && fileInput) {
      browseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput.click();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audioEngine?.clearCustomSample?.(track.id);
        track.customSample = null;
        this._emitState(track.id);
        this._toast('Cleared custom sample — reverted to exciter', 'info');
        this.render();
      });
    }
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => {
        const file = fileInput.files?.[0];
        if (file) this._loadSampleFile(track, file);
        fileInput.value = '';
      });
      const stop = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
      dropzone.addEventListener('dragenter', (e) => {
        stop(e);
        dropzone.classList.add('is-dragover');
      });
      dropzone.addEventListener('dragover', (e) => {
        stop(e);
        dropzone.classList.add('is-dragover');
      });
      dropzone.addEventListener('dragleave', (e) => {
        stop(e);
        dropzone.classList.remove('is-dragover');
      });
      dropzone.addEventListener('drop', (e) => {
        stop(e);
        dropzone.classList.remove('is-dragover');
        const file = e.dataTransfer?.files?.[0];
        if (file) this._loadSampleFile(track, file);
      });
    }

    // MIDI panel controls
    const chSel = this.rootEl.querySelector('[data-action="midi-channel"]');
    if (chSel) {
      chSel.addEventListener('change', () => {
        track.midiChannel = clamp(Number(chSel.value), 1, 16);
        this._emitState(track.id);
        this.render();
      });
    }
    const midiToggle = this.rootEl.querySelector('[data-action="toggle-midi"]');
    if (midiToggle) {
      midiToggle.addEventListener('click', () => {
        track.midiEnabled = !track.midiEnabled;
        this._emitState(track.id);
        this.render();
      });
    }
    const testBtn = this.rootEl.querySelector('[data-action="midi-test"]');
    if (testBtn) {
      testBtn.addEventListener('click', () => this._sendMidiTest(track));
    }
    const panicBtn = this.rootEl.querySelector('[data-action="midi-panic"]');
    if (panicBtn) {
      panicBtn.addEventListener('click', () => {
        if (this.midiBridge?.panic) {
          this.midiBridge.panic();
          this._toast('MIDI Panic: All Notes Off sent', 'info');
        } else {
          this._toast('MIDI Panic unavailable (no bridge)', 'warn');
        }
      });
    }
  }

  async _loadSampleFile(track, file) {
    if (!file) return;
    if (!this.audioEngine || typeof this.audioEngine.loadCustomSample !== 'function') {
      this._toast('Audio engine unavailable for sample decoding', 'error');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const meta = await this.audioEngine.loadCustomSample(track.id, buf, file.name);
      track.customSample = meta;
      if (track.engine === 'hybrid' && track.engineParams?.hybrid?.granular) {
        track.engineParams.hybrid.granular.enabled = true;
        if ((track.engineParams.hybrid.granular.mix || 0) < 0.25) {
          track.engineParams.hybrid.granular.mix = 0.65;
        }
      }
      this._emitState(track.id);
      this._toast(`Loaded WAV: ${meta?.name || file.name}`, 'info');
      this.render();
    } catch (err) {
      this._toast(`Sample load failed: ${err?.message || 'Unsupported audio'}`, 'error');
    }
  }

  async _audition(track) {
    if (!track) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const baseMidi = clamp(
      (this.state?.transport?.rootMidi ?? 50) + (Number(track.octave) || 0) * 12,
      24,
      96
    );
    const freqHz = this._lastTriggerInfo?.freqHz || midiToFreq(baseMidi);
    const noteName = this._lastTriggerInfo?.noteName || midiToNoteName(baseMidi);

    this._trackFlashAt[track.id] = now;
    const dot = this._trackDotEls[track.id];
    if (dot) dot.classList.add('is-flash');
    this._env2TriggerAt = now;
    this._env2Vel = 0.85;
    this._lastNoteTime = now;
    this._lastTriggerInfo = {
      codon: this._lastTriggerInfo?.codon || 'ATG',
      dec: this._lastTriggerInfo?.dec ?? 14,
      noteName,
      freqHz,
      velocity: 102,
      durationSec: 0.55,
      timeMs: now,
    };

    if (track.engine === 'midi') {
      this._sendMidiTest(track);
      return;
    }

    try {
      if (typeof this.audioEngine?.ensureRunning === 'function') {
        await this.audioEngine.ensureRunning();
      }
      if (typeof this.audioEngine?.auditionCodon === 'function') {
        this.audioEngine.auditionCodon(track, freqHz, 102, 0.55);
      } else {
        this._toast('Audio engine not attached', 'warn');
      }
    } catch (err) {
      this._toast(`Audition error: ${err?.message || err}`, 'error');
    }

    // Visual grain feedback on audition
    const gCfg = track.engine === 'granular' ? track.engineParams?.granular : track.engineParams?.hybrid?.granular;
    if (gCfg) {
      for (let i = 0; i < 4; i++) {
        this._grainMarkers.push({
          pos: clamp((gCfg.position ?? 0.25) + (Math.random() - 0.5) * (gCfg.spray ?? 0.2), 0.01, 0.99),
          bornAt: now + i * 35,
          lifeMs: 520,
        });
      }
    }
  }

  _sendMidiTest(track) {
    const ch = clamp(Math.round(track.midiChannel ?? track.id + 1), 1, 16);
    const midi = clamp((this.state?.transport?.rootMidi ?? 50) + (Number(track.octave) || 0) * 12, 24, 96);
    const name = midiToNoteName(midi);
    if (this.midiBridge?.sendNote) {
      const ok = this.midiBridge.sendNote(ch, midi, 106, 0.45, 0);
      this._lastSentMidiText = `${name} CH${ch}`;
      this._toast(ok ? `MIDI Note ${name} -> CH ${ch}` : 'No MIDI output selected (open Mixer)', ok ? 'info' : 'warn');
    } else {
      this._lastSentMidiText = `${name} (NO BRIDGE)`;
      this._toast('MIDI Bridge unavailable in this panel', 'warn');
    }
    const tagEl = this.rootEl?.querySelector('.sl-module .sl-tag strong');
    if (tagEl) tagEl.textContent = this._lastSentMidiText;
  }

  _setParamPath(track, path, value) {
    const parts = String(path || '').split('.');
    if (parts.length < 2) return;
    let obj = track.engineParams;
    for (let i = 0; i < parts.length - 1; i++) {
      const key = parts[i];
      if (!obj || typeof obj !== 'object') return;
      obj = obj[key];
    }
    if (!obj || typeof obj !== 'object') return;
    const leaf = parts[parts.length - 1];
    obj[leaf] = value;
  }

  _formatParam(path, val) {
    if (path.endsWith('.cutoffA') || path.endsWith('.cutoffB')) return fmtHz(val);
    if (path.endsWith('.resA') || path.endsWith('.resB')) return `${Number(val).toFixed(1)} Q`;
    if (path.endsWith('.attack') || path.endsWith('.decay') || path.endsWith('.release')) {
      if (path.includes('resonator') || path.includes('granular')) return fmtPct(val);
      return fmtSec(val);
    }
    if (path.endsWith('.rate')) return fmtRate(val);
    if (path.endsWith('.grainSizeMs')) return `${Math.round(val)} ms`;
    if (path.endsWith('.density')) return `${Math.round(val)} gr`;
    if (path.endsWith('.pitch') || path.endsWith('.semi')) return `${val > 0 ? '+' : ''}${Math.round(val)} st`;
    if (path.endsWith('.oct')) return `${val > 0 ? '+' : ''}${Math.round(val)}`;
    if (path.endsWith('.detune') && path.includes('oscA')) return `${Number(val).toFixed(1)} ct`;
    if (path.endsWith('.ratio')) return `${Number(val).toFixed(2)}×`;
    if (path.endsWith('.fmIndex')) return Number(val).toFixed(2);
    if (path.endsWith('.amt')) return fmtPct(val, true);
    return fmtPct(val);
  }

  _updateLiveSvgs(track, path) {
    const h = track.engineParams?.hybrid;
    if (h && path.startsWith('hybrid.oscA') && this._oscAPathEl) {
      this._oscAPathEl.setAttribute('d', buildOscASvgPath(h.oscA.table, h.oscA.morph));
    } else if (h && path.startsWith('hybrid.oscB') && this._oscBPathEl) {
      this._oscBPathEl.setAttribute('d', buildOscBSvgPath(h.oscB.wave, h.oscB.wavefold));
    } else if (h && path.startsWith('hybrid.filter') && this._filterEls?.line) {
      const data = buildFilterSvgData(h.filter);
      this._filterEls.line.setAttribute('d', data.linePath);
      this._filterEls.area?.setAttribute('d', data.areaPath);
      this._filterEls.cutA?.setAttribute('x1', data.cutAX);
      this._filterEls.cutA?.setAttribute('x2', data.cutAX);
      this._filterEls.cutB?.setAttribute('x1', data.cutBX);
      this._filterEls.cutB?.setAttribute('x2', data.cutBX);
    } else if (h && path.startsWith('hybrid.env1') && this._env1Els) {
      this._applyEnvSvg(this._env1Els, h.env1);
    } else if (h && path.startsWith('hybrid.env2') && this._env2Els) {
      this._applyEnvSvg(this._env2Els, h.env2);
    } else if (path.startsWith('tamboura.') && this._stringSvgEl) {
      this._stringSvgEl.innerHTML = this._buildTambouraSvg(track.engineParams.tamboura);
    } else if (path.startsWith('guitar.') && this._stringSvgEl) {
      this._stringSvgEl.innerHTML = this._buildGuitarSvg(track.engineParams.guitar);
    }
  }

  _applyEnvSvg(els, env) {
    const data = buildAdsrSvgData(env);
    els.line.setAttribute('d', data.linePath);
    els.area?.setAttribute('d', data.areaPath);
    [els.n0, els.n1, els.n2].forEach((node, i) => {
      if (!node || !data.nodes[i]) return;
      node.setAttribute('cx', data.nodes[i][0].toFixed(1));
      node.setAttribute('cy', data.nodes[i][1].toFixed(1));
    });
  }

  _sizeCanvases() {
    if (typeof window === 'undefined') return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this._scopeCanvas) {
      const rect = this._scopeCanvas.parentElement?.getBoundingClientRect?.();
      const w = Math.max(120, Math.round(rect?.width || this.rootEl?.clientWidth || 560));
      const h = Math.max(64, Math.round(rect?.height || 94));
      if (this._scopeCanvas.width !== Math.round(w * dpr) || this._scopeCanvas.height !== Math.round(h * dpr)) {
        this._scopeCanvas.width = Math.round(w * dpr);
        this._scopeCanvas.height = Math.round(h * dpr);
      }
      if (this._scopeCtx) {
        this._scopeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      this._scopeW = w;
      this._scopeH = h;
    }
    if (this._grainCanvas) {
      const rect = this._grainCanvas.parentElement?.getBoundingClientRect?.();
      const w = Math.max(120, Math.round(rect?.width || this.rootEl?.clientWidth || 540));
      const h = Math.max(48, Math.round(rect?.height || 66));
      if (this._grainCanvas.width !== Math.round(w * dpr) || this._grainCanvas.height !== Math.round(h * dpr)) {
        this._grainCanvas.width = Math.round(w * dpr);
        this._grainCanvas.height = Math.round(h * dpr);
      }
      if (this._grainCtx) {
        this._grainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      this._grainW = w;
      this._grainH = h;
    }
  }

  _setupResizeObserver() {
    if (typeof ResizeObserver === 'undefined' || !this.rootEl) return;
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this._resizeObserver = new ResizeObserver(() => {
      if (this._destroyed) return;
      const wasWide = this.rootEl.classList.contains('sl-wide');
      this._updateSizeClasses();
      const isWide = this.rootEl.classList.contains('sl-wide');
      const inner = this.rootEl.firstElementChild;
      if (inner) {
        inner.classList.toggle('sl-wide', isWide);
        inner.classList.toggle('sl-narrow', !isWide && (this.rootEl.clientWidth || 0) > 0 && (this.rootEl.clientWidth || 0) < 520);
      }
      this._sizeCanvases();
      if (wasWide !== isWide) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        this._drawScopeFrame(now);
        this._drawGrainFrame(now);
      }
    });
    this._resizeObserver.observe(this.rootEl);
  }

  _startLoop() {
    if (this._destroyed || this._rafId !== null || typeof requestAnimationFrame === 'undefined') return;
    const tick = (now) => {
      if (this._destroyed) {
        this._rafId = null;
        return;
      }
      if (!this._visible && !this._isOrbiting()) {
        this._rafId = null;
        return;
      }
      this._updateFlashDots(now);
      this._drawScopeFrame(now);
      this._drawGrainFrame(now);
      this._updateModMeters(now);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _updateFlashDots(now) {
    for (let i = 0; i < 8; i++) {
      const dot = this._trackDotEls[i];
      if (!dot) continue;
      if (this._trackFlashAt[i] > 0 && now - this._trackFlashAt[i] > 180) {
        dot.classList.remove('is-flash');
        this._trackFlashAt[i] = 0;
      }
    }
  }

  _readAudioBuffers(trackId) {
    let wave = this._waveBuf;
    let spec = this._specBuf;
    if (this.audioEngine) {
      if (typeof this.audioEngine.getTrackWaveformData === 'function') {
        const w = this.audioEngine.getTrackWaveformData(trackId, this._waveBuf);
        if (w) wave = w;
      } else if (typeof this.audioEngine.getWaveformData === 'function') {
        const w = this.audioEngine.getWaveformData(this._waveBuf);
        if (w) wave = w;
      }
      if (typeof this.audioEngine.getTrackSpectrumData === 'function') {
        const s = this.audioEngine.getTrackSpectrumData(trackId, this._specBuf);
        if (s) spec = s;
      } else if (typeof this.audioEngine.getSpectrumData === 'function') {
        const s = this.audioEngine.getSpectrumData(this._specBuf);
        if (s) spec = s;
      }
    }
    return { wave, spec };
  }

  _drawScopeFrame(now) {
    const ctx = this._scopeCtx;
    const w = this._scopeW || 0;
    const h = this._scopeH || 0;
    if (!ctx || w < 4 || h < 4) return;

    const track = this._getTrack();
    const selId = track?.id ?? 0;

    // Background recess
    ctx.fillStyle = '#04061B';
    ctx.fillRect(0, 0, w, h);

    // Faint blueprint graticule
    ctx.strokeStyle = 'rgba(230, 236, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      const gx = Math.round((w * i) / 8) + 0.5;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    }
    for (let j = 1; j < 4; j++) {
      const gy = Math.round((h * j) / 4) + 0.5;
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
    }
    ctx.stroke();

    // Dashed zero-crossing center line
    ctx.save();
    ctx.strokeStyle = 'rgba(230, 236, 255, 0.18)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    const midY = Math.round(h / 2) + 0.5;
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();
    ctx.restore();

    const { wave, spec } = this._readAudioBuffers(selId);

    // FFT spectrum bars in subtle translucent pale yellow
    const barCount = Math.max(32, Math.min(72, Math.floor(w / 9)));
    const barSlot = w / barCount;
    const barW = Math.max(2, barSlot - 2);
    const specLen = spec.length;
    ctx.fillStyle = 'rgba(242, 236, 139, 0.24)';
    ctx.strokeStyle = 'rgba(242, 236, 139, 0.42)';
    for (let i = 0; i < barCount; i++) {
      // Mild log tilt so musical fundamentals & mids populate the display cleanly
      const idx = Math.min(specLen - 1, Math.floor(Math.pow(i / barCount, 1.45) * (specLen * 0.85)));
      const mag = (spec[idx] || 0) / 255;
      if (mag <= 0.015) continue;
      const bh = Math.max(1.5, mag * (h - 22));
      const bx = i * barSlot + 1;
      const by = h - bh;
      ctx.fillRect(bx, by, barW, bh);
    }

    // Crisp #E6ECFF time-domain waveform
    const wLen = wave.length;
    let peakAmp = 0;
    ctx.save();
    ctx.beginPath();
    const step = wLen > 1 ? w / (wLen - 1) : w;
    for (let i = 0; i < wLen; i++) {
      const sample = clamp(wave[i] || 0, -1, 1);
      const a = Math.abs(sample);
      if (a > peakAmp) peakAmp = a;
      const x = i * step;
      const y = h / 2 - sample * (h * 0.39);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#E6ECFF';
    ctx.lineWidth = peakAmp > 0.03 ? 1.5 : 1.1;
    if (peakAmp > 0.04) {
      ctx.shadowColor = 'rgba(230, 236, 255, 0.45)';
      ctx.shadowBlur = 5;
    }
    ctx.stroke();
    ctx.restore();

    // Update cached peak dB smoothly
    if (now - this._lastPeakReadAt > 45) {
      this._lastPeakReadAt = now;
      const meters = this.audioEngine?.getMeterData?.();
      const meterDb = meters?.trackDb?.[selId];
      if (Number.isFinite(meterDb)) {
        this._peakDb = meterDb;
      } else {
        this._peakDb = peakAmp > 1e-4 ? 20 * Math.log10(peakAmp) : -60;
      }
    }

    // Corner Blueprint Telemetry Readouts
    ctx.direction = 'ltr';
    ctx.font = '700 9px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const geneStr = track?.gene || `GENE_${selId + 1}`;
    ctx.fillStyle = 'rgba(230, 236, 255, 0.85)';
    ctx.fillText(`SCOPE // TRK ${String(selId + 1).padStart(2, '0')} ${geneStr}`, 7, 5);

    ctx.textAlign = 'right';
    const presetLabel =
      track?.engine === 'hybrid'
        ? SYNTH_PRESET_LABELS[track.engineParams?.hybrid?.preset] || 'HYBRID CUSTOM'
        : `${ENGINE_LABELS[track?.engine] || track?.engine || 'SYNTH'} ENGINE`;
    ctx.fillStyle = '#F2EC8B';
    ctx.fillText(presetLabel.toUpperCase(), w - 7, 5);

    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    const trigAge = now - this._lastNoteTime;
    const isFresh = this._lastTriggerInfo && trigAge < 320;
    const bottomLeft = this._lastTriggerInfo
      ? `${this._lastTriggerInfo.codon} [${String(this._lastTriggerInfo.dec).padStart(2, '0')}] ${this._lastTriggerInfo.noteName} ${this._lastTriggerInfo.freqHz.toFixed(1)} Hz`
      : 'READY // AWAITING CODON';
    ctx.fillStyle = isFresh ? '#F2EC8B' : 'rgba(230, 236, 255, 0.65)';
    ctx.fillText(bottomLeft, 7, h - 5);

    ctx.textAlign = 'right';
    ctx.fillStyle = this._peakDb >= -0.5 ? '#E84855' : 'rgba(230, 236, 255, 0.56)';
    ctx.fillText(fmtDb(this._peakDb), w - 7, h - 5);

    // Subtle corner ticks
    ctx.strokeStyle = 'rgba(242, 236, 139, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 7); ctx.lineTo(0, 0); ctx.lineTo(7, 0);
    ctx.moveTo(w - 7, 0); ctx.lineTo(w, 0); ctx.lineTo(w, 7);
    ctx.moveTo(0, h - 7); ctx.lineTo(0, h); ctx.lineTo(7, h);
    ctx.moveTo(w - 7, h); ctx.lineTo(w, h); ctx.lineTo(w, h - 7);
    ctx.stroke();
  }

  _drawGrainFrame(now) {
    const ctx = this._grainCtx;
    const w = this._grainW || 0;
    const h = this._grainH || 0;
    if (!ctx || w < 4 || h < 4) return;

    const track = this._getTrack();
    if (!track) return;
    const g =
      track.engine === 'granular'
        ? track.engineParams?.granular
        : track.engineParams?.hybrid?.granular;
    if (!g) return;

    ctx.fillStyle = '#04061B';
    ctx.fillRect(0, 0, w, h);

    // Subtle center baseline
    ctx.strokeStyle = 'rgba(230, 236, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const midY = Math.round(h / 2) + 0.5;
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    // Fetch peaks from custom WAV or exciter
    const meta = this._getSampleMeta(track);
    let peaks = meta?.peaks;
    if (!peaks || peaks.length === 0) {
      peaks = this.audioEngine?.getExciterPeaks?.(g.exciter || 'acoustic_bow', 128);
    }
    if (!peaks || peaks.length === 0) {
      peaks = makeFallbackExciterPeaks(g.exciter || 'acoustic_bow', 128);
    }

    // Draw mirrored waveform peaks in Ice-White
    const n = peaks.length;
    const barStep = w / n;
    ctx.fillStyle = 'rgba(230, 236, 255, 0.44)';
    for (let i = 0; i < n; i++) {
      const p = clamp(peaks[i], 0.02, 1);
      const bh = Math.max(2, p * (h - 14));
      ctx.fillRect(i * barStep + 0.5, midY - bh / 2, Math.max(1, barStep - 1), bh);
    }

    // Grain Spray Zone overlay
    const pos = clamp(g.position ?? 0.28, 0, 1);
    const spray = clamp(g.spray ?? 0.2, 0, 1);
    const durMs = meta?.durationSec ? Math.max(180, meta.durationSec * 1000) : 1400;
    const winRatio = clamp((g.grainSizeMs ?? 95) / durMs, 0.03, 0.55);

    const sprayLeft = clamp(pos - spray * 0.5, 0, 1) * w;
    const sprayRight = clamp(pos + spray * 0.5, 0, 1) * w;
    ctx.fillStyle = 'rgba(242, 236, 139, 0.09)';
    ctx.fillRect(sprayLeft, 0, Math.max(2, sprayRight - sprayLeft), h);

    // Grain Window box
    const winW = Math.max(10, winRatio * w);
    const winX = clamp(pos * w - winW / 2, 0, w - winW);
    ctx.fillStyle = 'rgba(242, 236, 139, 0.14)';
    ctx.fillRect(winX, 2, winW, h - 4);
    ctx.strokeStyle = 'rgba(242, 236, 139, 0.72)';
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(winX) + 0.5, 2.5, Math.max(4, Math.round(winW)), h - 5);

    // Playhead center marker
    const px = Math.round(pos * w) + 0.5;
    ctx.strokeStyle = '#F2EC8B';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();

    // Animated flashing grain trigger markers
    for (let i = this._grainMarkers.length - 1; i >= 0; i--) {
      const m = this._grainMarkers[i];
      const age = now - m.bornAt;
      if (age < 0) continue;
      if (age > m.lifeMs) {
        this._grainMarkers.splice(i, 1);
        continue;
      }
      const alpha = 1 - age / m.lifeMs;
      const gx = m.pos * w;
      ctx.strokeStyle = `rgba(242, 236, 139, ${(alpha * 0.95).toFixed(2)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(gx, 2);
      ctx.lineTo(gx, h - 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(242, 236, 139, ${(alpha * 0.95).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(gx, midY, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small overlay caption
    ctx.direction = 'ltr';
    ctx.font = '700 8.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = meta ? '#F2EC8B' : 'rgba(230, 236, 255, 0.72)';
    const label = meta
      ? `CUSTOM WAV // ${meta.name}`
      : `EXCITER // ${(EXCITER_LABELS[g.exciter] || g.exciter || 'BOW').toUpperCase()}`;
    ctx.fillText(label, 6, 4);
  }

  _updateModMeters(now) {
    if (this._subTab !== 'mod') return;
    const track = this._getTrack();
    const h = track?.engineParams?.hybrid;
    if (!h || track.engine !== 'hybrid') return;

    const sec = now * 0.001;
    const lfoVals = h.lfos.slice(0, 3).map((l) => evalLfoShape(l.shape, sec * clamp(l.rate, 0.05, 16)) * clamp(l.depth, 0, 1));

    // Simple visual envelope tracker for env2
    const envAgeSec = Math.max(0, (now - this._env2TriggerAt) * 0.001);
    const e2 = h.env2;
    let envVal = 0;
    if (this._env2TriggerAt > 0) {
      const a = Math.max(0.004, e2.attack);
      const d = Math.max(0.01, e2.decay);
      const r = Math.max(0.02, e2.release);
      if (envAgeSec < a) envVal = envAgeSec / a;
      else if (envAgeSec < a + d) envVal = 1 - ((envAgeSec - a) / d) * (1 - clamp(e2.sustain, 0, 1));
      else if (envAgeSec < a + d + r) envVal = clamp(e2.sustain, 0, 1) * (1 - (envAgeSec - a - d) / r);
    }
    const velVal = this._env2TriggerAt > 0 ? this._env2Vel * Math.exp(-envAgeSec * 2.2) : 0;

    for (let i = 0; i < 6; i++) {
      const fill = this._matrixFillEls[i];
      const slot = h.modMatrix[i];
      if (!fill || !slot) continue;
      if (slot.src === 'none' || slot.dst === 'none' || Math.abs(slot.amt) < 0.005) {
        fill.style.width = '0%';
        continue;
      }
      let srcVal = 0;
      switch (slot.src) {
        case 'lfo1': srcVal = lfoVals[0] ?? 0; break;
        case 'lfo2': srcVal = lfoVals[1] ?? 0; break;
        case 'lfo3': srcVal = lfoVals[2] ?? 0; break;
        case 'env2': srcVal = envVal; break;
        case 'velocity': srcVal = velVal; break;
        case 'dna_c1': srcVal = this._dnaVals[0]; break;
        case 'dna_c2': srcVal = this._dnaVals[1]; break;
        case 'dna_c3': srcVal = this._dnaVals[2]; break;
        case 'dna_c4': srcVal = this._dnaVals[3]; break;
        default: srcVal = 0;
      }
      const out = clamp(srcVal * Number(slot.amt || 0), -1, 1);
      const pct = Math.abs(out) * 50;
      if (out >= 0) {
        fill.style.left = '50%';
        fill.style.width = `${pct.toFixed(1)}%`;
      } else {
        fill.style.left = `${(50 - pct).toFixed(1)}%`;
        fill.style.width = `${pct.toFixed(1)}%`;
      }
    }
  }

  onShow() {
    this._visible = true;
    if (this._needsRender || !this.rootEl?.firstElementChild) {
      this.render();
    } else {
      this._updateSizeClasses();
      this._sizeCanvases();
    }
    this._startLoop();
  }

  onHide() {
    this._visible = false;
    if (!this._isOrbiting()) {
      this._stopLoop();
    }
  }

  resize() {
    if (this._destroyed) return;
    this._updateSizeClasses();
    this._sizeCanvases();
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._drawScopeFrame(now);
    this._drawGrainFrame(now);
  }

  updateLang() {
    if (this._visible) this.render();
    else this._needsRender = true;
  }

  destroy() {
    this._destroyed = true;
    this._stopLoop();
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    for (const unsub of this._unsubs) {
      try {
        if (typeof unsub === 'function') unsub();
      } catch {}
    }
    this._unsubs = [];
    this._trackDotEls = [];
    this._matrixFillEls = [];
    this._grainMarkers = [];
    this._scopeCanvas = null;
    this._scopeCtx = null;
    this._grainCanvas = null;
    this._grainCtx = null;
  }
}
