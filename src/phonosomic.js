// Phonosomic mapping engine: DNA codons -> decimal -> quantized/microtonal pitch, harmony, polyphony, mutations

import { SCALES, STEP_BEATS, NOTE_NAMES, midiToFreq, midiToNoteName } from './contracts.js';

export const DEFAULT_BASE_MAP = Object.freeze({ A: 0, C: 1, G: 2, T: 3 });

export const STOP_CODONS = new Set(['TAA', 'TAG', 'TGA']);

export const CODON_AMINO_ACIDS = Object.freeze({
  TTT: 'Phe', TTC: 'Phe', TTA: 'Leu', TTG: 'Leu',
  CTT: 'Leu', CTC: 'Leu', CTA: 'Leu', CTG: 'Leu',
  ATT: 'Ile', ATC: 'Ile', ATA: 'Ile', ATG: 'Met',
  GTT: 'Val', GTC: 'Val', GTA: 'Val', GTG: 'Val',

  TCT: 'Ser', TCC: 'Ser', TCA: 'Ser', TCG: 'Ser',
  CCT: 'Pro', CCC: 'Pro', CCA: 'Pro', CCG: 'Pro',
  ACT: 'Thr', ACC: 'Thr', ACA: 'Thr', ACG: 'Thr',
  GCT: 'Ala', GCC: 'Ala', GCA: 'Ala', GCG: 'Ala',

  TAT: 'Tyr', TAC: 'Tyr', TAA: 'STOP', TAG: 'STOP',
  CAT: 'His', CAC: 'His', CAA: 'Gln', CAG: 'Gln',
  AAT: 'Asn', AAC: 'Asn', AAA: 'Lys', AAG: 'Lys',
  GAT: 'Asp', GAC: 'Asp', GAA: 'Glu', GAG: 'Glu',

  TGT: 'Cys', TGC: 'Cys', TGA: 'STOP', TGG: 'Trp',
  CGT: 'Arg', CGC: 'Arg', CGA: 'Arg', CGG: 'Arg',
  AGT: 'Ser', AGC: 'Ser', AGA: 'Arg', AGG: 'Arg',
  GGT: 'Gly', GGC: 'Gly', GGA: 'Gly', GGG: 'Gly',
});

const COMPLEMENT_MAP = { A: 'T', T: 'A', C: 'G', G: 'C', U: 'A' };
const TRANSITION_MAP = { A: 'G', G: 'A', C: 'T', T: 'C' };
const TRANSVERSION_MAP = {
  A: ['C', 'T'],
  G: ['C', 'T'],
  C: ['A', 'G'],
  T: ['A', 'G'],
};

function sanitizeSeq(seq) {
  if (typeof seq !== 'string') return '';
  return seq.toUpperCase().replace(/U/g, 'T').replace(/[^ACGT]/g, '');
}

function normalizeBase(b) {
  const ch = String(b || '').toUpperCase().charAt(0);
  return ch === 'U' ? 'T' : ch;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function resolveScale(scaleId) {
  return SCALES[scaleId] || SCALES.dorian;
}

function buildInverseBaseMap(baseMap = DEFAULT_BASE_MAP) {
  const map = baseMap || DEFAULT_BASE_MAP;
  const inv = ['A', 'C', 'G', 'T'];
  for (const base of ['A', 'C', 'G', 'T']) {
    const idx = Number(map[base]);
    if (Number.isInteger(idx) && idx >= 0 && idx <= 3) {
      inv[idx] = base;
    }
  }
  return inv;
}

export function codonToDecimal(codon, baseMap = DEFAULT_BASE_MAP) {
  const map = baseMap || DEFAULT_BASE_MAP;
  const s = String(codon || '').toUpperCase().replace(/U/g, 'T');
  const x = clamp(Number(map[s[0]] ?? 0) || 0, 0, 3);
  const y = clamp(Number(map[s[1]] ?? 0) || 0, 0, 3);
  const z = clamp(Number(map[s[2]] ?? 0) || 0, 0, 3);
  return x * 16 + y * 4 + z;
}

export function decimalToCodon(val, baseMap = DEFAULT_BASE_MAP) {
  const v = clamp(Math.round(Number(val) || 0), 0, 63);
  const inv = buildInverseBaseMap(baseMap);
  const x = Math.floor(v / 16);
  const y = Math.floor((v % 16) / 4);
  const z = v % 4;
  return `${inv[x]}${inv[y]}${inv[z]}`;
}

export function getComplementBase(b) {
  const ch = String(b || '').toUpperCase().charAt(0);
  return COMPLEMENT_MAP[ch] || ch;
}

export function getComplementCodon(codon) {
  const s = String(codon || '').toUpperCase();
  let out = '';
  for (let i = 0; i < Math.min(3, s.length); i++) {
    out += getComplementBase(s[i]);
  }
  return out;
}

export function reverseComplement(seq) {
  const s = String(seq || '').toUpperCase();
  let out = '';
  for (let i = s.length - 1; i >= 0; i--) {
    out += getComplementBase(s[i]);
  }
  return out;
}

function stepToScalePitch(totalStep, scaleId, rootMidi, octaveShift = 0) {
  const scale = resolveScale(scaleId);
  const n = scale.intervals.length;
  const periodIndex = Math.floor(totalStep / n);
  const degree = ((totalStep % n) + n) % n;
  const root = Number.isFinite(Number(rootMidi)) ? Number(rootMidi) : 50;
  const shift = Number.isFinite(Number(octaveShift)) ? Number(octaveShift) : 0;

  let midi;
  let freqHz;

  if (Array.isArray(scale.cents) && scale.cents.length === n) {
    const periodCents = Number(scale.periodCents) || 1200;
    const totalCents = (periodIndex + shift) * periodCents + scale.cents[degree];
    const floatMidi = root + totalCents / 100;
    const clampedMidi = clamp(floatMidi, 0, 127);
    midi = Math.round(clampedMidi);
    freqHz = floatMidi >= 0 && floatMidi <= 127
      ? midiToFreq(root) * Math.pow(2, totalCents / 1200)
      : midiToFreq(midi);
  } else {
    const rawMidi = root + (periodIndex + shift) * 12 + scale.intervals[degree];
    midi = clamp(Math.round(rawMidi), 0, 127);
    freqHz = midiToFreq(midi);
  }

  const noteName = midiToNoteName(midi);
  const pitchClass = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;

  return { midi, freqHz, noteName, pitchClass, degree, octave };
}

function valToScaleStep(val0to63, scaleId, octaveSpan = 3) {
  const scale = resolveScale(scaleId);
  const v = clamp(Math.round(Number(val0to63) || 0), 0, 63);
  const span = Math.max(1, Number(octaveSpan) || 3);
  const totalDegrees = Math.max(1, scale.intervals.length * span);
  return Math.round((v / 63) * (totalDegrees - 1));
}

export function quantizeToScale(val0to63, scaleId, rootMidi, octaveShift = 0, octaveSpan = 3) {
  const totalStep = valToScaleStep(val0to63, scaleId, octaveSpan);
  return stepToScalePitch(totalStep, scaleId, rootMidi, octaveShift);
}

function readWrappedCodon(cleanSeq, loopStart, loopLen, relStart, offset) {
  let codon = '';
  for (let k = 0; k < 3; k++) {
    const idx = loopStart + (((relStart + offset + k) % loopLen) + loopLen) % loopLen;
    codon += cleanSeq[idx];
  }
  return codon;
}

function makeCodonInfo(codon, baseMap) {
  const dec = codonToDecimal(codon, baseMap);
  const digits = [Math.floor(dec / 16), Math.floor((dec % 16) / 4), dec % 4];
  const aa = CODON_AMINO_ACIDS[codon] || 'Xaa';
  return { codon, dec, aa, digits };
}

function makeEvent(pitch, opts) {
  return {
    midi: pitch.midi,
    freqHz: pitch.freqHz,
    noteName: pitch.noteName,
    pitchClass: pitch.pitchClass,
    velocity: opts.velocity,
    durationSec: opts.durationSec,
    delaySec: opts.delaySec,
    panOffset: opts.panOffset,
    codon: opts.codon,
    dec: opts.dec,
    aa: opts.aa,
    trackId: opts.trackId,
    isComplement: Boolean(opts.isComplement),
    isEcho: Boolean(opts.isEcho),
    isStop: Boolean(opts.isStop),
    modValue: opts.modValue,
    ...(opts.sustain ? { sustain: true } : {}),
  };
}

function normalizeMemoryEntry(entry, fallbackCodon) {
  if (typeof entry === 'number' && Number.isFinite(entry)) {
    const midi = clamp(Math.round(entry), 0, 127);
    return {
      midi,
      freqHz: midiToFreq(midi),
      noteName: midiToNoteName(midi),
      pitchClass: NOTE_NAMES[((midi % 12) + 12) % 12],
      codon: fallbackCodon.codon,
      dec: fallbackCodon.dec,
      aa: fallbackCodon.aa,
    };
  }
  if (entry && Number.isFinite(Number(entry.midi))) {
    const midi = clamp(Math.round(Number(entry.midi)), 0, 127);
    const freqHz = Number.isFinite(Number(entry.freqHz)) ? Number(entry.freqHz) : midiToFreq(midi);
    return {
      midi,
      freqHz,
      noteName: entry.noteName || midiToNoteName(midi),
      pitchClass: entry.pitchClass || NOTE_NAMES[((midi % 12) + 12) % 12],
      codon: entry.codon || fallbackCodon.codon,
      dec: Number.isFinite(Number(entry.dec)) ? Number(entry.dec) : fallbackCodon.dec,
      aa: entry.aa || fallbackCodon.aa,
    };
  }
  return null;
}

export function evaluateEventWindow(seq, baseIndex, track = {}, algoState = {}, transport = {}, trackMemory = []) {
  const cleanSeq = sanitizeSeq(seq);
  const prevMemory = Array.isArray(trackMemory) ? trackMemory.slice(-3) : [];

  if (cleanSeq.length < 3) {
    return {
      primary: null,
      events: [],
      stopAction: 'none',
      windowCodons: [],
      modValue: 0,
      nextBaseIndex: 0,
      wrapped: false,
      nextMemory: prevMemory,
    };
  }

  const len = cleanSeq.length;
  const loopStart = clamp(Math.floor(Number(track?.loopStart) || 0), 0, len - 3);
  const rawLoopEnd = Number(track?.loopEnd) > 0 ? Math.floor(Number(track.loopEnd)) : len;
  const loopEnd = clamp(rawLoopEnd, loopStart + 3, len);
  const loopLen = loopEnd - loopStart;

  const rawBase = Math.floor(Number(baseIndex) || 0);
  const relStart = (((rawBase - loopStart) % loopLen) + loopLen) % loopLen;

  const baseMap = algoState?.baseMap || DEFAULT_BASE_MAP;
  const c1 = makeCodonInfo(readWrappedCodon(cleanSeq, loopStart, loopLen, relStart, 0), baseMap);
  const c2 = makeCodonInfo(readWrappedCodon(cleanSeq, loopStart, loopLen, relStart, 3), baseMap);
  const c3 = makeCodonInfo(readWrappedCodon(cleanSeq, loopStart, loopLen, relStart, 6), baseMap);
  const c4 = makeCodonInfo(readWrappedCodon(cleanSeq, loopStart, loopLen, relStart, 9), baseMap);

  const windowCodons = [c1, c2, c3];
  const v1 = c1.dec;
  const v2 = c2.dec;
  const v3 = c3.dec;
  const v4 = c4.dec;

  // Blend 4th codon (when available inside the loop) with c2/c3 for continuous soundProtein modulation
  const modValue = clamp((v4 * 0.6 + v2 * 0.25 + v3 * 0.15) / 63, 0, 1);

  const stride = Math.max(1, Math.floor(Number(track?.stride) || 3));
  const nextRel = relStart + stride;
  let wrapped = nextRel >= loopLen;
  let nextBaseIndex = loopStart + (nextRel % loopLen);

  const isStop = STOP_CODONS.has(c1.codon);
  const stopMode = algoState?.stopCodonMode || 'ignore';
  let stopAction = 'none';
  if (isStop) {
    if (stopMode === 'rest') {
      stopAction = 'rest';
    } else if (stopMode === 'reset') {
      stopAction = 'reset';
      nextBaseIndex = loopStart;
      wrapped = true;
    } else if (stopMode === 'octave') {
      stopAction = 'octave';
    }
  }

  const bpm = clamp(Number(transport?.bpm) || 108, 20, 300);
  const secPerBeat = 60 / bpm;
  const stepBeats = STEP_BEATS[track?.stepDiv] ?? 0.5;
  const stepSec = stepBeats * secPerBeat;
  const durationPct = Math.max(10, Number(track?.durationPct ?? 100)) / 100;
  const durationSec = Math.max(0.03, stepSec * durationPct * (0.45 + (v3 / 63) * 0.95));

  const velMin = clamp(Number(algoState?.velMin ?? 28), 1, 127);
  const velMax = clamp(Number(algoState?.velMax ?? 124), velMin, 127);
  const velocity = Math.round(velMin + (v2 / 63) * (velMax - velMin));

  const scaleId = transport?.scaleId || 'dorian';
  const scale = resolveScale(scaleId);
  const scaleLen = scale.intervals.length;
  const rootMidi = Number.isFinite(Number(transport?.rootMidi)) ? Number(transport.rootMidi) : 50;
  const octaveSpan = Math.max(1, Number(transport?.octaveSpan) || 3);
  const effectiveOctaveShift = (Number(track?.octave) || 0) + (stopAction === 'octave' ? 1 : 0);
  const trackId = track?.id ?? 0;

  const baseStep = valToScaleStep(v1, scaleId, octaveSpan);
  const primaryPitch = stepToScalePitch(baseStep, scaleId, rootMidi, effectiveOctaveShift);

  const primary = makeEvent(primaryPitch, {
    velocity: stopAction === 'rest' ? 0 : velocity,
    durationSec,
    delaySec: 0,
    panOffset: 0,
    codon: c1.codon,
    dec: v1,
    aa: c1.aa,
    trackId,
    isComplement: false,
    isEcho: false,
    isStop,
    modValue,
  });

  if (stopAction === 'rest') {
    return {
      primary,
      events: [],
      stopAction,
      windowCodons,
      modValue,
      nextBaseIndex,
      wrapped,
      nextMemory: prevMemory,
    };
  }

  const nextMemory = [
    ...prevMemory,
    {
      midi: primary.midi,
      freqHz: primary.freqHz,
      noteName: primary.noteName,
      pitchClass: primary.pitchClass,
      codon: primary.codon,
      dec: primary.dec,
      aa: primary.aa,
    },
  ].slice(-3);

  const polyMode = track?.polyMode || 'mono';
  let events;

  switch (polyMode) {
    case 'sustain': {
      events = [
        makeEvent(primaryPitch, {
          velocity,
          durationSec,
          delaySec: 0,
          panOffset: 0,
          codon: c1.codon,
          dec: v1,
          aa: c1.aa,
          trackId,
          isComplement: false,
          isEcho: false,
          isStop,
          modValue,
          sustain: true,
        }),
      ];
      break;
    }

    case 'matrix': {
      const [, y, z] = c1.digits;
      const p2 = stepToScalePitch(baseStep + (y + 1), scaleId, rootMidi, effectiveOctaveShift);
      const p3 = stepToScalePitch(baseStep + (y + z + 2), scaleId, rootMidi, effectiveOctaveShift);
      events = [
        primary,
        makeEvent(p2, {
          velocity: Math.max(1, Math.round(velocity * 0.86)),
          durationSec,
          delaySec: 0,
          panOffset: -0.25,
          codon: c1.codon,
          dec: v1,
          aa: c1.aa,
          trackId,
          isComplement: false,
          isEcho: false,
          isStop,
          modValue,
        }),
        makeEvent(p3, {
          velocity: Math.max(1, Math.round(velocity * 0.78)),
          durationSec,
          delaySec: 0,
          panOffset: 0.25,
          codon: c1.codon,
          dec: v1,
          aa: c1.aa,
          trackId,
          isComplement: false,
          isEcho: false,
          isStop,
          modValue,
        }),
      ];
      break;
    }

    case 'canon': {
      const canonDelaySteps = Math.max(0.25, Number(track?.canonDelay ?? 2));
      const canonInterval = Number.isFinite(Number(track?.canonInterval)) ? Number(track.canonInterval) : 4;
      const followerPitch = stepToScalePitch(baseStep + canonInterval, scaleId, rootMidi, effectiveOctaveShift);
      events = [
        primary,
        makeEvent(followerPitch, {
          velocity: Math.max(1, Math.round(velocity * 0.76)),
          durationSec,
          delaySec: canonDelaySteps * stepSec,
          panOffset: 0.35,
          codon: c1.codon,
          dec: v1,
          aa: c1.aa,
          trackId,
          isComplement: false,
          isEcho: true,
          isStop,
          modValue,
        }),
      ];
      break;
    }

    case 'complement': {
      const compCodon = getComplementCodon(c1.codon);
      const compDec = codonToDecimal(compCodon, baseMap);
      const compAa = CODON_AMINO_ACIDS[compCodon] || 'Xaa';
      const compPitch = quantizeToScale(compDec, scaleId, rootMidi, effectiveOctaveShift, octaveSpan);
      events = [
        primary,
        makeEvent(compPitch, {
          velocity: Math.max(1, Math.round(velocity * 0.78)),
          durationSec: durationSec * 1.05,
          delaySec: 0,
          panOffset: 0.4,
          codon: compCodon,
          dec: compDec,
          aa: compAa,
          trackId,
          isComplement: true,
          isEcho: false,
          isStop: STOP_CODONS.has(compCodon),
          modValue,
        }),
      ];
      break;
    }

    case 'replica': {
      const isOctaveTwin = (v1 & 1) === 0;
      const fifthSteps = Math.max(1, Math.round(scaleLen * (7 / 12)));
      const twinStep = isOctaveTwin ? baseStep + scaleLen : baseStep + fifthSteps;
      const twinPitch = stepToScalePitch(twinStep, scaleId, rootMidi, effectiveOctaveShift);
      const leadPan = -0.35;
      events = [
        { ...primary, panOffset: leadPan },
        makeEvent(twinPitch, {
          velocity: Math.max(1, Math.round(velocity * 0.72)),
          durationSec,
          delaySec: 0.018,
          panOffset: -leadPan,
          codon: c1.codon,
          dec: v1,
          aa: c1.aa,
          trackId,
          isComplement: false,
          isEcho: true,
          isStop,
          modValue,
        }),
      ];
      break;
    }

    case 'memory': {
      events = [primary];
      const echoVel = Math.max(1, Math.round(velocity * 0.55));
      const echoPans = [-0.45, 0.45, -0.2];
      prevMemory.forEach((rawEntry, idx) => {
        const entry = normalizeMemoryEntry(rawEntry, c1);
        if (!entry) return;
        events.push(
          makeEvent(entry, {
            velocity: echoVel,
            durationSec: durationSec * 0.92,
            delaySec: (idx + 1) * 0.024,
            panOffset: echoPans[idx % echoPans.length],
            codon: entry.codon,
            dec: entry.dec,
            aa: entry.aa,
            trackId,
            isComplement: false,
            isEcho: true,
            isStop: false,
            modValue,
          }),
        );
      });
      break;
    }

    case 'arpeggio': {
      const subStep = stepSec / 3;
      const arpDur = Math.max(0.03, subStep * Math.min(1.4, durationPct));
      const arpPans = [-0.25, 0, 0.25];
      const arpVelScale = [1.0, 0.88, 0.8];
      events = windowCodons.map((info, i) => {
        const pitch = quantizeToScale(info.dec, scaleId, rootMidi, effectiveOctaveShift, octaveSpan);
        return makeEvent(pitch, {
          velocity: Math.max(1, Math.round(velocity * arpVelScale[i])),
          durationSec: arpDur,
          delaySec: i * subStep,
          panOffset: arpPans[i],
          codon: info.codon,
          dec: info.dec,
          aa: info.aa,
          trackId,
          isComplement: false,
          isEcho: i > 0,
          isStop: i === 0 ? isStop : STOP_CODONS.has(info.codon),
          modValue,
        });
      });
      break;
    }

    case 'constellation': {
      const octaves = [-1, 0, 1];
      const pans = [-0.65, 0, 0.65];
      const velScales = [0.78, 1.0, 0.72];
      // Deterministic stagger strictly inside [0, 0.045] s (0..45ms)
      const delays = [
        0,
        0.015 + ((v2 % 16) / 15) * 0.015,
        0.030 + ((v3 % 16) / 15) * 0.015,
      ];
      events = octaves.map((oct, i) => {
        const pitch = stepToScalePitch(baseStep, scaleId, rootMidi, effectiveOctaveShift + oct);
        return makeEvent(pitch, {
          velocity: Math.max(1, Math.round(velocity * velScales[i])),
          durationSec,
          delaySec: delays[i],
          panOffset: pans[i],
          codon: c1.codon,
          dec: v1,
          aa: c1.aa,
          trackId,
          isComplement: false,
          isEcho: i !== 1,
          isStop,
          modValue,
        });
      });
      break;
    }

    case 'mono':
    default: {
      events = [primary];
      break;
    }
  }

  return {
    primary,
    events,
    stopAction,
    windowCodons,
    modValue,
    nextBaseIndex,
    wrapped,
    nextMemory,
  };
}

export function mutateSequence(seq, op, opts = {}) {
  const clean = sanitizeSeq(seq);

  if (op === 'revert') {
    const wt = sanitizeSeq(opts?.wildType);
    const target = wt.length > 0 ? wt : clean;
    let diffIdx = -1;
    const minLen = Math.min(clean.length, target.length);
    for (let i = 0; i < minLen; i++) {
      if (clean[i] !== target[i]) {
        diffIdx = i;
        break;
      }
    }
    if (diffIdx === -1 && clean.length !== target.length) {
      diffIdx = minLen;
    }
    const codonStart = diffIdx >= 0 ? Math.floor(diffIdx / 3) * 3 : 0;
    return {
      sequence: target,
      description: diffIdx >= 0
        ? `Reverted to wild-type (first diff at bp ${diffIdx + 1})`
        : 'Sequence already matches wild-type',
      index: diffIdx,
      fromBase: diffIdx >= 0 ? (clean[diffIdx] || '') : '',
      toBase: diffIdx >= 0 ? (target[diffIdx] || '') : '',
      fromCodon: clean.slice(codonStart, codonStart + 3),
      toCodon: target.slice(codonStart, codonStart + 3),
    };
  }

  if (clean.length === 0) {
    return {
      sequence: '',
      description: 'Empty sequence',
      index: -1,
      fromBase: '',
      toBase: '',
      fromCodon: '',
      toCodon: '',
    };
  }

  const rng = typeof opts?.rng === 'function' ? opts.rng : Math.random;

  switch (op) {
    case 'snp': {
      const idx = Number.isInteger(opts?.index)
        ? ((opts.index % clean.length) + clean.length) % clean.length
        : Math.floor(rng() * clean.length) % clean.length;
      const fromBase = clean[idx];
      let toBase;
      const explicitTo = normalizeBase(opts?.toBase);
      if (['A', 'C', 'G', 'T'].includes(explicitTo) && explicitTo !== fromBase) {
        toBase = explicitTo;
      } else {
        const transitionBias = clamp(Number(opts?.transitionBias ?? 0.65), 0, 1);
        if (rng() < transitionBias) {
          toBase = TRANSITION_MAP[fromBase];
        } else {
          const choices = TRANSVERSION_MAP[fromBase];
          toBase = choices[Math.floor(rng() * choices.length) % choices.length];
        }
      }
      const nextSeq = clean.slice(0, idx) + toBase + clean.slice(idx + 1);
      const codonStart = Math.floor(idx / 3) * 3;
      const fromCodon = clean.slice(codonStart, codonStart + 3);
      const toCodon = nextSeq.slice(codonStart, codonStart + 3);
      return {
        sequence: nextSeq,
        description: `SNP at bp ${idx + 1}: ${fromBase}->${toBase} (${fromCodon}->${toCodon})`,
        index: idx,
        fromBase,
        toBase,
        fromCodon,
        toCodon,
      };
    }

    case 'complement': {
      const nextSeq = Array.from(clean, getComplementBase).join('');
      return {
        sequence: nextSeq,
        description: 'Watson-Crick complement strand',
        index: 0,
        fromBase: clean[0],
        toBase: nextSeq[0],
        fromCodon: clean.slice(0, 3),
        toCodon: nextSeq.slice(0, 3),
      };
    }

    case 'reverseComplement': {
      const nextSeq = reverseComplement(clean);
      return {
        sequence: nextSeq,
        description: "Reverse-complement strand (3'->5')",
        index: 0,
        fromBase: clean[0],
        toBase: nextSeq[0],
        fromCodon: clean.slice(0, 3),
        toCodon: nextSeq.slice(0, 3),
      };
    }

    case 'frameshift': {
      const shift = Number.isInteger(opts?.shift) ? opts.shift : 1;
      const s = ((shift % clean.length) + clean.length) % clean.length;
      const nextSeq = clean.slice(s) + clean.slice(0, s);
      return {
        sequence: nextSeq,
        description: `Frameshift +${s} bp (${clean.slice(0, 3)}->${nextSeq.slice(0, 3)})`,
        index: 0,
        fromBase: clean[0],
        toBase: nextSeq[0],
        fromCodon: clean.slice(0, 3),
        toCodon: nextSeq.slice(0, 3),
      };
    }

    default: {
      return {
        sequence: clean,
        description: `Unknown mutation op: ${op}`,
        index: -1,
        fromBase: '',
        toBase: '',
        fromCodon: clean.slice(0, 3),
        toCodon: clean.slice(0, 3),
      };
    }
  }
}
