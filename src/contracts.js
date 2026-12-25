// Shared contracts, constants, scales, synth presets, export profiles, EventBus, and initial state for SYNTHא v2

export const FACE_IDS = ['genome', 'sequenze', 'synthlab', 'dna3d', 'mixer', 'registratore'];

export const LANGUAGES = ['en'];

export const POLY_MODES = [
  'mono',
  'sustain',
  'matrix',
  'canon',
  'complement',
  'replica',
  'memory',
  'arpeggio',
  'constellation',
];

export const ENGINE_TYPES = ['hybrid', 'granular', 'tamboura', 'guitar', 'midi'];

export const INSERT_FX_TYPES = ['none', 'svf', 'saturator', 'chorus', 'bitcrush', 'comb'];

export const CAMERA_MODES = ['molecule', 'wave', 'voices', 'harmony', 'space'];

export const STOP_CODON_MODES = ['ignore', 'rest', 'reset', 'octave'];

export const STEP_DIVISIONS = ['1/1', '1/2', '1/4', '1/4T', '1/8', '1/8T', '1/16', '1/32'];

export const STEP_BEATS = {
  '1/1': 4,
  '1/2': 2,
  '1/4': 1,
  '1/4T': 2 / 3,
  '1/8': 0.5,
  '1/8T': 1 / 3,
  '1/16': 0.25,
  '1/32': 0.125,
};

export const WAVETABLE_NAMES = [
  'sine',
  'saw',
  'pulse',
  'glass',
  'formant',
  'bell',
  'fold_tri',
  'biospectral',
];

export const OSC_B_WAVES = ['sine', 'triangle', 'sawtooth', 'square', 'noise'];

export const LFO_SHAPES = ['sine', 'triangle', 'sawtooth', 'sh'];

export const FILTER_TYPES = ['lowpass', 'bandpass', 'highpass', 'notch'];

export const FILTER_ROUTINGS = ['series', 'parallel'];

export const MOD_SOURCES = [
  'none',
  'dna_c1',
  'dna_c2',
  'dna_c3',
  'dna_c4',
  'lfo1',
  'lfo2',
  'lfo3',
  'env2',
  'velocity',
];

export const MOD_TARGETS = [
  'none',
  'cutoffA',
  'resA',
  'fmIndex',
  'wavefold',
  'oscAMorph',
  'grainPos',
  'grainSize',
  'resBright',
  'resDecay',
  'pitch',
  'pan',
];

// Intervals in semitones; microtonal/JI scales also provide exact cents arrays (relative to octave/period)
export const SCALES = {
  chromatic: {
    id: 'chromatic',
    intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  },
  major: {
    id: 'major',
    intervals: [0, 2, 4, 5, 7, 9, 11],
  },
  minor: {
    id: 'minor',
    intervals: [0, 2, 3, 5, 7, 8, 10],
  },
  harmonicMinor: {
    id: 'harmonicMinor',
    intervals: [0, 2, 3, 5, 7, 8, 11],
  },
  dorian: {
    id: 'dorian',
    intervals: [0, 2, 3, 5, 7, 9, 10],
  },
  phrygian: {
    id: 'phrygian',
    intervals: [0, 1, 3, 5, 7, 8, 10],
  },
  lydian: {
    id: 'lydian',
    intervals: [0, 2, 4, 6, 7, 9, 11],
  },
  mixolydian: {
    id: 'mixolydian',
    intervals: [0, 2, 4, 5, 7, 9, 10],
  },
  pentMajor: {
    id: 'pentMajor',
    intervals: [0, 2, 4, 7, 9],
  },
  pentMinor: {
    id: 'pentMinor',
    intervals: [0, 3, 5, 7, 10],
  },
  hirajoshi: {
    id: 'hirajoshi',
    intervals: [0, 2, 3, 7, 8],
  },
  wholeTone: {
    id: 'wholeTone',
    intervals: [0, 2, 4, 6, 8, 10],
  },
  justMajor: {
    id: 'justMajor',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    cents: [0, 203.91, 386.31, 498.04, 701.96, 884.36, 1088.27],
    periodCents: 1200,
  },
  bohlenPierce: {
    id: 'bohlenPierce',
    intervals: [0, 2, 3, 5, 6, 8, 9, 11, 12],
    cents: [0, 292.61, 438.91, 731.52, 877.83, 1170.43, 1316.74, 1609.35, 1755.65],
    periodCents: 1901.955,
  },
};

export const EXPORT_PROFILES = {
  studio24_48: {
    id: 'studio24_48',
    labelKey: 'export.studio24',
    sampleRate: 48000,
    bitDepth: 24,
    quantBits: 24,
    dither: false,
  },
  cd16_44: {
    id: 'cd16_44',
    labelKey: 'export.cd16',
    sampleRate: 44100,
    bitDepth: 16,
    quantBits: 16,
    dither: false,
  },
  tracker16_22: {
    id: 'tracker16_22',
    labelKey: 'export.tracker16',
    sampleRate: 22050,
    bitDepth: 16,
    quantBits: 16,
    dither: false,
  },
  lofi12_16: {
    id: 'lofi12_16',
    labelKey: 'export.lofi12',
    sampleRate: 16000,
    bitDepth: 16,
    quantBits: 12,
    dither: true,
  },
  retro8_22: {
    id: 'retro8_22',
    labelKey: 'export.retro8',
    sampleRate: 22050,
    bitDepth: 8,
    quantBits: 8,
    dither: false,
  },
};

// Strict 3-color Midnight Blueprint palette:
// Navy (#060824 / #080B32 / #04061B), Ice-White (#E6ECFF gradations), Pale Phosphor Yellow (#F2EC8B), Signal Red (#E84855 REC/Clip only)
export const PALETTE = {
  bgVoid: '#060824',
  bgPanel: '#080B32',
  bgRecess: '#04061B',
  ice: '#E6ECFF',
  yellow: '#F2EC8B',
  red: '#E84855',
};

export const BASE_COLORS = {
  A: '#E6ECFF',
  C: '#C2D1FA',
  G: '#9BB1EB',
  T: '#748ED4',
};

export const TRACK_COLORS = [
  '#E6ECFF',
  '#D8E3FF',
  '#CAD8FA',
  '#BCCEF5',
  '#AFC3F0',
  '#A1B8EB',
  '#94ADE5',
  '#87A2E0',
];

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const GRANULAR_EXCITERS = [
  'acoustic_bow',
  'metallic_shimmer',
  'pink_noise',
  'harmonic_organ',
  'wood_mallet',
];

export const RESONATOR_MODES = ['bypass', 'harmonic', 'string', 'bell', 'glass', 'wood'];

export const DEFAULT_ENGINES = [
  'hybrid',
  'hybrid',
  'tamboura',
  'guitar',
  'hybrid',
  'hybrid',
  'hybrid',
  'midi',
];

export class EventBus {
  constructor() {
    this._listeners = new Map();
  }

  on(event, handler) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) this._listeners.delete(event);
  }

  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[EventBus:${event}]`, err);
      }
    }
  }
}

export const bus = new EventBus();

export function midiToNoteName(midi) {
  const m = Math.round(Number(midi) || 0);
  const clamped = Math.max(0, Math.min(127, m));
  const name = NOTE_NAMES[((clamped % 12) + 12) % 12];
  const octave = Math.floor(clamped / 12) - 1;
  return `${name}${octave}`;
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (Number(midi) - 69) / 12);
}

function makeBaseHybrid(overrides = {}) {
  const base = {
    preset: 'glass_helix',
    oscA: {
      table: 'glass',
      morph: 0.32,
      oct: 0,
      semi: 0,
      detune: 7,
      unison: 2,
      level: 0.72,
    },
    oscB: {
      wave: 'sine',
      ratio: 2.0,
      fmIndex: 1.8,
      wavefold: 0.22,
      subLevel: 0.18,
      level: 0.34,
    },
    granular: {
      enabled: true,
      exciter: 'acoustic_bow',
      mix: 0.42,
      position: 0.28,
      grainSizeMs: 95,
      density: 6,
      spray: 0.2,
      pitch: 0,
    },
    resonator: {
      mode: 'glass',
      decay: 0.58,
      brightness: 0.65,
      mix: 0.48,
    },
    filter: {
      routing: 'series',
      typeA: 'lowpass',
      cutoffA: 3400,
      resA: 2.4,
      typeB: 'bandpass',
      cutoffB: 1850,
      resB: 1.2,
      drive: 0.18,
      keytrack: 0.45,
      envAmt: 0.42,
    },
    env1: {
      attack: 0.018,
      decay: 0.32,
      sustain: 0.42,
      release: 0.55,
    },
    env2: {
      attack: 0.012,
      decay: 0.26,
      sustain: 0.18,
      release: 0.35,
    },
    lfos: [
      { shape: 'sine', rate: 0.35, depth: 0.45 },
      { shape: 'triangle', rate: 1.2, depth: 0.3 },
      { shape: 'sh', rate: 3.4, depth: 0.22 },
    ],
    modMatrix: [
      { src: 'dna_c4', dst: 'cutoffA', amt: 0.45 },
      { src: 'dna_c1', dst: 'oscAMorph', amt: 0.38 },
      { src: 'lfo1', dst: 'grainPos', amt: 0.32 },
      { src: 'env2', dst: 'fmIndex', amt: 0.28 },
      { src: 'velocity', dst: 'resBright', amt: 0.4 },
      { src: 'none', dst: 'none', amt: 0 },
    ],
  };

  return {
    ...base,
    ...overrides,
    oscA: { ...base.oscA, ...(overrides.oscA || {}) },
    oscB: { ...base.oscB, ...(overrides.oscB || {}) },
    granular: { ...base.granular, ...(overrides.granular || {}) },
    resonator: { ...base.resonator, ...(overrides.resonator || {}) },
    filter: { ...base.filter, ...(overrides.filter || {}) },
    env1: { ...base.env1, ...(overrides.env1 || {}) },
    env2: { ...base.env2, ...(overrides.env2 || {}) },
    lfos: overrides.lfos ? overrides.lfos.map((l) => ({ ...l })) : base.lfos.map((l) => ({ ...l })),
    modMatrix: overrides.modMatrix
      ? overrides.modMatrix.map((m) => ({ ...m }))
      : base.modMatrix.map((m) => ({ ...m })),
  };
}

export const SYNTH_PRESET_LABELS = {
  glass_helix: 'Glass Helix',
  phonosomic_brass: 'Phonosomic Brass',
  sub_biobass: 'Sub Biobass',
  granular_choir: 'Granular Choir',
  bell_matrix: 'Bell Matrix',
  jawari_drone: 'Jawari Drone',
  plucked_carbon: 'Plucked Carbon',
  acid_folding: 'Acid Folding',
};

export const SYNTH_PRESETS = {
  glass_helix: () =>
    makeBaseHybrid({
      preset: 'glass_helix',
      oscA: { table: 'glass', morph: 0.36, unison: 2, detune: 8, level: 0.72 },
      oscB: { wave: 'sine', ratio: 2.0, fmIndex: 1.6, wavefold: 0.16, subLevel: 0.12, level: 0.28 },
      granular: { enabled: true, exciter: 'acoustic_bow', mix: 0.46, position: 0.3, grainSizeMs: 110, density: 6, spray: 0.22, pitch: 0 },
      resonator: { mode: 'glass', decay: 0.68, brightness: 0.72, mix: 0.56 },
      filter: { routing: 'parallel', typeA: 'lowpass', cutoffA: 4200, resA: 2.2, typeB: 'bandpass', cutoffB: 2100, resB: 1.8, drive: 0.1, keytrack: 0.55, envAmt: 0.45 },
      env1: { attack: 0.025, decay: 0.45, sustain: 0.42, release: 0.75 },
    }),

  phonosomic_brass: () =>
    makeBaseHybrid({
      preset: 'phonosomic_brass',
      oscA: { table: 'saw', morph: 0.48, unison: 3, detune: 11, level: 0.78 },
      oscB: { wave: 'triangle', ratio: 1.5, fmIndex: 2.4, wavefold: 0.28, subLevel: 0.22, level: 0.32 },
      granular: { enabled: false, exciter: 'harmonic_organ', mix: 0.15, position: 0.2, grainSizeMs: 80, density: 4, spray: 0.12, pitch: 0 },
      resonator: { mode: 'harmonic', decay: 0.4, brightness: 0.58, mix: 0.22 },
      filter: { routing: 'series', typeA: 'lowpass', cutoffA: 1450, resA: 3.1, typeB: 'highpass', cutoffB: 110, resB: 0.8, drive: 0.28, keytrack: 0.45, envAmt: 0.68 },
      env1: { attack: 0.04, decay: 0.35, sustain: 0.58, release: 0.45 },
      env2: { attack: 0.03, decay: 0.32, sustain: 0.25, release: 0.3 },
      modMatrix: [
        { src: 'dna_c4', dst: 'cutoffA', amt: 0.55 },
        { src: 'env2', dst: 'fmIndex', amt: 0.42 },
        { src: 'lfo1', dst: 'pan', amt: 0.26 },
        { src: 'dna_c2', dst: 'wavefold', amt: 0.3 },
        { src: 'lfo2', dst: 'oscAMorph', amt: 0.25 },
        { src: 'none', dst: 'none', amt: 0 },
      ],
    }),

  sub_biobass: () =>
    makeBaseHybrid({
      preset: 'sub_biobass',
      oscA: { table: 'pulse', morph: 0.22, oct: -1, unison: 2, detune: 5, level: 0.84 },
      oscB: { wave: 'sine', ratio: 1.0, fmIndex: 1.1, wavefold: 0.38, subLevel: 0.72, level: 0.4 },
      granular: { enabled: false, exciter: 'pink_noise', mix: 0.0, position: 0.1, grainSizeMs: 50, density: 4, spray: 0.1, pitch: 0 },
      resonator: { mode: 'bypass', decay: 0.25, brightness: 0.4, mix: 0.0 },
      filter: { routing: 'series', typeA: 'lowpass', cutoffA: 680, resA: 4.2, typeB: 'lowpass', cutoffB: 2200, resB: 0.9, drive: 0.42, keytrack: 0.3, envAmt: 0.74 },
      env1: { attack: 0.006, decay: 0.24, sustain: 0.38, release: 0.2 },
      env2: { attack: 0.004, decay: 0.18, sustain: 0.08, release: 0.16 },
    }),

  granular_choir: () =>
    makeBaseHybrid({
      preset: 'granular_choir',
      oscA: { table: 'formant', morph: 0.62, unison: 3, detune: 14, level: 0.56 },
      oscB: { wave: 'sine', ratio: 0.5, fmIndex: 0.6, wavefold: 0.08, subLevel: 0.15, level: 0.22 },
      granular: { enabled: true, exciter: 'harmonic_organ', mix: 0.78, position: 0.42, grainSizeMs: 185, density: 8, spray: 0.38, pitch: 0 },
      resonator: { mode: 'harmonic', decay: 0.76, brightness: 0.52, mix: 0.58 },
      filter: { routing: 'parallel', typeA: 'bandpass', cutoffA: 980, resA: 2.8, typeB: 'lowpass', cutoffB: 3200, resB: 1.0, drive: 0.08, keytrack: 0.4, envAmt: 0.3 },
      env1: { attack: 0.18, decay: 0.6, sustain: 0.68, release: 1.15 },
      lfos: [
        { shape: 'sine', rate: 0.18, depth: 0.62 },
        { shape: 'triangle', rate: 0.42, depth: 0.48 },
        { shape: 'sine', rate: 0.09, depth: 0.35 },
      ],
      modMatrix: [
        { src: 'lfo1', dst: 'grainPos', amt: 0.68 },
        { src: 'lfo2', dst: 'oscAMorph', amt: 0.55 },
        { src: 'dna_c1', dst: 'resBright', amt: 0.42 },
        { src: 'lfo3', dst: 'pan', amt: 0.5 },
        { src: 'dna_c4', dst: 'cutoffA', amt: 0.35 },
        { src: 'none', dst: 'none', amt: 0 },
      ],
    }),

  bell_matrix: () =>
    makeBaseHybrid({
      preset: 'bell_matrix',
      oscA: { table: 'bell', morph: 0.4, unison: 1, detune: 0, level: 0.72 },
      oscB: { wave: 'sine', ratio: 3.5, fmIndex: 4.6, wavefold: 0.14, subLevel: 0.0, level: 0.38 },
      granular: { enabled: true, exciter: 'metallic_shimmer', mix: 0.34, position: 0.15, grainSizeMs: 70, density: 5, spray: 0.28, pitch: 12 },
      resonator: { mode: 'bell', decay: 0.82, brightness: 0.78, mix: 0.64 },
      filter: { routing: 'series', typeA: 'lowpass', cutoffA: 6400, resA: 1.6, typeB: 'highpass', cutoffB: 260, resB: 0.7, drive: 0.06, keytrack: 0.6, envAmt: 0.35 },
      env1: { attack: 0.004, decay: 0.78, sustain: 0.08, release: 0.92 },
      env2: { attack: 0.002, decay: 0.42, sustain: 0.0, release: 0.38 },
    }),

  jawari_drone: () =>
    makeBaseHybrid({
      preset: 'jawari_drone',
      oscA: { table: 'biospectral', morph: 0.52, oct: -1, unison: 3, detune: 9, level: 0.68 },
      oscB: { wave: 'sawtooth', ratio: 1.5, fmIndex: 1.25, wavefold: 0.54, subLevel: 0.45, level: 0.3 },
      granular: { enabled: true, exciter: 'acoustic_bow', mix: 0.42, position: 0.55, grainSizeMs: 160, density: 7, spray: 0.3, pitch: 0 },
      resonator: { mode: 'string', decay: 0.88, brightness: 0.62, mix: 0.72 },
      filter: { routing: 'series', typeA: 'bandpass', cutoffA: 1180, resA: 2.2, typeB: 'lowpass', cutoffB: 3600, resB: 1.4, drive: 0.34, keytrack: 0.5, envAmt: 0.28 },
      env1: { attack: 0.09, decay: 0.75, sustain: 0.62, release: 1.3 },
    }),

  plucked_carbon: () =>
    makeBaseHybrid({
      preset: 'plucked_carbon',
      oscA: { table: 'fold_tri', morph: 0.24, unison: 1, detune: 0, level: 0.74 },
      oscB: { wave: 'noise', ratio: 2.0, fmIndex: 1.9, wavefold: 0.32, subLevel: 0.14, level: 0.22 },
      granular: { enabled: true, exciter: 'wood_mallet', mix: 0.52, position: 0.1, grainSizeMs: 42, density: 4, spray: 0.15, pitch: 0 },
      resonator: { mode: 'wood', decay: 0.46, brightness: 0.66, mix: 0.54 },
      filter: { routing: 'series', typeA: 'lowpass', cutoffA: 2600, resA: 2.8, typeB: 'highpass', cutoffB: 120, resB: 0.7, drive: 0.2, keytrack: 0.55, envAmt: 0.65 },
      env1: { attack: 0.003, decay: 0.2, sustain: 0.05, release: 0.26 },
      env2: { attack: 0.002, decay: 0.11, sustain: 0.0, release: 0.12 },
    }),

  acid_folding: () =>
    makeBaseHybrid({
      preset: 'acid_folding',
      oscA: { table: 'saw', morph: 0.75, oct: -1, unison: 1, detune: 0, level: 0.8 },
      oscB: { wave: 'square', ratio: 1.0, fmIndex: 3.1, wavefold: 0.78, subLevel: 0.32, level: 0.42 },
      granular: { enabled: false, exciter: 'metallic_shimmer', mix: 0.0, position: 0.2, grainSizeMs: 60, density: 5, spray: 0.2, pitch: 0 },
      resonator: { mode: 'bypass', decay: 0.3, brightness: 0.6, mix: 0.0 },
      filter: { routing: 'series', typeA: 'lowpass', cutoffA: 540, resA: 9.2, typeB: 'bandpass', cutoffB: 1250, resB: 1.4, drive: 0.58, keytrack: 0.45, envAmt: 0.9 },
      env1: { attack: 0.004, decay: 0.22, sustain: 0.2, release: 0.16 },
      env2: { attack: 0.003, decay: 0.18, sustain: 0.04, release: 0.12 },
      modMatrix: [
        { src: 'dna_c4', dst: 'cutoffA', amt: 0.68 },
        { src: 'env2', dst: 'wavefold', amt: 0.62 },
        { src: 'dna_c2', dst: 'resA', amt: 0.44 },
        { src: 'lfo3', dst: 'fmIndex', amt: 0.36 },
        { src: 'dna_c1', dst: 'oscAMorph', amt: 0.4 },
        { src: 'none', dst: 'none', amt: 0 },
      ],
    }),
};

export function createDefaultEngineParams(hybridPresetId = 'glass_helix') {
  const presetFn = SYNTH_PRESETS[hybridPresetId] || SYNTH_PRESETS.glass_helix;
  return {
    hybrid: presetFn(),
    granular: {
      exciter: 'acoustic_bow',
      position: 0.28,
      grainSizeMs: 95,
      density: 6,
      spray: 0.22,
      pitch: 0,
      resMode: 'glass',
      decay: 0.62,
      brightness: 0.64,
      wetDry: 0.72,
    },
    analog: {
      wave1: 'sawtooth',
      wave2: 'triangle',
      detuneCents: 9,
      subLevel: 0.3,
      cutoff: 1650,
      resonance: 3.4,
      filterEnv: 0.55,
      attack: 0.015,
      decay: 0.24,
      sustain: 0.45,
      release: 0.38,
      drive: 0.22,
    },
    fm: {
      ratio: 2.0,
      modIndex: 3.2,
      feedback: 0.15,
      modDecay: 0.42,
      op2Ratio: 3.0,
      op2Amount: 0.25,
      attack: 0.01,
      decay: 0.32,
      sustain: 0.35,
      release: 0.55,
    },
    tamboura: {
      jawari: 0.48,
      damping: 0.38,
      sympathetic: 0.52,
      detune: 0.18,
      attack: 0.04,
      decay: 1.85,
      brightness: 0.6,
    },
    guitar: {
      pluckPos: 0.26,
      hardness: 0.58,
      damping: 0.36,
      decay: 0.78,
      bodyRes: 0.45,
    },
  };
}

export function createTrackState(id) {
  const stepDivs = ['1/8', '1/8', '1/2', '1/16', '1/4', '1/8T', '1/4', '1/8'];
  const octaves = [0, 0, -1, 1, -1, 0, 1, 0];
  const polyModes = [
    'sustain',
    'complement',
    'sustain',
    'arpeggio',
    'mono',
    'constellation',
    'canon',
    'mono',
  ];
  const pans = [-0.28, 0.24, -0.05, 0.35, -0.4, 0.42, -0.18, 0];
  const auxAs = [0.34, 0.26, 0.42, 0.22, 0.18, 0.38, 0.28, 0.15];
  const auxBs = [0.22, 0.18, 0.12, 0.28, 0.14, 0.26, 0.2, 0.1];
  const gains = [0.82, 0.76, 0.74, 0.72, 0.78, 0.7, 0.68, 0.72];
  const hybridPresets = [
    'glass_helix',
    'phonosomic_brass',
    'jawari_drone',
    'plucked_carbon',
    'sub_biobass',
    'granular_choir',
    'bell_matrix',
    'acid_folding',
  ];

  return {
    id,
    color: TRACK_COLORS[id % TRACK_COLORS.length],
    enabled: id < 4,
    gene: `GENE_${id + 1}`,
    product: 'Unloaded coding sequence',
    sequence: '',
    wildTypeSequence: '',
    loopStart: 0,
    loopEnd: 0,
    playheadBase: 0,
    loopCount: 0,
    stepDiv: stepDivs[id % stepDivs.length],
    probability: 88,
    durationPct: id === 2 ? 180 : 105,
    octave: octaves[id % octaves.length],
    stride: 3,
    polyMode: polyModes[id % polyModes.length],
    canonDelay: 2,
    canonInterval: 4,
    engine: DEFAULT_ENGINES[id % DEFAULT_ENGINES.length],
    mute: false,
    solo: false,
    recArm: false,
    gain: gains[id % gains.length],
    pan: pans[id % pans.length],
    auxA: auxAs[id % auxAs.length],
    auxB: auxBs[id % auxBs.length],
    insert1: { type: 'none', amount: 0.35, freq: 2400 },
    insert2: { type: 'none', amount: 0.25, freq: 1800 },
    midiChannel: id + 1,
    midiEnabled: id === 7,
    engineParams: createDefaultEngineParams(hybridPresets[id % hybridPresets.length]),
    customSample: null,
  };
}

export function createRecorderTrackState(index) {
  const sourceType = index < 8 ? 'track' : index === 8 ? 'aux' : 'master';
  const label = index < 8 ? `TRK ${index + 1}` : index === 8 ? 'AUX BUS' : 'MASTER';
  return {
    index,
    label,
    sourceType,
    sourceIndex: index < 8 ? index : -1,
    armed: index === 9,
    mute: false,
    solo: false,
    gain: index === 9 ? 0.9 : 0.8,
    pan: 0,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
    regions: [],
  };
}

export function createInitialState() {
  const tracks = Array.from({ length: 8 }, (_, id) => createTrackState(id));
  const recTracks = Array.from({ length: 10 }, (_, idx) => createRecorderTrackState(idx));

  return {
    appName: 'SYNTHא',
    lang: 'en',
    activeFace: 'sequenze',
    cubeOrbit: false,
    cubeOverview: false,
    wideMode: false,
    tutorialOpen: false,
    tutorialStep: 0,
    selectedTrackId: 0,
    genomeId: 'homo_sapiens',
    loadedGenes: [],
    transport: {
      playing: false,
      bpm: 108,
      swing: 0,
      rootMidi: 50, // D3
      scaleId: 'dorian',
      octaveSpan: 3,
    },
    algo: {
      baseMap: { A: 0, C: 1, G: 2, T: 3 },
      velMin: 28,
      velMax: 124,
      stopCodonMode: 'rest',
      soundProteinMode: true,
      soundProteinDepth: 0.45,
      mutationRate: 0,
      harmonicRingMode: 'fifths',
    },
    mutationLog: [],
    tracks,
    mixer: {
      auxA: { decay: 2.6, damp: 0.4, returnGain: 0.65 },
      auxB: { timeBeats: 0.75, feedback: 0.42, tone: 3200, returnGain: 0.55 },
      master: { gain: 0.88, eqLow: 0, eqMid: 0, eqHigh: 0, width: 1.0, limiterThresh: -1.5 },
      midiOutputId: '',
    },
    dna3d: {
      cameraMode: 'molecule',
      showCallouts: true,
      autoRotate: true,
      particleDensity: 1.0,
    },
    recorder: {
      armedTracks: [9],
      isRecording: false,
      isPlaying: false,
      playheadSec: 0,
      loopEnabled: false,
      loopStartSec: 0,
      loopEndSec: 8,
      zoomPxPerSec: 80,
      selectedTrackIndex: 9,
      selectedRegionId: null,
      clipboard: null,
      exportProfile: 'studio24_48',
      bounceBars: 4,
      tracks: recTracks,
    },
  };
}
