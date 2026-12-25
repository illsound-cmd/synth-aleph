import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, EXPORT_PROFILES } from '../src/contracts.js';
import {
  applyBitQuantize,
  computePeaks,
  downloadWav,
  encodeWav,
  resampleLinear,
} from '../src/wavExport.js';
import { MultitrackRecorder } from '../src/recorder.js';

function readFourCC(bytes, offset) {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

function makeSine(sampleRate, durationSec, freqHz = 440, amplitude = 0.8) {
  const len = Math.round(sampleRate * durationSec);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

function countDistinct(arr) {
  const set = new Set();
  for (let i = 0; i < arr.length; i += 1) {
    set.add(arr[i]);
  }
  return set.size;
}

test('all 5 EXPORT_PROFILES encode valid RIFF/WAVE PCM headers and exact data sizes', () => {
  const srcRate = 48000;
  const durationSec = 0.25;
  const left = makeSine(srcRate, durationSec, 440, 0.75);
  const right = makeSine(srcRate, durationSec, 660, 0.65);

  const expectedProfiles = [
    'studio24_48',
    'cd16_44',
    'tracker16_22',
    'lofi12_16',
    'retro8_22',
  ];

  for (const profileId of expectedProfiles) {
    const profile = EXPORT_PROFILES[profileId];
    assert.ok(profile, `missing profile ${profileId}`);

    const buf = encodeWav(left, right, srcRate, profileId);
    assert.ok(buf instanceof ArrayBuffer);

    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);
    const expectedFrames = Math.round(left.length * (profile.sampleRate / srcRate));
    const channels = 2;
    const blockAlign = channels * (profile.bitDepth / 8);
    const byteRate = profile.sampleRate * blockAlign;
    const expectedDataSize = expectedFrames * blockAlign;

    // Header magic bytes
    assert.equal(readFourCC(bytes, 0), 'RIFF', `${profileId}: RIFF magic`);
    assert.equal(view.getUint32(4, true), 36 + expectedDataSize, `${profileId}: RIFF chunk size`);
    assert.equal(readFourCC(bytes, 8), 'WAVE', `${profileId}: WAVE magic`);
    assert.equal(readFourCC(bytes, 12), 'fmt ', `${profileId}: fmt chunk magic`);
    assert.equal(view.getUint32(16, true), 16, `${profileId}: PCM fmt chunk length`);
    assert.equal(view.getUint16(20, true), 1, `${profileId}: PCM audio format`);
    assert.equal(view.getUint16(22, true), channels, `${profileId}: channel count`);
    assert.equal(view.getUint32(24, true), profile.sampleRate, `${profileId}: sample rate`);
    assert.equal(view.getUint32(28, true), byteRate, `${profileId}: byte rate`);
    assert.equal(view.getUint16(32, true), blockAlign, `${profileId}: block align`);
    assert.equal(view.getUint16(34, true), profile.bitDepth, `${profileId}: bit depth`);
    assert.equal(readFourCC(bytes, 36), 'data', `${profileId}: data chunk magic`);
    assert.equal(view.getUint32(40, true), expectedDataSize, `${profileId}: data size`);
    assert.equal(buf.byteLength, 44 + expectedDataSize, `${profileId}: total byteLength`);

    // Also verify passing the profile object directly matches the string lookup
    const bufFromObj = encodeWav(left, right, srcRate, profile);
    assert.equal(bufFromObj.byteLength, buf.byteLength, `${profileId}: obj profile size`);
  }
});

test('encodeWav writes exact sample encodings for 8-bit unsigned, 16-bit signed LE, and 24-bit signed LE', () => {
  const left = new Float32Array([-1, 0, 1]);
  const right = new Float32Array([1, 0, -1]);

  // 8-bit unsigned 0..255
  const wav8 = new DataView(encodeWav(left, right, 22050, EXPORT_PROFILES.retro8_22));
  assert.equal(wav8.getUint8(44), 0); // -1
  assert.equal(wav8.getUint8(45), 255); // +1
  assert.equal(wav8.getUint8(46), 128); // 0
  assert.equal(wav8.getUint8(47), 128); // 0
  assert.equal(wav8.getUint8(48), 255); // +1
  assert.equal(wav8.getUint8(49), 0); // -1

  // 16-bit signed LE
  const wav16 = new DataView(encodeWav(left, right, 44100, EXPORT_PROFILES.cd16_44));
  assert.equal(wav16.getInt16(44, true), -32768);
  assert.equal(wav16.getInt16(46, true), 32767);
  assert.equal(wav16.getInt16(48, true), 0);
  assert.equal(wav16.getInt16(50, true), 0);
  assert.equal(wav16.getInt16(52, true), 32767);
  assert.equal(wav16.getInt16(54, true), -32768);

  // 24-bit signed LE
  const wav24 = new Uint8Array(encodeWav(left, right, 48000, EXPORT_PROFILES.studio24_48));
  const readInt24LE = (off) => {
    let val = wav24[off] | (wav24[off + 1] << 8) | (wav24[off + 2] << 16);
    if (val & 0x800000) val |= ~0xffffff;
    return val;
  };
  assert.equal(readInt24LE(44), -8388608);
  assert.equal(readInt24LE(47), 8388607);
  assert.equal(readInt24LE(50), 0);
  assert.equal(readInt24LE(53), 0);
  assert.equal(readInt24LE(56), 8388607);
  assert.equal(readInt24LE(59), -8388608);
});

test('resampleLinear handles identical, downsampled, upsampled, and empty signals accurately', () => {
  assert.equal(resampleLinear(new Float32Array(0), 48000, 44100).length, 0);

  const src = new Float32Array([0, 0.25, 0.5, 0.75, 1.0]);
  const same = resampleLinear(src, 48000, 48000);
  assert.ok(same instanceof Float32Array);
  assert.notEqual(same, src, 'should return a fresh copy for identical rates');
  assert.deepEqual(Array.from(same), Array.from(src));

  const sine48 = makeSine(48000, 1.0, 440, 0.9);
  assert.equal(resampleLinear(sine48, 48000, 44100).length, 44100);
  assert.equal(resampleLinear(sine48, 48000, 22050).length, 22050);
  assert.equal(resampleLinear(sine48, 48000, 16000).length, 16000);

  // Upsample linear ramp [0, 1] 2x and verify midpoint interpolation
  const ramp = new Float32Array([0, 1]);
  const up = resampleLinear(ramp, 2, 4);
  assert.equal(up.length, 4);
  assert.ok(Math.abs(up[0] - 0) < 1e-6);
  assert.ok(Math.abs(up[1] - 0.5) < 1e-6);
  assert.ok(Math.abs(up[2] - 1.0) < 1e-6);
  assert.ok(Math.abs(up[3] - 1.0) < 1e-6);
});

test('applyBitQuantize clamps [-1, 1] and reduces step count for 8-bit and 12-bit', () => {
  // Smooth ramp of 20000 values spanning [-1.25, 1.25]
  const n = 20000;
  const ramp = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    ramp[i] = -1.25 + (2.5 * i) / (n - 1);
  }

  const q8 = applyBitQuantize(ramp, 8, false);
  const q12 = applyBitQuantize(ramp, 12, false);
  const q16 = applyBitQuantize(ramp, 16, false);

  // Strict clamp
  for (let i = 0; i < n; i += 1) {
    assert.ok(q8[i] >= -1 && q8[i] <= 1);
    assert.ok(q12[i] >= -1 && q12[i] <= 1);
  }

  const d8 = countDistinct(q8);
  const d12 = countDistinct(q12);
  const d16 = countDistinct(q16);

  // 8-bit has at most 255 levels (-127..+127), 12-bit has at most 4095 (-2047..+2047)
  assert.equal(d8, 255, `expected 255 distinct 8-bit levels, got ${d8}`);
  assert.equal(d12, 4095, `expected 4095 distinct 12-bit levels, got ${d12}`);
  assert.ok(d8 < d12 && d12 < d16, 'higher bit depths must preserve strictly more levels');

  // Step-size check for 8-bit and 12-bit
  const q8Sorted = Array.from(new Set(q8)).sort((a, b) => a - b);
  const minStep8 = q8Sorted[1] - q8Sorted[0];
  assert.ok(Math.abs(minStep8 - 1 / 127) < 1e-5, `8-bit step mismatch: ${minStep8}`);

  const q12Sorted = Array.from(new Set(q12)).sort((a, b) => a - b);
  const minStep12 = q12Sorted[1] - q12Sorted[0];
  assert.ok(Math.abs(minStep12 - 1 / 2047) < 1e-5, `12-bit step mismatch: ${minStep12}`);

  // Optional TPDF dither stays clamped and remains valid float32
  const q12Dither = applyBitQuantize(ramp, 12, true);
  assert.equal(q12Dither.length, n);
  for (let i = 0; i < n; i += 1) {
    assert.ok(Number.isFinite(q12Dither[i]) && q12Dither[i] >= -1 && q12Dither[i] <= 1);
  }
});

test('computePeaks returns normalized [0, 1] Float32Array peaks of requested length', () => {
  const empty = computePeaks(new Float32Array(0), new Float32Array(0), 64);
  assert.equal(empty.length, 64);
  assert.ok(empty.every((v) => v === 0));

  const left = new Float32Array(480);
  const right = new Float32Array(480);
  // Burst at start (0.5) and overload near end (1.8 -> clamped to 1)
  left.fill(0.5, 0, 20);
  right.fill(-1.8, 460, 480);

  const peaks = computePeaks(left, right, 240);
  assert.ok(peaks instanceof Float32Array);
  assert.equal(peaks.length, 240);
  for (let i = 0; i < peaks.length; i += 1) {
    assert.ok(peaks[i] >= 0 && peaks[i] <= 1, `bin ${i} out of range: ${peaks[i]}`);
  }
  assert.ok(Math.abs(peaks[0] - 0.5) < 1e-6);
  assert.equal(peaks[239], 1);
  assert.equal(peaks[100], 0);
});

test('downloadWav safely returns false outside DOM environments', () => {
  const buf = encodeWav(new Float32Array(16), new Float32Array(16), 22050, 'retro8_22');
  assert.equal(downloadWav(buf, 'test.wav'), false);
});

test('MultitrackRecorder imports WAV, edits non-destructively, mixes with pan/EQ/mute/solo, and exports stems', async () => {
  const state = createInitialState();
  const recorder = new MultitrackRecorder({ state, audioEngine: null });

  const sr = 22050;
  const sigL = makeSine(sr, 0.5, 220, 0.4);
  const sigR = makeSine(sr, 0.5, 330, 0.4);
  const wavBuf = encodeWav(sigL, sigR, sr, 'tracker16_22');

  const reg = await recorder.importAudioToTrack(0, wavBuf, 'test-stem.wav');
  assert.ok(reg);
  assert.equal(state.recorder.tracks[0].regions.length, 1);
  assert.equal(reg.name, 'test-stem');
  assert.equal(reg.sampleRate, 22050);
  assert.ok(Math.abs(reg.durationSec - 0.5) < 0.005);

  // Split at 0.25s
  const split = recorder.splitRegion(0, reg.id, 0.25);
  assert.ok(split);
  const [leftPart, rightPart] = split;
  assert.equal(state.recorder.tracks[0].regions.length, 2);
  assert.ok(Math.abs(leftPart.durationSec - 0.25) < 0.001);
  assert.ok(Math.abs(rightPart.offsetSec - 0.25) < 0.001);

  // Normalize right half without affecting left half buffer
  const origLeftPeak = Math.max(...leftPart.peaks);
  recorder.normalizeRegion(0, rightPart.id, 0.9);
  assert.ok(Math.abs(Math.max(...rightPart.peaks) - 0.9) < 0.02);
  assert.ok(Math.abs(Math.max(...leftPart.peaks) - origLeftPeak) < 0.01);

  // Trim left half non-destructively and set fades
  recorder.trimRegion(0, leftPart.id, 0.05, 0.15);
  assert.ok(Math.abs(leftPart.startSec - 0.05) < 0.001);
  assert.ok(Math.abs(leftPart.offsetSec - 0.05) < 0.001);
  recorder.setRegionFades(0, leftPart.id, 0.02, 0.03);
  assert.ok(Math.abs(leftPart.fadeInSec - 0.02) < 1e-6);

  // Copy, paste onto track 1, duplicate on track 1
  const clip = recorder.copyRegion(0, rightPart.id);
  assert.ok(clip);
  const pasted = recorder.pasteRegion(1, 0.1);
  assert.ok(pasted);
  const dup = recorder.duplicateRegion(1, pasted.id);
  assert.ok(dup);
  assert.equal(state.recorder.tracks[1].regions.length, 2);
  assert.ok(Math.abs(dup.startSec - (pasted.startSec + pasted.durationSec)) < 1e-6);

  // Mixdown respects solo/mute and produces valid stereo Float32 buffer
  state.recorder.tracks[0].eqLow = 3;
  state.recorder.tracks[0].pan = -0.5;
  state.recorder.tracks[1].mute = true;
  const mutedMix = recorder.renderMixdownBuffer(16000);
  assert.ok(mutedMix.left.length > 0);
  assert.equal(mutedMix.sampleRate, 16000);
  assert.ok(mutedMix.durationSec < 0.55);

  state.recorder.tracks[1].mute = false;
  state.recorder.tracks[1].solo = true;
  const soloMix = recorder.renderMixdownBuffer(16000);
  assert.ok(soloMix.durationSec >= 0.59, `solo track 1 extends to 0.6s, got ${soloMix.durationSec}`);

  // Master & stem exports return valid WAV ArrayBuffers
  const masterWav = recorder.exportMasterWav('lofi12_16');
  assert.equal(readFourCC(new Uint8Array(masterWav), 0), 'RIFF');
  const stemWav = recorder.exportTrackStemWav(0, 'retro8_22');
  assert.equal(readFourCC(new Uint8Array(stemWav), 0), 'RIFF');
  const allStems = recorder.exportAllActiveStems('tracker16_22');
  assert.equal(allStems.length, 2);

  // Delete and clear
  assert.equal(recorder.deleteRegion(1, dup.id), true);
  assert.equal(state.recorder.tracks[1].regions.length, 1);
  assert.equal(recorder.clearTrack(1), true);
  assert.equal(state.recorder.tracks[1].regions.length, 0);
});
