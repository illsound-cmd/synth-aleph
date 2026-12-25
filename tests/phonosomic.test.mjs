import test from 'node:test';
import assert from 'node:assert/strict';

import {
  POLY_MODES,
  SCALES,
  STEP_BEATS,
  createInitialState,
  midiToFreq,
} from '../src/contracts.js';

import {
  CODON_AMINO_ACIDS,
  STOP_CODONS,
  codonToDecimal,
  decimalToCodon,
  getComplementBase,
  getComplementCodon,
  reverseComplement,
  quantizeToScale,
  evaluateEventWindow,
  mutateSequence,
} from '../src/phonosomic.js';

import { buildMidiFile, downloadMidi } from '../src/midiExport.js';

const BASES = ['A', 'C', 'G', 'T'];
const ALL_EVENT_KEYS = [
  'midi',
  'freqHz',
  'noteName',
  'pitchClass',
  'velocity',
  'durationSec',
  'delaySec',
  'panOffset',
  'codon',
  'dec',
  'aa',
  'trackId',
  'isComplement',
  'isEcho',
  'isStop',
  'modValue',
];

function readUint16BE(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readVarLen(bytes, offset, end) {
  let value = 0;
  let idx = offset;
  while (idx < end) {
    const b = bytes[idx++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) {
      return { value, nextOffset: idx };
    }
  }
  throw new Error('Truncated VLQ in MIDI track');
}

function parseSmf(bytes) {
  const tag = String.fromCharCode(...bytes.slice(0, 4));
  assert.equal(tag, 'MThd');
  const headerLen = readUint32BE(bytes, 4);
  assert.equal(headerLen, 6);
  const format = readUint16BE(bytes, 8);
  const numTracks = readUint16BE(bytes, 10);
  const division = readUint16BE(bytes, 12);

  const tracks = [];
  let offset = 14;
  while (offset < bytes.length) {
    const trkTag = String.fromCharCode(...bytes.slice(offset, offset + 4));
    assert.equal(trkTag, 'MTrk');
    const trkLen = readUint32BE(bytes, offset + 4);
    const start = offset + 8;
    const end = start + trkLen;
    assert.ok(end <= bytes.length, 'MTrk chunk exceeds file size');

    let p = start;
    let absTick = 0;
    const events = [];
    let sawEndOfTrack = false;
    while (p < end) {
      const vlq = readVarLen(bytes, p, end);
      absTick += vlq.value;
      p = vlq.nextOffset;
      const status = bytes[p++];
      if (status === 0xff) {
        const metaType = bytes[p++];
        const lenVlq = readVarLen(bytes, p, end);
        const payload = bytes.slice(lenVlq.nextOffset, lenVlq.nextOffset + lenVlq.value);
        p = lenVlq.nextOffset + lenVlq.value;
        events.push({ absTick, kind: 'meta', metaType, payload });
        if (metaType === 0x2f) {
          assert.equal(lenVlq.value, 0, 'End of Track meta event length must be 0');
          sawEndOfTrack = true;
        }
      } else if ((status & 0xf0) === 0x90 || (status & 0xf0) === 0x80) {
        const note = bytes[p++];
        const vel = bytes[p++];
        events.push({ absTick, kind: 'channel', status, note, vel });
      } else {
        throw new Error(`Unexpected MIDI status byte: 0x${status.toString(16)}`);
      }
    }
    assert.ok(sawEndOfTrack, 'Every MTrk must end with FF 2F 00');
    tracks.push({ events, byteLength: trkLen });
    offset = end;
  }

  assert.equal(tracks.length, numTracks);
  return { format, numTracks, division, tracks };
}

test('CODON_AMINO_ACIDS maps all 64 triplets and STOP_CODONS is exact', () => {
  assert.equal(Object.keys(CODON_AMINO_ACIDS).length, 64);
  for (const a of BASES) {
    for (const b of BASES) {
      for (const c of BASES) {
        const codon = `${a}${b}${c}`;
        assert.equal(typeof CODON_AMINO_ACIDS[codon], 'string');
        assert.ok(CODON_AMINO_ACIDS[codon].length >= 3);
      }
    }
  }
  assert.equal(CODON_AMINO_ACIDS.ATG, 'Met');
  assert.equal(CODON_AMINO_ACIDS.TTT, 'Phe');
  assert.equal(CODON_AMINO_ACIDS.TGG, 'Trp');
  assert.equal(CODON_AMINO_ACIDS.TAA, 'STOP');
  assert.equal(CODON_AMINO_ACIDS.TAG, 'STOP');
  assert.equal(CODON_AMINO_ACIDS.TGA, 'STOP');
  assert.deepEqual(STOP_CODONS, new Set(['TAA', 'TAG', 'TGA']));
});

test('codonToDecimal, decimalToCodon, and Watson-Crick complements', () => {
  assert.equal(codonToDecimal('AAA'), 0);
  assert.equal(codonToDecimal('ATG'), 14);
  assert.equal(codonToDecimal('TAC'), 49);
  assert.equal(codonToDecimal('TTT'), 63);

  assert.equal(getComplementBase('A'), 'T');
  assert.equal(getComplementBase('T'), 'A');
  assert.equal(getComplementBase('C'), 'G');
  assert.equal(getComplementBase('G'), 'C');

  assert.equal(getComplementCodon('ATG'), 'TAC');
  assert.equal(codonToDecimal(getComplementCodon('ATG')), 63 - 14);
  assert.equal(codonToDecimal('TAC'), 49);

  for (let v = 0; v < 64; v++) {
    const codon = decimalToCodon(v);
    assert.equal(codon.length, 3);
    assert.equal(codonToDecimal(codon), v);
    const comp = getComplementCodon(codon);
    assert.equal(codonToDecimal(comp), 63 - v);
  }

  // Custom baseMap roundtrip
  const customMap = { A: 3, C: 2, G: 1, T: 0 };
  for (let v = 0; v < 64; v++) {
    const codon = decimalToCodon(v, customMap);
    assert.equal(codonToDecimal(codon, customMap), v);
  }

  const seq = 'ATGGCCATTGTAATGGGCCGCTGAAAGGGTGCCCGATAG';
  const rc = reverseComplement(seq);
  assert.equal(rc, 'CTATCGGGCACCCTTTCAGCGGCCCATTACAATGGCCAT');
  assert.equal(reverseComplement(rc), seq);
});

test('quantizeToScale supports 12-TET and microtonal scales (justMajor, bohlenPierce)', () => {
  const rootMidi = 60; // C4
  const low = quantizeToScale(0, 'major', rootMidi, 0, 3);
  const high = quantizeToScale(63, 'major', rootMidi, 0, 3);
  assert.equal(low.midi, 60);
  assert.equal(low.noteName, 'C4');
  assert.equal(low.degree, 0);
  assert.ok(high.midi > low.midi);
  assert.ok(Math.abs(low.freqHz - midiToFreq(60)) < 1e-6);

  // Just intonation major: 3rd degree (index 2) is 386.31 cents, not 400 cents ET
  // With octaveSpan = 1, n = 7 degrees, step 2 corresponds to val = round(2 * 63 / 6) = 21
  const jiThird = quantizeToScale(21, 'justMajor', 60, 0, 1);
  assert.equal(jiThird.degree, 2);
  const expectedJiThirdFreq = midiToFreq(60) * Math.pow(2, 386.31 / 1200);
  assert.ok(Math.abs(jiThird.freqHz - expectedJiThirdFreq) < 1e-4);
  assert.ok(Math.abs(jiThird.freqHz - midiToFreq(64)) > 1.0); // ~2.06 Hz flatter than ET E4

  // Bohlen-Pierce: period is tritave (3:1 = 1901.955 cents), step 1 is 292.61 cents
  const bpRoot = quantizeToScale(0, 'bohlenPierce', 48, 0, 1);
  const bpTritave = quantizeToScale(0, 'bohlenPierce', 48, 1, 1);
  assert.ok(Math.abs(bpTritave.freqHz / bpRoot.freqHz - 3.0) < 0.001);

  // Step 1 with octaveSpan = 1 (9 degrees -> val = round(1 * 63 / 8) = 8)
  const bpStep1 = quantizeToScale(8, 'bohlenPierce', 48, 0, 1);
  assert.equal(bpStep1.degree, 1);
  const expectedBp1 = midiToFreq(48) * Math.pow(2, 292.61 / 1200);
  assert.ok(Math.abs(bpStep1.freqHz - expectedBp1) < 1e-4);
});

test('evaluateEventWindow covers all 9 polyMode entries and field contracts', () => {
  const seq = 'ATGGCTAGCTACCCCGGGTTTCAGATG';
  const algo = {
    baseMap: { A: 0, C: 1, G: 2, T: 3 },
    velMin: 30,
    velMax: 120,
    stopCodonMode: 'ignore',
  };
  const transport = {
    bpm: 120,
    rootMidi: 50,
    scaleId: 'dorian',
    octaveSpan: 3,
  };

  for (const mode of POLY_MODES) {
    const track = {
      id: 2,
      loopStart: 0,
      loopEnd: seq.length,
      stepDiv: '1/8',
      durationPct: 100,
      octave: 0,
      stride: 3,
      polyMode: mode,
      canonDelay: 2,
      canonInterval: 4,
    };
    const priorMem = [
      { midi: 52, freqHz: midiToFreq(52), noteName: 'E3', pitchClass: 'E', codon: 'ACC', dec: 5, aa: 'Thr' },
      { midi: 55, freqHz: midiToFreq(55), noteName: 'G3', pitchClass: 'G', codon: 'AGG', dec: 10, aa: 'Arg' },
    ];
    const priorCopy = priorMem.map((m) => ({ ...m }));

    const res = evaluateEventWindow(seq, 0, track, algo, transport, priorMem);
    assert.ok(res.primary);
    assert.equal(res.windowCodons.length, 3);
    assert.ok(res.modValue >= 0 && res.modValue <= 1);
    assert.equal(res.nextBaseIndex, 3);
    assert.equal(res.wrapped, false);
    assert.ok(Array.isArray(res.nextMemory));
    assert.equal(res.nextMemory.length, 3);
    // Input memory must not be mutated
    assert.deepEqual(priorMem, priorCopy);

    for (const ev of res.events) {
      for (const key of ALL_EVENT_KEYS) {
        assert.ok(Object.prototype.hasOwnProperty.call(ev, key), `mode=${mode} missing key=${key}`);
      }
      assert.equal(ev.trackId, 2);
      assert.ok(ev.midi >= 0 && ev.midi <= 127);
      assert.ok(ev.freqHz > 0);
      assert.ok(ev.velocity >= 1 && ev.velocity <= 127);
      assert.ok(ev.durationSec > 0);
      assert.ok(ev.delaySec >= 0);
    }

    if (mode === 'mono') {
      assert.equal(res.events.length, 1);
    } else if (mode === 'sustain') {
      assert.equal(res.events.length, 1);
      assert.equal(res.events[0].sustain, true);
    } else if (mode === 'matrix') {
      assert.equal(res.events.length, 3);
      assert.ok(res.events[1].midi > res.events[0].midi);
      assert.ok(res.events[2].midi > res.events[1].midi);
      // ATG digits: [0, 3, 2] -> degrees d, d+4, d+7 in dorian
      const d0 = res.primary.midi;
      assert.equal(d0, res.events[0].midi);
    } else if (mode === 'canon') {
      assert.equal(res.events.length, 2);
      const stepSec = STEP_BEATS['1/8'] * (60 / 120);
      assert.ok(Math.abs(res.events[1].delaySec - 2 * stepSec) < 1e-6);
      assert.equal(res.events[1].isEcho, true);
      assert.ok(res.events[1].midi > res.events[0].midi);
    } else if (mode === 'complement') {
      assert.equal(res.events.length, 2);
      assert.equal(res.events[0].codon, 'ATG');
      assert.equal(res.events[0].dec, 14);
      assert.equal(res.events[1].codon, 'TAC');
      assert.equal(res.events[1].dec, 49);
      assert.equal(res.events[1].isComplement, true);
    } else if (mode === 'replica') {
      assert.equal(res.events.length, 2);
      assert.ok(Math.abs(res.events[1].delaySec - 0.018) < 1e-6);
      assert.ok(Math.abs(res.events[0].panOffset + res.events[1].panOffset) < 1e-6);
      assert.notEqual(res.events[0].panOffset, 0);
      assert.equal(res.events[1].midi - res.events[0].midi, 12); // ATG=14 (even) -> octave twin
    } else if (mode === 'memory') {
      assert.equal(res.events.length, 3); // primary + 2 prior memory notes
      assert.equal(res.events[1].midi, 52);
      assert.equal(res.events[2].midi, 55);
      assert.equal(res.events[1].isEcho, true);
      const expectedEchoVel = Math.max(1, Math.round(res.primary.velocity * 0.55));
      assert.equal(res.events[1].velocity, expectedEchoVel);
      assert.equal(res.events[2].velocity, expectedEchoVel);
    } else if (mode === 'arpeggio') {
      assert.equal(res.events.length, 3);
      assert.equal(res.events[0].delaySec, 0);
      assert.ok(res.events[1].delaySec > 0);
      assert.ok(res.events[2].delaySec > res.events[1].delaySec);
      assert.equal(res.events[0].codon, 'ATG');
      assert.equal(res.events[1].codon, 'GCT');
      assert.equal(res.events[2].codon, 'AGC');
    } else if (mode === 'constellation') {
      assert.equal(res.events.length, 3);
      assert.equal(res.events[0].midi + 12, res.events[1].midi);
      assert.equal(res.events[2].midi - 12, res.events[1].midi);
      assert.deepEqual(
        res.events.map((e) => e.panOffset),
        [-0.65, 0, 0.65],
      );
      for (const e of res.events) {
        assert.ok(e.delaySec >= 0 && e.delaySec <= 0.045 + 1e-9);
      }
    }
  }

  // Test memory FIFO cap at 3
  const mem4 = evaluateEventWindow(
    seq,
    0,
    { id: 0, loopStart: 0, loopEnd: seq.length, polyMode: 'memory' },
    algo,
    transport,
    [50, 52, 55, 57],
  );
  assert.equal(mem4.events.length, 4); // primary + max 3 FIFO echoes
  assert.deepEqual(
    mem4.events.slice(1).map((e) => e.midi),
    [52, 55, 57],
  );
  assert.equal(mem4.nextMemory.length, 3);
  assert.equal(mem4.nextMemory[2].midi, mem4.primary.midi);
});

test('evaluateEventWindow wraps cleanly and handles stop codons in all modes', () => {
  const seq = 'TAAGCCATG';
  const baseTrack = { id: 1, loopStart: 0, loopEnd: 9, stepDiv: '1/4', stride: 3, polyMode: 'mono', octave: 0 };
  const transport = { bpm: 120, rootMidi: 50, scaleId: 'major', octaveSpan: 3 };

  const ignoreRes = evaluateEventWindow(seq, 0, baseTrack, { stopCodonMode: 'ignore' }, transport);
  assert.equal(ignoreRes.stopAction, 'none');
  assert.equal(ignoreRes.events.length, 1);
  assert.equal(ignoreRes.events[0].isStop, true);

  const restRes = evaluateEventWindow(seq, 0, baseTrack, { stopCodonMode: 'rest' }, transport);
  assert.equal(restRes.stopAction, 'rest');
  assert.equal(restRes.events.length, 0);
  assert.equal(restRes.primary.velocity, 0);
  assert.equal(restRes.primary.isStop, true);

  const resetRes = evaluateEventWindow(seq, 0, baseTrack, { stopCodonMode: 'reset' }, transport);
  assert.equal(resetRes.stopAction, 'reset');
  assert.equal(resetRes.nextBaseIndex, 0);
  assert.equal(resetRes.wrapped, true);
  assert.equal(resetRes.events.length, 1);

  const octRes = evaluateEventWindow(seq, 0, baseTrack, { stopCodonMode: 'octave' }, transport);
  assert.equal(octRes.stopAction, 'octave');
  assert.equal(octRes.events[0].midi - ignoreRes.events[0].midi, 12);

  // Wrapping at end of loop window
  const wrapRes = evaluateEventWindow(seq, 6, baseTrack, { stopCodonMode: 'ignore' }, transport);
  assert.equal(wrapRes.wrapped, true);
  assert.equal(wrapRes.nextBaseIndex, 0);
  assert.deepEqual(
    wrapRes.windowCodons.map((c) => c.codon),
    ['ATG', 'TAA', 'GCC'],
  );

  // Matrix chord digits check: ATG (0,3,2) in major scale, octaveSpan=3 (21 deg)
  const matrixTrack = { ...baseTrack, polyMode: 'matrix' };
  const matRes = evaluateEventWindow('ATGAAAAAA', 0, matrixTrack, { stopCodonMode: 'ignore' }, transport);
  assert.equal(matRes.events.length, 3);
  const scale = SCALES.major;
  const totalDeg = scale.intervals.length * 3;
  const baseStep = Math.round((14 / 63) * (totalDeg - 1));
  const expectedMidi = (step) =>
    50 + Math.floor(step / scale.intervals.length) * 12 + scale.intervals[step % scale.intervals.length];
  assert.equal(matRes.events[0].midi, expectedMidi(baseStep));
  assert.equal(matRes.events[1].midi, expectedMidi(baseStep + 3 + 1));
  assert.equal(matRes.events[2].midi, expectedMidi(baseStep + 3 + 2 + 2));

  // Empty sequence edge case
  const emptyRes = evaluateEventWindow('', 0, baseTrack, {}, transport);
  assert.equal(emptyRes.primary, null);
  assert.equal(emptyRes.events.length, 0);
});

test('mutateSequence handles snp, complement, reverseComplement, frameshift, and revert', () => {
  const wt = 'ATGGCCATTGTA';

  // Deterministic SNP transition (A -> G with low rng)
  const snp = mutateSequence(wt, 'snp', { index: 0, rng: () => 0.1, transitionBias: 0.8 });
  assert.equal(snp.index, 0);
  assert.equal(snp.fromBase, 'A');
  assert.equal(snp.toBase, 'G');
  assert.equal(snp.fromCodon, 'ATG');
  assert.equal(snp.toCodon, 'GTG');
  assert.equal(snp.sequence, 'GTGGCCATTGTA');

  // Deterministic SNP transversion (A -> C or T when rng >= transitionBias)
  const tv = mutateSequence(wt, 'snp', { index: 0, rng: () => 0.9, transitionBias: 0.65 });
  assert.ok(tv.toBase === 'C' || tv.toBase === 'T');

  const comp = mutateSequence(wt, 'complement');
  assert.equal(comp.sequence, 'TACCGGTAACAT');

  const rc = mutateSequence(wt, 'reverseComplement');
  assert.equal(rc.sequence, reverseComplement(wt));

  const fs = mutateSequence(wt, 'frameshift');
  assert.equal(fs.sequence, 'TGGCCATTGTAA');
  assert.equal(fs.sequence.length, wt.length);

  const rev = mutateSequence(snp.sequence, 'revert', { wildType: wt });
  assert.equal(rev.sequence, wt);
  assert.equal(rev.index, 0);
  assert.equal(rev.fromBase, 'G');
  assert.equal(rev.toBase, 'A');
});

test('buildMidiFile produces valid SMF Type 1 with tempo track, gene tracks, and End of Track', () => {
  const state = createInitialState();
  state.transport.bpm = 120;
  state.tracks[0].enabled = true;
  state.tracks[0].gene = 'CFTR';
  state.tracks[0].sequence = 'ATGGCTAGCTACCCCGGGTTTCAGATG';
  state.tracks[0].loopEnd = state.tracks[0].sequence.length;
  state.tracks[0].polyMode = 'matrix';
  state.tracks[0].stepDiv = '1/4';

  state.tracks[1].enabled = true;
  state.tracks[1].gene = 'HBB';
  state.tracks[1].sequence = 'ATGTTTGCTTAAGGGCCCTGA';
  state.tracks[1].loopEnd = state.tracks[1].sequence.length;
  state.tracks[1].polyMode = 'canon';
  state.tracks[1].stepDiv = '1/2';

  // Enabled but empty track should be skipped
  state.tracks[2].enabled = true;
  state.tracks[2].sequence = '';

  const midiBytes = buildMidiFile({ state, bars: 2, bpm: 120 });
  assert.ok(midiBytes instanceof Uint8Array);

  const smf = parseSmf(midiBytes);
  assert.equal(smf.format, 1);
  assert.equal(smf.numTracks, 3); // tempo + CFTR + HBB
  assert.equal(smf.division, 480);

  // Tempo track check: 120 BPM => 500,000 us/quarter = 0x07A120
  const tempoEvent = smf.tracks[0].events.find((e) => e.kind === 'meta' && e.metaType === 0x51);
  assert.ok(tempoEvent);
  const mpq = (tempoEvent.payload[0] << 16) | (tempoEvent.payload[1] << 8) | tempoEvent.payload[2];
  assert.equal(mpq, 500000);

  // Track 1 name + balanced Note On/Off
  const trk1Name = smf.tracks[1].events.find((e) => e.kind === 'meta' && e.metaType === 0x03);
  assert.equal(new TextDecoder().decode(trk1Name.payload), 'CFTR');
  const noteOns1 = smf.tracks[1].events.filter((e) => e.kind === 'channel' && (e.status & 0xf0) === 0x90);
  const noteOffs1 = smf.tracks[1].events.filter((e) => e.kind === 'channel' && (e.status & 0xf0) === 0x80);
  assert.equal(noteOns1.length, noteOffs1.length);
  assert.equal(noteOns1.length, 24); // 2 bars * 4 quarter notes * 3 matrix chord notes

  const maxTicks = 2 * 4 * 480;
  for (const ev of [...noteOns1, ...noteOffs1]) {
    assert.ok(ev.absTick >= 0 && ev.absTick <= maxTicks);
    assert.ok(ev.note >= 0 && ev.note <= 127);
  }

  // Track 2 name + non-empty note events
  const trk2Name = smf.tracks[2].events.find((e) => e.kind === 'meta' && e.metaType === 0x03);
  assert.equal(new TextDecoder().decode(trk2Name.payload), 'HBB');
  const noteOns2 = smf.tracks[2].events.filter((e) => e.kind === 'channel' && (e.status & 0xf0) === 0x90);
  const noteOffs2 = smf.tracks[2].events.filter((e) => e.kind === 'channel' && (e.status & 0xf0) === 0x80);
  assert.equal(noteOns2.length, noteOffs2.length);
  assert.ok(noteOns2.length > 0);

  // State with zero enabled non-empty tracks still yields valid 1-track SMF Type 1
  const emptyState = createInitialState();
  const emptySmf = parseSmf(buildMidiFile({ state: emptyState, bars: 1 }));
  assert.equal(emptySmf.format, 1);
  assert.equal(emptySmf.numTracks, 1);

  // In Node without DOM, downloadMidi returns false cleanly
  assert.equal(downloadMidi(midiBytes), false);
});
