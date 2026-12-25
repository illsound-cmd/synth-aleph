// Standard MIDI File (SMF) Type 1 exporter for SYNTHא — zero external dependencies

import { STEP_BEATS } from './contracts.js';
import { evaluateEventWindow } from './phonosomic.js';

const PPQ = 480;
const END_OF_TRACK = [0x00, 0xff, 0x2f, 0x00];

const textEncoder = new TextEncoder();

function encodeUtf8(str) {
  return Array.from(textEncoder.encode(String(str || '')));
}

function uint16BE(val) {
  const v = Math.max(0, Math.min(0xffff, Math.floor(val)));
  return [(v >> 8) & 0xff, v & 0xff];
}

function uint32BE(val) {
  const v = Math.max(0, Math.floor(val)) >>> 0;
  return [(v >> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
}

function writeVarLen(value) {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>>= 7;
  while (v > 0) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.reverse();
  return bytes;
}

function makeChunk(tag, dataBytes) {
  const out = [];
  for (let i = 0; i < 4; i++) out.push(tag.charCodeAt(i));
  out.push(...uint32BE(dataBytes.length));
  out.push(...dataBytes);
  return out;
}

function makeMetaEvent(deltaTicks, metaType, payloadBytes) {
  return [
    ...writeVarLen(deltaTicks),
    0xff,
    metaType & 0xff,
    ...writeVarLen(payloadBytes.length),
    ...payloadBytes,
  ];
}

function sanitizeLen(seq) {
  if (typeof seq !== 'string') return 0;
  return seq.toUpperCase().replace(/U/g, 'T').replace(/[^ACGT]/g, '').length;
}

function buildTempoTrack(effectiveBpm) {
  const mpq = Math.max(1, Math.min(0xffffff, Math.round(60000000 / effectiveBpm)));
  const tempoBytes = [(mpq >> 16) & 0xff, (mpq >> 8) & 0xff, mpq & 0xff];
  const nameBytes = encodeUtf8('SYNTH-ALEPH Tempo');

  const data = [
    ...makeMetaEvent(0, 0x03, nameBytes),
    ...makeMetaEvent(0, 0x51, tempoBytes),
    ...makeMetaEvent(0, 0x58, [0x04, 0x02, 0x18, 0x08]), // 4/4 time signature
    ...END_OF_TRACK,
  ];

  return makeChunk('MTrk', data);
}

function buildGeneTrack(track, state, totalBeats, effectiveBpm) {
  const nameBytes = encodeUtf8(track.gene || `Track ${(track.id ?? 0) + 1}`);
  const data = [...makeMetaEvent(0, 0x03, nameBytes)];

  const channel = ((Number(track.midiChannel) || ((track.id ?? 0) + 1)) - 1) & 0x0f;
  const stepBeats = STEP_BEATS[track.stepDiv] ?? 0.5;
  const maxTicks = Math.max(1, Math.round(totalBeats * PPQ));
  const ticksPerSec = (PPQ * effectiveBpm) / 60;
  const transport = { ...(state?.transport || {}), bpm: effectiveBpm };
  const algoState = state?.algo || {};

  const midiEvents = [];
  let baseIndex = Number(track.loopStart) || 0;
  let memory = [];
  let stepBeat = 0;
  let guard = 0;
  const maxSteps = Math.ceil(totalBeats / Math.max(0.0625, stepBeats)) + 16;

  while (stepBeat < totalBeats - 1e-6 && guard < maxSteps) {
    const result = evaluateEventWindow(track.sequence, baseIndex, track, algoState, transport, memory);

    for (const ev of result.events) {
      if (!ev || ev.velocity <= 0) continue;
      const onTick = Math.round(stepBeat * PPQ + (ev.delaySec || 0) * ticksPerSec);
      if (onTick < 0 || onTick >= maxTicks) continue;

      const durTicks = Math.max(1, Math.round((ev.durationSec || 0.1) * ticksPerSec));
      const offTick = Math.min(maxTicks, Math.max(onTick + 1, onTick + durTicks));
      const note = Math.max(0, Math.min(127, Math.round(ev.midi)));
      const vel = Math.max(1, Math.min(127, Math.round(ev.velocity)));

      // Sort order ensures Note Off (0) precedes Note On (1) at identical ticks
      midiEvents.push({ tick: onTick, order: 1, bytes: [0x90 | channel, note, vel] });
      midiEvents.push({ tick: offTick, order: 0, bytes: [0x80 | channel, note, 0x00] });
    }

    memory = result.nextMemory;
    baseIndex = result.nextBaseIndex;
    stepBeat += stepBeats;
    guard++;
  }

  midiEvents.sort((a, b) => (a.tick - b.tick) || (a.order - b.order) || (a.bytes[1] - b.bytes[1]));

  let lastTick = 0;
  for (const ev of midiEvents) {
    const delta = Math.max(0, ev.tick - lastTick);
    data.push(...writeVarLen(delta), ...ev.bytes);
    lastTick = ev.tick;
  }

  data.push(...END_OF_TRACK);
  return makeChunk('MTrk', data);
}

export function buildMidiFile({ state, bars = 4, bpm } = {}) {
  const effectiveBpm = Math.max(20, Math.min(300, Number(bpm ?? state?.transport?.bpm ?? 108) || 108));
  const totalBars = Math.max(0.25, Number(bars) || 4);
  const totalBeats = totalBars * 4;

  const tracks = Array.isArray(state?.tracks) ? state.tracks : [];
  const activeTracks = tracks.filter((t) => t && t.enabled && sanitizeLen(t.sequence) >= 3);

  const trackChunks = [
    buildTempoTrack(effectiveBpm),
    ...activeTracks.map((t) => buildGeneTrack(t, state, totalBeats, effectiveBpm)),
  ];

  const headerData = [
    ...uint16BE(1), // SMF Format 1 (multi-track synchronous)
    ...uint16BE(trackChunks.length),
    ...uint16BE(PPQ),
  ];
  const headerChunk = makeChunk('MThd', headerData);

  let totalLen = headerChunk.length;
  for (const chunk of trackChunks) totalLen += chunk.length;

  const out = new Uint8Array(totalLen);
  let offset = 0;
  out.set(headerChunk, offset);
  offset += headerChunk.length;
  for (const chunk of trackChunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }

  return out;
}

export function downloadMidi(uint8Array, filename = 'synth-aleph.mid') {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  const bytes = uint8Array instanceof Uint8Array ? uint8Array : new Uint8Array(uint8Array || 0);
  const blob = new Blob([bytes], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
