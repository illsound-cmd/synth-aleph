// Pure ES module WAV encoder, resampler, bit-depth quantizer, peak extractor, and download helper for SYNTHא

import { EXPORT_PROFILES } from './contracts.js';

function resolveProfile(profile, fallbackRate = 48000) {
  if (typeof profile === 'string') {
    return EXPORT_PROFILES[profile] || EXPORT_PROFILES.studio24_48;
  }
  if (profile && typeof profile === 'object') {
    const bitDepth = normalizeBitDepth(profile.bitDepth ?? 16);
    return {
      id: profile.id || `custom${bitDepth}_${profile.sampleRate || fallbackRate}`,
      sampleRate: Math.max(4000, Math.round(Number(profile.sampleRate) || fallbackRate)),
      bitDepth,
      quantBits: Math.max(2, Math.min(32, Math.round(Number(profile.quantBits) || bitDepth))),
      dither: Boolean(profile.dither),
    };
  }
  return EXPORT_PROFILES.studio24_48;
}

function normalizeBitDepth(bitDepth) {
  const b = Math.round(Number(bitDepth));
  if (b === 8 || b === 16 || b === 24) return b;
  return 16;
}

function clampUnit(value) {
  if (!Number.isFinite(value)) return 0;
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

/**
 * Linearly resample a mono Float32/array-like signal from srcRate to dstRate.
 * Returns a fresh Float32Array; identical rates return a clean copy.
 */
export function resampleLinear(samples, srcRate, dstRate) {
  if (!samples || samples.length === 0) {
    return new Float32Array(0);
  }

  const len = samples.length;
  const sRate = Number(srcRate);
  const dRate = Number(dstRate);

  if (!(sRate > 0) || !(dRate > 0) || sRate === dRate) {
    const copy = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      copy[i] = Number.isFinite(samples[i]) ? samples[i] : 0;
    }
    return copy;
  }

  const outLen = Math.max(1, Math.round(len * (dRate / sRate)));
  const out = new Float32Array(outLen);

  if (len === 1) {
    const val = Number.isFinite(samples[0]) ? samples[0] : 0;
    out.fill(val);
    return out;
  }

  const ratio = sRate / dRate;
  const maxIdx = len - 1;

  for (let i = 0; i < outLen; i += 1) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    if (i0 >= maxIdx) {
      out[i] = Number.isFinite(samples[maxIdx]) ? samples[maxIdx] : 0;
      continue;
    }
    const frac = pos - i0;
    const a = Number.isFinite(samples[i0]) ? samples[i0] : 0;
    const b = Number.isFinite(samples[i0 + 1]) ? samples[i0 + 1] : 0;
    out[i] = a + (b - a) * frac;
  }

  return out;
}

/**
 * Clamp samples to [-1, 1] and quantize to quantBits (e.g. 8, 12, 16, 24).
 * Optional TPDF dither reduces quantization distortion on 12-bit/8-bit exports.
 */
export function applyBitQuantize(samples, quantBits, dither = false) {
  if (!samples || samples.length === 0) {
    return new Float32Array(0);
  }

  const bits = Math.max(2, Math.min(32, Math.round(Number(quantBits) || 16)));
  const halfLevels = Math.pow(2, bits - 1) - 1;
  const invHalf = 1 / halfLevels;
  const out = new Float32Array(samples.length);

  for (let i = 0; i < samples.length; i += 1) {
    let s = clampUnit(samples[i]);
    if (dither) {
      // Triangular PDF dither spanning [-1 LSB, +1 LSB]
      s += (Math.random() - Math.random()) * invHalf;
    }
    const q = Math.round(clampUnit(s) * halfLevels) * invHalf;
    out[i] = clampUnit(q);
  }

  return out;
}

/**
 * Encode stereo Float32 buffers into a standard 44-byte header RIFF/WAVE PCM ArrayBuffer.
 */
export function encodeWav(leftFloat32, rightFloat32, srcRate, profile) {
  const safeSrcRate = Math.max(1, Number(srcRate) || 48000);
  const resolved = resolveProfile(profile, safeSrcRate);

  const srcLeft = leftFloat32 || new Float32Array(0);
  const srcRight = rightFloat32 || srcLeft;
  const srcLen = Math.max(srcLeft.length, srcRight.length);

  let normLeft = srcLeft;
  let normRight = srcRight;
  if (srcLeft.length !== srcLen || srcRight.length !== srcLen) {
    normLeft = new Float32Array(srcLen);
    normRight = new Float32Array(srcLen);
    normLeft.set(srcLeft.subarray ? srcLeft.subarray(0, srcLen) : srcLeft.slice(0, srcLen));
    normRight.set(srcRight.subarray ? srcRight.subarray(0, srcLen) : srcRight.slice(0, srcLen));
  }

  const resampledL = resampleLinear(normLeft, safeSrcRate, resolved.sampleRate);
  const resampledR = resampleLinear(normRight, safeSrcRate, resolved.sampleRate);
  const quantL = applyBitQuantize(resampledL, resolved.quantBits, resolved.dither);
  const quantR = applyBitQuantize(resampledR, resolved.quantBits, resolved.dither);

  const frameCount = Math.min(quantL.length, quantR.length);
  const numChannels = 2;
  const bitDepth = normalizeBitDepth(resolved.bitDepth);
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = resolved.sampleRate * blockAlign;
  const dataSize = frameCount * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM audio format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, resolved.sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;

  if (bitDepth === 8) {
    for (let i = 0; i < frameCount; i += 1) {
      view.setUint8(offset, floatToUint8(quantL[i]));
      view.setUint8(offset + 1, floatToUint8(quantR[i]));
      offset += 2;
    }
  } else if (bitDepth === 16) {
    for (let i = 0; i < frameCount; i += 1) {
      view.setInt16(offset, floatToInt16(quantL[i]), true);
      view.setInt16(offset + 2, floatToInt16(quantR[i]), true);
      offset += 4;
    }
  } else {
    // 24-bit signed little-endian two's complement
    for (let i = 0; i < frameCount; i += 1) {
      writeInt24LE(bytes, offset, floatToInt24(quantL[i]));
      writeInt24LE(bytes, offset + 3, floatToInt24(quantR[i]));
      offset += 6;
    }
  }

  return buffer;
}

function writeAscii(view, offset, str) {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function floatToUint8(sample) {
  const s = clampUnit(sample);
  const v = s < 0 ? Math.round(128 + s * 128) : Math.round(128 + s * 127);
  return Math.max(0, Math.min(255, v));
}

function floatToInt16(sample) {
  const s = clampUnit(sample);
  const v = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  return Math.max(-32768, Math.min(32767, v));
}

function floatToInt24(sample) {
  const s = clampUnit(sample);
  const v = s < 0 ? Math.round(s * 8388608) : Math.round(s * 8388607);
  return Math.max(-8388608, Math.min(8388607, v));
}

function writeInt24LE(bytes, offset, int24) {
  const u = int24 < 0 ? int24 + 0x1000000 : int24;
  bytes[offset] = u & 0xff;
  bytes[offset + 1] = (u >> 8) & 0xff;
  bytes[offset + 2] = (u >> 16) & 0xff;
}

/**
 * Downsample stereo buffers into numBins normalized max-abs peak values in [0, 1].
 */
export function computePeaks(left, right, numBins = 240) {
  const bins = Math.max(1, Math.floor(Number(numBins) || 240));
  const peaks = new Float32Array(bins);
  const l = left || new Float32Array(0);
  const r = right || l;
  const len = Math.max(l.length, r.length);

  if (len === 0) return peaks;

  for (let b = 0; b < bins; b += 1) {
    const start = Math.floor((b * len) / bins);
    let end = Math.floor(((b + 1) * len) / bins);
    if (end <= start) end = Math.min(len, start + 1);

    let maxAbs = 0;
    for (let i = start; i < end; i += 1) {
      const lv = i < l.length && Number.isFinite(l[i]) ? Math.abs(l[i]) : 0;
      const rv = i < r.length && Number.isFinite(r[i]) ? Math.abs(r[i]) : 0;
      if (lv > maxAbs) maxAbs = lv;
      if (rv > maxAbs) maxAbs = rv;
    }
    peaks[b] = maxAbs > 1 ? 1 : maxAbs;
  }

  return peaks;
}

/**
 * Trigger a browser download for a WAV ArrayBuffer. Safe no-op returning false outside DOM environments.
 */
export function downloadWav(arrayBuffer, filename = 'synth-aleph.wav') {
  if (typeof Blob === 'undefined' || typeof document === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  if (!arrayBuffer) return false;

  const blob = new Blob([arrayBuffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'synth-aleph.wav';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore revoke errors on torn-down pages
    }
  }, 1500);

  return true;
}
