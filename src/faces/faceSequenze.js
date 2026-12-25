// Face 2 (SEQUENCES): 3D HARMONIC SPACE pitch-class sphere + 8 polyrhythmic
// gene/protein track lanes with zero-rerender live nucleotide window tickers.
// Strict 3-color Midnight Blueprint palette; English-only UI; zero external deps.

import { bus, BASE_COLORS, POLY_MODES, STEP_DIVISIONS } from '../contracts.js';
import { codonToDecimal, CODON_AMINO_ACIDS } from '../phonosomic.js';
import { SpazioArmonico3D } from '../visualizers3d.js';

const PRE_BASES = 9;
const WINDOW_BASES = 9; // 3 codons: [P:PITCH][V:VEL][D:DUR]
const POST_BASES = 9;
const TOTAL_TICKER_SLOTS = PRE_BASES + WINDOW_BASES + POST_BASES;

const BASE_SHADE = {
  A: BASE_COLORS?.A || '#E6ECFF',
  C: BASE_COLORS?.C || '#C2D1FA',
  G: BASE_COLORS?.G || '#9BB1EB',
  T: BASE_COLORS?.T || '#748ED4',
};

const TRACK_ALPHA = [0.95, 0.84, 0.74, 0.64, 0.54, 0.46, 0.38, 0.31];

const POLY_LABELS = {
  mono: 'Mono',
  sustain: 'Sustain',
  matrix: 'Matrix',
  canon: 'Canon',
  complement: 'Complement',
  replica: 'Replica',
  memory: 'Memory',
  arpeggio: 'Arpeggio',
  constellation: 'Constellation',
};

const SEQ_STYLE_ID = 'sa-face-sequenze-style';

function ensureSeqStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(SEQ_STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = SEQ_STYLE_ID;
  style.textContent = `
    .sq-root {
      container-type: inline-size;
      container-name: sq-root;
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
      height: 100%;
      min-height: 0;
      padding: 8px;
      box-sizing: border-box;
      overflow: hidden;
      background: var(--bg-void, #060824);
      color: var(--ink, #E6ECFF);
      font-family: var(--font-mono, ui-monospace, 'SFMono-Regular', Menlo, monospace);
      font-size: 11px;
    }

    .sq-root *,
    .sq-root *::before,
    .sq-root *::after {
      box-sizing: border-box;
    }

    .sq-panel {
      display: flex;
      flex-direction: column;
      min-width: 0;
      background: var(--bg-panel, #080B32);
      border: 1px solid var(--line, rgba(230,236,255,0.18));
      overflow: hidden;
    }

    .sq-panel-head {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 8px;
      min-height: 26px;
      background: rgba(230, 236, 255, 0.03);
      border-bottom: 1px solid var(--line-soft, rgba(230,236,255,0.12));
    }

    .sq-head-left,
    .sq-head-right {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .sq-title {
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--ink, #E6ECFF);
      white-space: nowrap;
    }

    .sq-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 5px;
      font-size: 8.5px;
      letter-spacing: 0.04em;
      border: 1px solid var(--line, rgba(230,236,255,0.2));
      background: var(--bg-recess, #04061B);
      color: var(--ink-dim, rgba(230,236,255,0.72));
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .sq-badge-y {
      border-color: var(--accent-yellow-line, rgba(242,236,139,0.52));
      color: var(--accent-yellow, #F2EC8B);
      background: var(--accent-yellow-dim, rgba(242,236,139,0.14));
    }

    .sq-btn-group {
      display: inline-flex;
      align-items: center;
    }

    .sq-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: rgba(230, 236, 255, 0.05);
      color: var(--ink-dim, rgba(230,236,255,0.8));
      border: 1px solid var(--line, rgba(230,236,255,0.22));
      font-family: inherit;
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 1px 6px;
      height: 19px;
      cursor: pointer;
      white-space: nowrap;
      border-radius: 0;
      transition: border-color 110ms ease, background-color 110ms ease, color 110ms ease;
    }

    .sq-btn-group .sq-btn + .sq-btn {
      margin-left: -1px;
    }

    .sq-btn:hover {
      border-color: var(--line-bright, rgba(230,236,255,0.5));
      color: var(--ink, #E6ECFF);
      background: rgba(230, 236, 255, 0.1);
    }

    .sq-btn.is-yellow {
      border-color: var(--accent-yellow, #F2EC8B);
      background: var(--accent-yellow-dim, rgba(242,236,139,0.18));
      color: var(--accent-yellow, #F2EC8B);
      position: relative;
      z-index: 1;
    }

    .sq-btn.is-on {
      border-color: rgba(230, 236, 255, 0.72);
      background: rgba(230, 236, 255, 0.18);
      color: var(--ink, #E6ECFF);
    }

    .sq-btn.is-mute {
      border-color: var(--rec-red, #E84855);
      background: rgba(232, 72, 85, 0.22);
      color: #FFD7DB;
    }

    /* Harmonic Space 3D top viewport */
    .sq-harmonic {
      flex: 0 0 auto;
    }

    .sq-canvas-wrap {
      position: relative;
      width: 100%;
      height: 206px;
      background: radial-gradient(ellipse at center, #0A0E3D 0%, #060824 72%, #04061B 100%);
      overflow: hidden;
    }

    .sq-canvas {
      display: block;
      width: 100%;
      height: 100%;
      cursor: grab;
      touch-action: none;
    }

    .sq-canvas:active {
      cursor: grabbing;
    }

    .sq-hud {
      position: absolute;
      bottom: 6px;
      left: 8px;
      right: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      pointer-events: none;
    }

    .sq-chord-chips {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 3px;
      pointer-events: auto;
    }

    /* Scrollable 8-Track Lanes */
    .sq-tracks-panel {
      flex: 1 1 auto;
      min-height: 0;
    }

    .sq-lanes {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 5px;
      overflow-y: auto;
      overflow-x: hidden;
    }

    .sq-lane {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 5px 7px;
      background: var(--bg-panel-alt, #0A0E3D);
      border: 1px solid var(--line, rgba(230,236,255,0.16));
      border-left: 3px solid rgba(230, 236, 255, 0.45);
      transition: border-color 110ms ease, background-color 110ms ease, opacity 110ms ease;
    }

    .sq-lane:hover {
      border-color: var(--line-bright, rgba(230,236,255,0.42));
      background: rgba(14, 18, 72, 0.9);
    }

    .sq-lane.is-selected {
      border-color: var(--accent-yellow-line, rgba(242,236,139,0.55));
      border-left-color: var(--accent-yellow, #F2EC8B);
      background: rgba(242, 236, 139, 0.055);
    }

    .sq-lane.is-muted {
      opacity: 0.5;
    }

    .sq-lane-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 0;
    }

    .sq-lane-id {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }

    .sq-step-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: transparent;
      border: 0;
      padding: 0;
      cursor: pointer;
      color: var(--ink-muted, rgba(230,236,255,0.5));
      font-family: inherit;
      font-size: 9px;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .sq-dot {
      width: 7px;
      height: 7px;
      border: 1px solid rgba(230, 236, 255, 0.4);
      background: rgba(230, 236, 255, 0.4);
      transition: background-color 80ms ease, box-shadow 80ms ease, border-color 80ms ease;
    }

    .sq-dot.is-firing {
      background: var(--accent-yellow, #F2EC8B) !important;
      border-color: var(--accent-yellow, #F2EC8B) !important;
      box-shadow: 0 0 9px rgba(242, 236, 139, 0.92);
    }

    .sq-gene-btn {
      background: transparent;
      border: 0;
      padding: 0;
      color: var(--ink, #E6ECFF);
      font-family: inherit;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.05em;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 96px;
    }

    .sq-gene-btn:hover {
      color: var(--accent-yellow, #F2EC8B);
    }

    .sq-lane-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .sq-phase {
      font-size: 8.5px;
      color: var(--ink-dim, rgba(230,236,255,0.62));
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      transition: color 80ms ease;
    }

    .sq-phase.is-firing {
      color: var(--accent-yellow, #F2EC8B);
    }

    .sq-lane-flags {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }

    /* Live Nucleotide Ticker */
    .sq-ticker {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 2px;
      padding: 2px 5px;
      background: var(--bg-recess, #04061B);
      border: 1px solid var(--line-soft, rgba(230,236,255,0.1));
      overflow: hidden;
      white-space: nowrap;
      font-size: 9.5px;
      letter-spacing: 0.05em;
    }

    .sq-flank {
      display: inline-flex;
      align-items: center;
      gap: 1px;
      opacity: 0.42;
    }

    .sq-bracket {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 1px 4px;
      margin: 0 3px;
      border: 1px solid var(--accent-yellow, #F2EC8B);
      background: rgba(242, 236, 139, 0.12);
      color: var(--accent-yellow, #F2EC8B);
      font-weight: 700;
    }

    .sq-codon-box {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 0;
      padding: 0 3px;
      line-height: 1.1;
      border-right: 1px dashed rgba(242, 236, 139, 0.36);
    }

    .sq-codon-box:last-child {
      border-right: 0;
    }

    .sq-codon-tag {
      font-size: 7px;
      font-weight: 600;
      color: var(--accent-yellow, #F2EC8B);
      opacity: 0.92;
      letter-spacing: 0.02em;
    }

    .sq-codon-bases {
      display: inline-flex;
      gap: 1px;
    }

    .sq-base {
      display: inline-block;
      min-width: 7px;
      text-align: center;
      font-weight: 600;
    }

    /* Compact Parameter Controls Strip */
    .sq-ctrls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 8px;
    }

    .sq-ctrl {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 8px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--ink-muted, rgba(230,236,255,0.52));
      white-space: nowrap;
    }

    .sq-ctrl strong {
      color: var(--ink, #E6ECFF);
      font-variant-numeric: tabular-nums;
      font-size: 8px;
    }

    .sq-select {
      background: var(--bg-recess, #04061B);
      color: var(--ink, #E6ECFF);
      border: 1px solid var(--line, rgba(230,236,255,0.22));
      font-family: inherit;
      font-size: 8.5px;
      padding: 1px 3px;
      height: 18px;
      outline: none;
      border-radius: 0;
      cursor: pointer;
    }

    .sq-select:focus {
      border-color: var(--accent-yellow, #F2EC8B);
    }

    .sq-select option {
      background: #080B32;
      color: #E6ECFF;
    }

    .sq-slider {
      -webkit-appearance: none;
      appearance: none;
      width: 44px;
      height: 2px;
      background: rgba(230, 236, 255, 0.25);
      outline: none;
      cursor: pointer;
    }

    .sq-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 8px;
      height: 8px;
      background: #E6ECFF;
      border: 1px solid #060824;
      border-radius: 0;
      cursor: pointer;
    }

    .sq-slider::-webkit-slider-thumb:hover {
      background: #F2EC8B;
    }

    .sq-slider::-moz-range-thumb {
      width: 8px;
      height: 8px;
      background: #E6ECFF;
      border: 1px solid #060824;
      border-radius: 0;
      cursor: pointer;
    }

    .sq-loop {
      margin-left: auto;
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }

    .sq-loop .sq-slider {
      width: 38px;
    }

    /* Spacious Wide Mode */
    @container sq-root (min-width: 880px) {
      .sq-root {
        padding: 10px;
        gap: 8px;
      }
      .sq-canvas-wrap {
        height: 256px;
      }
      .sq-lane {
        display: grid;
        grid-template-columns: 162px minmax(0, 1fr);
        grid-template-rows: auto auto;
        align-items: center;
        gap: 4px 10px;
        padding: 6px 10px;
      }
      .sq-lane-top {
        grid-column: 1;
        grid-row: 1 / span 2;
        flex-direction: column;
        align-items: flex-start;
        justify-content: center;
        gap: 4px;
      }
      .sq-lane-right {
        width: 100%;
        justify-content: space-between;
      }
      .sq-ticker {
        grid-column: 2;
        grid-row: 1;
        justify-content: flex-start;
      }
      .sq-ctrls {
        grid-column: 2;
        grid-row: 2;
        gap: 5px 10px;
      }
      .sq-slider {
        width: 58px;
      }
      .sq-loop .sq-slider {
        width: 50px;
      }
    }
  `;
  document.head.appendChild(style);
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEffectiveBounds(track) {
  const seq = String(track?.sequence || '');
  const len = seq.length;
  if (len === 0) return { seq: '', start: 0, end: 0, len: 0 };
  const rawStart = Math.max(0, Math.min(Math.max(0, len - 3), Number(track.loopStart) || 0));
  const rawEnd = Number(track.loopEnd) > rawStart ? Math.min(len, Number(track.loopEnd)) : len;
  return { seq, start: rawStart, end: Math.max(rawStart + Math.min(3, len), rawEnd), len };
}

function baseAtLoop(seq, start, end, absOffset) {
  const span = end - start;
  if (span <= 0 || !seq.length) return '·';
  const rel = (((absOffset - start) % span) + span) % span;
  return seq[start + rel] || '·';
}

function getCodonAtLoop(seq, start, end, basePos) {
  if (end - start <= 0 || !seq.length) return '---';
  return (
    baseAtLoop(seq, start, end, basePos) +
    baseAtLoop(seq, start, end, basePos + 1) +
    baseAtLoop(seq, start, end, basePos + 2)
  );
}

function trackStrokeColor(id) {
  const alpha = TRACK_ALPHA[id % TRACK_ALPHA.length] ?? 0.5;
  return `rgba(230, 236, 255, ${alpha})`;
}

export class FaceSequenze {
  constructor({ rootEl, state, scheduler, onSelectTrack, onStateChange } = {}) {
    this.rootEl = rootEl;
    this.state = state;
    this.scheduler = scheduler;
    this.onSelectTrack = onSelectTrack || (() => {});
    this.onStateChange = onStateChange || (() => {});

    this._spazio = null;
    this._laneRefs = [];
    this._chordChipsEl = null;
    this._recentNotes = new Map();
    this._chipTimer = null;
    this._pulseTimers = new Map();
    this._needsRender = false;
    this._destroyed = false;

    ensureSeqStyles();

    this._onNoteTrigger = this._handleNoteTrigger.bind(this);
    this._onGenomeLoaded = () => {
      if (this._destroyed) return;
      if (this._isVisible()) {
        this._needsRender = false;
        this.render();
      } else {
        this._needsRender = true;
      }
    };
    this._onMutationEvent = (evt) => {
      if (this._destroyed || !this._isVisible()) return;
      if (evt && typeof evt.trackId === 'number') {
        this._syncLaneTicker(evt.trackId);
      } else {
        for (let i = 0; i < 8; i++) this._syncLaneTicker(i);
      }
    };

    this._unsubs = [
      bus.on('note:trigger', this._onNoteTrigger),
      bus.on('genome:loaded', this._onGenomeLoaded),
      bus.on('mutation:event', this._onMutationEvent),
    ];
  }

  _isVisible() {
    return this.state?.activeFace === 'sequenze' || Boolean(this.state?.cubeOrbit);
  }

  _destroySpazio() {
    if (this._spazio) {
      try {
        this._spazio.destroy();
      } catch (err) {
        console.warn('[FaceSequenze] SpazioArmonico3D destroy error', err);
      }
      this._spazio = null;
    }
  }

  _mountSpazio() {
    this._destroySpazio();
    const canvas = this.rootEl?.querySelector('[data-role="harmonic-canvas"]');
    if (!canvas) return;
    this._spazio = new SpazioArmonico3D({
      canvas,
      getMode: () => this.state?.algo?.harmonicRingMode || 'fifths',
    });
    this._spazio.resize();
    if (this._isVisible()) {
      this._spazio.start();
    }
  }

  _startChipDecayTimer() {
    if (this._chipTimer) clearInterval(this._chipTimer);
    this._chipTimer = setInterval(() => {
      if (this._destroyed || !this._isVisible()) return;
      const now = performance.now();
      let changed = false;
      for (const [k, info] of this._recentNotes.entries()) {
        if (now - info.ts > 1400) {
          this._recentNotes.delete(k);
          changed = true;
        }
      }
      if (changed) this._renderChordChips();
    }, 240);
  }

  _renderChordChips() {
    if (!this._chordChipsEl) return;
    const entries = Array.from(this._recentNotes.values()).sort((a, b) => b.ts - a.ts);
    const activeFrom3d = this._spazio?.getActivePitchNames?.() || [];
    if (entries.length === 0 && activeFrom3d.length === 0) {
      this._chordChipsEl.innerHTML = `<span class="sq-badge" style="color:var(--ink-muted,rgba(230,236,255,0.42))">—</span>`;
      return;
    }
    const names = entries.length > 0 ? entries.slice(0, 8).map((i) => i.noteName) : activeFrom3d.slice(0, 8);
    this._chordChipsEl.innerHTML = names
      .map((n) => `<span class="sq-badge sq-badge-y">${esc(n)}</span>`)
      .join('');
  }

  _syncLaneTicker(trackId, overridePayload = null) {
    const ref = this._laneRefs[trackId];
    const track = this.state?.tracks?.[trackId];
    if (!ref || !track) return;

    const { seq, start, end, len } = getEffectiveBounds(track);
    const rawPos = overridePayload?.playheadBase ?? track.playheadBase ?? start;
    const playhead = len > 0 ? Math.max(start, Math.min(end - 1, Number(rawPos) || start)) : 0;
    const loopCount = overridePayload?.loopCount ?? track.loopCount ?? 0;

    const windowStart = playhead - PRE_BASES;
    for (let i = 0; i < TOTAL_TICKER_SLOTS; i++) {
      const span = ref.baseSpans[i];
      if (!span) continue;
      const base = len > 0 ? baseAtLoop(seq, start, end, windowStart + i) : '·';
      span.textContent = base;
      const inWindow = i >= PRE_BASES && i < PRE_BASES + WINDOW_BASES;
      span.style.color = inWindow
        ? '#F2EC8B'
        : BASE_SHADE[base] || 'rgba(230,236,255,0.38)';
    }

    const baseMap = this.state?.algo?.baseMap || { A: 0, C: 1, G: 2, T: 3 };
    const winCodons = overridePayload?.windowCodons;
    for (let c = 0; c < 3; c++) {
      const labelEl = ref.codonTags[c];
      if (!labelEl) continue;
      if (len === 0) {
        labelEl.textContent = `${c === 0 ? 'P' : c === 1 ? 'V' : 'D'}:---`;
        continue;
      }
      const entry = Array.isArray(winCodons) && winCodons[c] ? winCodons[c] : null;
      const codon = entry?.codon || getCodonAtLoop(seq, start, end, playhead + c * 3);
      const dec =
        entry && Number.isFinite(entry.dec)
          ? entry.dec
          : /^[ACGT]{3}$/.test(codon)
            ? codonToDecimal(codon, baseMap)
            : '--';
      const role = c === 0 ? 'P' : c === 1 ? 'V' : 'D';
      const aa = entry?.aa || CODON_AMINO_ACIDS?.[codon] || '';
      labelEl.textContent = `${role}:${codon}[${String(dec).padStart(2, '0')}]${c === 0 && aa ? ` ${aa}` : ''}`;
    }

    if (ref.cycleEl) {
      const padLen = Math.max(3, String(len || 0).length);
      const dispPos = len > 0 ? String(Math.max(0, playhead - start)).padStart(padLen, '0') : '000';
      const dispEnd = String(len).padStart(padLen, '0');
      const noteInfo = overridePayload?.noteName ? ` · ${overridePayload.noteName}` : '';
      ref.cycleEl.textContent = `POS ${dispPos}/${dispEnd} | L${String(loopCount).padStart(2, '0')}${noteInfo}`;
    }
  }

  _handleNoteTrigger(payload) {
    if (this._destroyed || !payload || !this._isVisible()) return;

    const tid = Number(payload.trackId);
    if (Number.isInteger(tid) && tid >= 0 && tid < 8) {
      this._syncLaneTicker(tid, payload);
      const ref = this._laneRefs[tid];
      if (ref) {
        ref.dotEl?.classList.add('is-firing');
        ref.cycleEl?.classList.add('is-firing');
        const prev = this._pulseTimers.get(tid);
        if (prev) clearTimeout(prev);
        this._pulseTimers.set(
          tid,
          setTimeout(() => {
            if (this._destroyed) return;
            ref.dotEl?.classList.remove('is-firing');
            ref.cycleEl?.classList.remove('is-firing');
          }, 175)
        );
      }
    }

    if (this._spazio) {
      this._spazio.triggerNote({
        trackId: tid,
        pitchClass: payload.pitchClass,
        midi: payload.midi,
        noteName: payload.noteName,
        velocity: payload.velocity,
        color: '#F2EC8B',
        isComplement: Boolean(payload.isComplement),
      });
    }

    if (payload.noteName) {
      this._recentNotes.set(payload.noteName, {
        noteName: payload.noteName,
        ts: performance.now(),
      });
      this._renderChordChips();
    }
  }

  _updateSelectedHighlight(selectedId) {
    this._laneRefs.forEach((ref, idx) => {
      if (!ref?.laneEl) return;
      ref.laneEl.classList.toggle('is-selected', idx === selectedId);
    });
  }

  _updateActiveBadge() {
    const badge = this.rootEl?.querySelector('[data-role="active-count"]');
    if (!badge) return;
    const tracks = this.state?.tracks || [];
    const activeCount = tracks.filter((tr) => tr.enabled && !tr.mute && tr.sequence).length;
    badge.textContent = `${activeCount}/8 ON`;
  }

  _updateLaneFlags(tid) {
    const ref = this._laneRefs[tid];
    const track = this.state?.tracks?.[tid];
    if (!ref || !track) return;
    ref.laneEl.classList.toggle('is-muted', Boolean(track.mute) || !track.enabled);
    if (ref.enBtn) ref.enBtn.classList.toggle('is-on', Boolean(track.enabled));
    if (ref.muteBtn) ref.muteBtn.classList.toggle('is-mute', Boolean(track.mute));
    if (ref.soloBtn) ref.soloBtn.classList.toggle('is-yellow', Boolean(track.solo));
    this._updateActiveBadge();
  }

  render() {
    if (!this.rootEl || this._destroyed) return;
    ensureSeqStyles();

    const ringMode = this.state?.algo?.harmonicRingMode || 'fifths';
    const tracks = this.state?.tracks || [];
    const activeCount = tracks.filter((tr) => tr.enabled && !tr.mute && tr.sequence).length;

    const lanesHtml = tracks
      .map((tr) => {
        const id = tr.id;
        const { len } = getEffectiveBounds(tr);
        const loopMax = Math.max(3, len);
        const loopStart = Math.max(0, Math.min(loopMax - 3, Number(tr.loopStart) || 0));
        const loopEnd = Number(tr.loopEnd) > loopStart ? Math.min(loopMax, Number(tr.loopEnd)) : loopMax;
        const isSelected = id === this.state?.selectedTrackId;
        const isMuted = Boolean(tr.mute) || !tr.enabled;
        const stroke = trackStrokeColor(id);

        const stepOptions = STEP_DIVISIONS.map(
          (d) => `<option value="${esc(d)}" ${tr.stepDiv === d ? 'selected' : ''}>${esc(d)}</option>`
        ).join('');

        const octOptions = [-3, -2, -1, 0, 1, 2, 3]
          .map((oct) => `<option value="${oct}" ${Number(tr.octave) === oct ? 'selected' : ''}>${oct >= 0 ? `+${oct}` : oct}</option>`)
          .join('');

        const polyOptions = POLY_MODES.map(
          (mode) => `<option value="${esc(mode)}" ${tr.polyMode === mode ? 'selected' : ''}>${esc(POLY_LABELS[mode] || mode)}</option>`
        ).join('');

        const preSlots = Array.from({ length: PRE_BASES }, (_, i) => `<span class="sq-base" data-slot="${i}">·</span>`).join('');
        const c1Slots = Array.from({ length: 3 }, (_, i) => `<span class="sq-base" data-slot="${PRE_BASES + i}">·</span>`).join('');
        const c2Slots = Array.from({ length: 3 }, (_, i) => `<span class="sq-base" data-slot="${PRE_BASES + 3 + i}">·</span>`).join('');
        const c3Slots = Array.from({ length: 3 }, (_, i) => `<span class="sq-base" data-slot="${PRE_BASES + 6 + i}">·</span>`).join('');
        const postSlots = Array.from({ length: POST_BASES }, (_, i) => `<span class="sq-base" data-slot="${PRE_BASES + WINDOW_BASES + i}">·</span>`).join('');

        return `
          <div
            class="sq-lane ${isSelected ? 'is-selected' : ''} ${isMuted ? 'is-muted' : ''}"
            data-track-id="${id}"
            style="border-left-color:${isSelected ? '#F2EC8B' : stroke}"
          >
            <div class="sq-lane-top">
              <div class="sq-lane-id">
                <button type="button" class="sq-step-btn" data-action="step-track" data-track-id="${id}" title="Manual step">
                  <span class="sq-dot" data-role="dot" style="background:${stroke};border-color:${stroke}"></span>
                  <span>${String(id + 1).padStart(2, '0')}</span>
                </button>
                <button type="button" class="sq-gene-btn" data-action="select-track" data-track-id="${id}" title="${esc(tr.product || '')}">
                  ${esc(tr.gene || `GENE_${id + 1}`)}
                </button>
              </div>

              <div class="sq-lane-right">
                <span class="sq-phase" data-role="cycle">POS 000/${String(len).padStart(3, '0')} | L${String(tr.loopCount || 0).padStart(2, '0')}</span>
                <div class="sq-lane-flags">
                  <button type="button" class="sq-btn ${tr.enabled ? 'is-on' : ''}" data-action="toggle-enable" data-track-id="${id}" title="Enable track">ON</button>
                  <button type="button" class="sq-btn ${tr.mute ? 'is-mute' : ''}" data-action="toggle-mute" data-track-id="${id}" title="Mute">M</button>
                  <button type="button" class="sq-btn ${tr.solo ? 'is-yellow' : ''}" data-action="toggle-solo" data-track-id="${id}" title="Solo">S</button>
                </div>
              </div>
            </div>

            <div class="sq-ticker" aria-label="Active 3-codon event window">
              <span class="sq-flank">${preSlots}</span>
              <span class="sq-bracket" title="[P:Pitch] [V:Velocity] [D:Duration]">
                <span class="sq-codon-box">
                  <span class="sq-codon-tag" data-codon-tag="0">P:---</span>
                  <span class="sq-codon-bases">${c1Slots}</span>
                </span>
                <span class="sq-codon-box">
                  <span class="sq-codon-tag" data-codon-tag="1">V:---</span>
                  <span class="sq-codon-bases">${c2Slots}</span>
                </span>
                <span class="sq-codon-box">
                  <span class="sq-codon-tag" data-codon-tag="2">D:---</span>
                  <span class="sq-codon-bases">${c3Slots}</span>
                </span>
              </span>
              <span class="sq-flank">${postSlots}</span>
            </div>

            <div class="sq-ctrls">
              <label class="sq-ctrl">
                <span>STEP</span>
                <select class="sq-select" data-field="stepDiv" data-track-id="${id}">${stepOptions}</select>
              </label>

              <label class="sq-ctrl">
                <span>PROB</span>
                <input type="range" class="sq-slider" min="0" max="100" step="1" value="${Number(tr.probability ?? 100)}" data-field="probability" data-track-id="${id}" />
                <strong data-val="probability">${Number(tr.probability ?? 100)}%</strong>
              </label>

              <label class="sq-ctrl">
                <span>DUR</span>
                <input type="range" class="sq-slider" min="20" max="400" step="5" value="${Number(tr.durationPct ?? 100)}" data-field="durationPct" data-track-id="${id}" />
                <strong data-val="durationPct">${Number(tr.durationPct ?? 100)}%</strong>
              </label>

              <label class="sq-ctrl">
                <span>OCT</span>
                <select class="sq-select" data-field="octave" data-track-id="${id}">${octOptions}</select>
              </label>

              <label class="sq-ctrl">
                <span>POLY</span>
                <select class="sq-select" data-field="polyMode" data-track-id="${id}">${polyOptions}</select>
              </label>

              <label class="sq-ctrl">
                <span>STRIDE</span>
                <select class="sq-select" data-field="stride" data-track-id="${id}">
                  <option value="1" ${Number(tr.stride) === 1 ? 'selected' : ''}>1c</option>
                  <option value="3" ${Number(tr.stride) !== 1 ? 'selected' : ''}>3c</option>
                </select>
              </label>

              ${
                tr.polyMode === 'canon'
                  ? `
                    <label class="sq-ctrl">
                      <span>DLY</span>
                      <select class="sq-select" data-field="canonDelay" data-track-id="${id}">
                        ${[1, 2, 3, 4, 6].map((n) => `<option value="${n}" ${Number(tr.canonDelay) === n ? 'selected' : ''}>${n}</option>`).join('')}
                      </select>
                    </label>
                    <label class="sq-ctrl">
                      <span>INT</span>
                      <select class="sq-select" data-field="canonInterval" data-track-id="${id}">
                        ${[-7, -5, -4, -3, 2, 3, 4, 5, 7].map((n) => `<option value="${n}" ${Number(tr.canonInterval) === n ? 'selected' : ''}>${n >= 0 ? `+${n}` : n}</option>`).join('')}
                      </select>
                    </label>
                  `
                  : ''
              }

              <div class="sq-ctrl sq-loop">
                <span>LOOP</span>
                <input type="range" class="sq-slider" min="0" max="${Math.max(0, loopMax - 3)}" step="3" value="${loopStart}" data-field="loopStart" data-track-id="${id}" title="Loop Start" />
                <input type="range" class="sq-slider" min="3" max="${loopMax}" step="3" value="${loopEnd}" data-field="loopEnd" data-track-id="${id}" title="Loop End" />
                <strong data-val="loopRange">${loopStart}..${loopEnd}</strong>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    this.rootEl.innerHTML = `
      <div class="sq-root">
        <section class="sq-panel sq-harmonic">
          <div class="sq-panel-head">
            <div class="sq-head-left">
              <span class="sq-title">HARMONIC SPACE</span>
              <div class="sq-btn-group" role="group" aria-label="Harmonic ring mode">
                <button type="button" class="sq-btn ${ringMode === 'chromatic' ? 'is-yellow' : ''}" data-action="ring-mode" data-mode="chromatic">Chromatic</button>
                <button type="button" class="sq-btn ${ringMode === 'fifths' ? 'is-yellow' : ''}" data-action="ring-mode" data-mode="fifths">Fifths</button>
              </div>
            </div>
            <div class="sq-head-right">
              <span class="sq-badge sq-badge-y">[P] [V] [D]</span>
            </div>
          </div>
          <div class="sq-canvas-wrap">
            <canvas class="sq-canvas" data-role="harmonic-canvas"></canvas>
            <div class="sq-hud">
              <div class="sq-chord-chips" data-role="chord-chips">
                <span class="sq-badge" style="color:var(--ink-muted,rgba(230,236,255,0.42))">—</span>
              </div>
              <span class="sq-badge" style="color:var(--ink-muted,rgba(230,236,255,0.52))">DRAG TO ORBIT</span>
            </div>
          </div>
        </section>

        <section class="sq-panel sq-tracks-panel">
          <div class="sq-panel-head">
            <div class="sq-head-left">
              <span class="sq-title">SEQUENCES</span>
              <span class="sq-badge sq-badge-y" data-role="active-count">${activeCount}/8 ON</span>
            </div>
            <div class="sq-head-right" style="font-size:8.5px;gap:5px">
              <span style="color:${BASE_SHADE.A}">A</span>
              <span style="color:${BASE_SHADE.C}">C</span>
              <span style="color:${BASE_SHADE.G}">G</span>
              <span style="color:${BASE_SHADE.T}">T</span>
            </div>
          </div>
          <div class="sq-lanes">${lanesHtml}</div>
        </section>
      </div>
    `;

    this._cacheLaneRefs();
    this._bindEvents();
    this._mountSpazio();
    this._renderChordChips();
    for (let i = 0; i < 8; i++) this._syncLaneTicker(i);
    this._startChipDecayTimer();
  }

  _cacheLaneRefs() {
    this._chordChipsEl = this.rootEl?.querySelector('[data-role="chord-chips"]') || null;
    this._laneRefs = [];
    for (let i = 0; i < 8; i++) {
      const laneEl = this.rootEl?.querySelector(`.sq-lane[data-track-id="${i}"]`);
      if (!laneEl) continue;
      const baseSpans = Array.from({ length: TOTAL_TICKER_SLOTS }, (_, s) =>
        laneEl.querySelector(`[data-slot="${s}"]`)
      );
      const codonTags = [0, 1, 2].map((c) => laneEl.querySelector(`[data-codon-tag="${c}"]`));
      this._laneRefs[i] = {
        laneEl,
        dotEl: laneEl.querySelector('[data-role="dot"]'),
        enBtn: laneEl.querySelector('[data-action="toggle-enable"]'),
        muteBtn: laneEl.querySelector('[data-action="toggle-mute"]'),
        soloBtn: laneEl.querySelector('[data-action="toggle-solo"]'),
        baseSpans,
        codonTags,
        cycleEl: laneEl.querySelector('[data-role="cycle"]'),
        probVal: laneEl.querySelector('[data-val="probability"]'),
        durVal: laneEl.querySelector('[data-val="durationPct"]'),
        loopRangeVal: laneEl.querySelector('[data-val="loopRange"]'),
      };
    }
  }

  _bindEvents() {
    if (!this.rootEl) return;

    this.rootEl.querySelectorAll('[data-action="ring-mode"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode === 'chromatic' ? 'chromatic' : 'fifths';
        this.state.algo.harmonicRingMode = mode;
        this._spazio?.setMode?.(mode);
        this.rootEl.querySelectorAll('[data-action="ring-mode"]').forEach((b) => {
          b.classList.toggle('is-yellow', b.dataset.mode === mode);
        });
        this.onStateChange('algo');
      });
    });

    this.rootEl.querySelectorAll('[data-action="select-track"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number(btn.dataset.trackId);
        this.state.selectedTrackId = tid;
        this._updateSelectedHighlight(tid);
        this._laneRefs.forEach((ref, idx) => {
          if (ref?.laneEl) {
            ref.laneEl.style.borderLeftColor = idx === tid ? '#F2EC8B' : trackStrokeColor(idx);
          }
        });
        this.onSelectTrack(tid);
      });
    });

    this.rootEl.querySelectorAll('[data-action="step-track"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number(btn.dataset.trackId);
        this.scheduler?.triggerManualStep?.(tid);
      });
    });

    this.rootEl.querySelectorAll('[data-action="toggle-enable"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number(btn.dataset.trackId);
        const tr = this.state?.tracks?.[tid];
        if (!tr) return;
        tr.enabled = !tr.enabled;
        this._updateLaneFlags(tid);
        this.onStateChange('mix');
      });
    });

    this.rootEl.querySelectorAll('[data-action="toggle-mute"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number(btn.dataset.trackId);
        const tr = this.state?.tracks?.[tid];
        if (!tr) return;
        tr.mute = !tr.mute;
        this._updateLaneFlags(tid);
        this.onStateChange('mix');
      });
    });

    this.rootEl.querySelectorAll('[data-action="toggle-solo"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number(btn.dataset.trackId);
        const tr = this.state?.tracks?.[tid];
        if (!tr) return;
        tr.solo = !tr.solo;
        this._updateLaneFlags(tid);
        this.onStateChange('mix');
      });
    });

    this.rootEl.querySelectorAll('[data-field]').forEach((el) => {
      const evtName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evtName, () => {
        const tid = Number(el.dataset.trackId);
        const field = el.dataset.field;
        const tr = this.state?.tracks?.[tid];
        const ref = this._laneRefs[tid];
        if (!tr) return;

        if (field === 'stepDiv') {
          tr.stepDiv = el.value;
        } else if (field === 'probability') {
          tr.probability = Math.max(0, Math.min(100, Number(el.value)));
          if (ref?.probVal) ref.probVal.textContent = `${tr.probability}%`;
        } else if (field === 'durationPct') {
          tr.durationPct = Math.max(20, Math.min(400, Number(el.value)));
          if (ref?.durVal) ref.durVal.textContent = `${tr.durationPct}%`;
        } else if (field === 'octave') {
          tr.octave = Number(el.value);
        } else if (field === 'polyMode') {
          const prev = tr.polyMode;
          tr.polyMode = el.value;
          if ((prev === 'canon') !== (el.value === 'canon')) {
            this.onStateChange('track');
            this.render();
            return;
          }
        } else if (field === 'stride') {
          tr.stride = Number(el.value) === 1 ? 1 : 3;
        } else if (field === 'canonDelay') {
          tr.canonDelay = Math.max(1, Number(el.value) || 2);
        } else if (field === 'canonInterval') {
          tr.canonInterval = Number(el.value) || 4;
        } else if (field === 'loopStart' || field === 'loopEnd') {
          const maxLen = Math.max(3, tr.sequence?.length || 3);
          let val = Number(el.value);
          if (field === 'loopStart') {
            val = Math.max(0, Math.min((tr.loopEnd || maxLen) - 3, val));
            tr.loopStart = val;
            el.value = String(val);
            if (tr.playheadBase < tr.loopStart) tr.playheadBase = tr.loopStart;
          } else {
            val = Math.min(maxLen, Math.max((tr.loopStart || 0) + 3, val));
            tr.loopEnd = val;
            el.value = String(val);
            if (tr.playheadBase >= tr.loopEnd) tr.playheadBase = tr.loopStart || 0;
          }
          if (ref?.loopRangeVal) {
            ref.loopRangeVal.textContent = `${tr.loopStart || 0}..${tr.loopEnd || maxLen}`;
          }
          this._syncLaneTicker(tid);
        }

        this.onStateChange('track');
      });
    });
  }

  updateLang() {
    this.render();
  }

  onShow() {
    if (!this._laneRefs.length || this._needsRender) {
      this._needsRender = false;
      this.render();
    } else {
      for (let i = 0; i < 8; i++) this._syncLaneTicker(i);
      this._updateSelectedHighlight(this.state?.selectedTrackId ?? 0);
      this._updateActiveBadge();
      if (this._spazio) {
        this._spazio.resize();
        this._spazio.start();
      } else {
        this._mountSpazio();
      }
    }
  }

  onHide() {
    this._spazio?.stop?.();
  }

  resize() {
    this._spazio?.resize?.();
  }

  destroy() {
    this._destroyed = true;
    this._destroySpazio();
    if (this._chipTimer) {
      clearInterval(this._chipTimer);
      this._chipTimer = null;
    }
    for (const timer of this._pulseTimers.values()) {
      clearTimeout(timer);
    }
    this._pulseTimers.clear();
    for (const unsub of this._unsubs) {
      if (typeof unsub === 'function') unsub();
    }
    this._unsubs = [];
  }
}
