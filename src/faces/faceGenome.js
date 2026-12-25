// Face 1 (GENOME): Unified DNA Data Loader + Core Phonosomic Algorithm & Mutation Lab.
// Engineered for strict 3-color Midnight Blueprint palette inside ~620x620 3D cube faces and Wide mode.
// Zero external dependencies; pure ES module; English-only UI.

import { bus, BASE_COLORS, STOP_CODON_MODES } from '../contracts.js';
import {
  BUNDLED_GENOMES,
  parseGenomicFile,
  parseRawDNA,
  computeSequenceStats,
  searchNCBI,
  fetchNCBISequence,
  applyGenomeToState,
} from '../genomics.js';
import {
  CODON_AMINO_ACIDS,
  STOP_CODONS,
  decimalToCodon,
  codonToDecimal,
  quantizeToScale,
  evaluateEventWindow,
  mutateSequence,
} from '../phonosomic.js';

const BASES = ['A', 'C', 'G', 'T'];
const BASE_SHADE = {
  A: BASE_COLORS?.A || '#E6ECFF',
  C: BASE_COLORS?.C || '#C2D1FA',
  G: BASE_COLORS?.G || '#9BB1EB',
  T: BASE_COLORS?.T || '#748ED4',
};

const STOP_MODE_LABELS = {
  ignore: 'Ignore',
  rest: 'Rest',
  reset: 'Reset',
  octave: 'Octave +1',
};

const SCALE_LABELS = {
  chromatic: 'Chromatic',
  major: 'Major',
  minor: 'Minor',
  harmonicMinor: 'Harmonic Min',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  pentMajor: 'Pent Major',
  pentMinor: 'Pent Minor',
  hirajoshi: 'Hirajoshi',
  wholeTone: 'Whole Tone',
  justMajor: 'Just Major',
  bohlenPierce: 'Bohlen-Pierce',
};

const MUT_OP_LABELS = {
  snp: 'SNP',
  complement: 'COMP',
  reverseComplement: 'REV-C',
  frameshift: 'SHIFT+1',
  revert: 'REVERT',
};

const GENOME_STYLE_ID = 'sa-face-genome-style';

function ensureGenomeStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(GENOME_STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = GENOME_STYLE_ID;
  style.textContent = `
    .gf-root {
      container-type: inline-size;
      container-name: gf-root;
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

    .gf-root *,
    .gf-root *::before,
    .gf-root *::after {
      box-sizing: border-box;
    }

    .gf-topbar {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
      padding: 5px 7px;
      background: var(--bg-panel, #080B32);
      border: 1px solid var(--line, rgba(230,236,255,0.18));
      transition: border-color 140ms ease, background-color 140ms ease;
    }

    .gf-topbar.is-drag-over {
      border-color: var(--accent-yellow, #F2EC8B);
      background: rgba(242, 236, 139, 0.08);
    }

    .gf-preset-group {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: 1 1 190px;
      min-width: 0;
    }

    .gf-select,
    .gf-input,
    .gf-textarea {
      background: var(--bg-recess, #04061B);
      color: var(--ink, #E6ECFF);
      border: 1px solid var(--line, rgba(230,236,255,0.22));
      font-family: var(--font-mono, ui-monospace, 'SFMono-Regular', Menlo, monospace);
      font-size: 10px;
      padding: 3px 6px;
      outline: none;
      border-radius: 0;
      min-width: 0;
    }

    .gf-select:focus,
    .gf-input:focus,
    .gf-textarea:focus {
      border-color: var(--accent-yellow, #F2EC8B);
    }

    .gf-select option {
      background: #080B32;
      color: #E6ECFF;
    }

    .gf-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      background: rgba(230, 236, 255, 0.05);
      color: var(--ink, #E6ECFF);
      border: 1px solid var(--line, rgba(230,236,255,0.24));
      font-family: var(--font-mono, ui-monospace, 'SFMono-Regular', Menlo, monospace);
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 3px 7px;
      height: 23px;
      cursor: pointer;
      white-space: nowrap;
      border-radius: 0;
      transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
    }

    .gf-btn:hover:not(:disabled) {
      border-color: var(--line-bright, rgba(230,236,255,0.5));
      background: rgba(230, 236, 255, 0.11);
    }

    .gf-btn:disabled {
      opacity: 0.45;
      cursor: default;
    }

    .gf-btn-accent {
      border-color: var(--accent-yellow-line, rgba(242,236,139,0.55));
      color: var(--accent-yellow, #F2EC8B);
      background: var(--accent-yellow-dim, rgba(242,236,139,0.12));
    }

    .gf-btn-accent:hover:not(:disabled) {
      border-color: var(--accent-yellow, #F2EC8B);
      background: rgba(242, 236, 139, 0.22);
    }

    .gf-btn-on {
      border-color: var(--accent-yellow-line, rgba(242,236,139,0.55));
      color: var(--bg-void, #060824);
      background: var(--accent-yellow, #F2EC8B);
    }

    .gf-btn-on:hover:not(:disabled) {
      background: #F6F1A4;
    }

    .gf-btn-xs {
      height: 19px;
      padding: 1px 5px;
      font-size: 8.5px;
    }

    .gf-drawer-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: 0 0 auto;
    }

    .gf-drawer {
      flex: 0 0 auto;
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 7px 8px;
      background: var(--bg-panel-alt, #0A0E3D);
      border: 1px solid var(--accent-yellow-line, rgba(242,236,139,0.45));
      max-height: 150px;
      overflow-y: auto;
    }

    .gf-drawer-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .gf-drawer-title {
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: var(--accent-yellow, #F2EC8B);
      text-transform: uppercase;
    }

    .gf-drawer-row {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .gf-textarea {
      width: 100%;
      min-height: 46px;
      max-height: 76px;
      resize: vertical;
      line-height: 1.3;
    }

    .gf-ncbi-results {
      display: flex;
      flex-direction: column;
      gap: 3px;
      max-height: 82px;
      overflow-y: auto;
    }

    .gf-ncbi-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 6px;
      background: var(--bg-recess, #04061B);
      border: 1px solid var(--line-soft, rgba(230,236,255,0.12));
    }

    .gf-ncbi-meta {
      min-width: 0;
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .gf-ncbi-acc {
      font-size: 9.5px;
      font-weight: 700;
      color: var(--accent-yellow, #F2EC8B);
    }

    .gf-ncbi-title {
      font-size: 9px;
      color: var(--ink-dim, rgba(230,236,255,0.68));
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .gf-ncbi-status {
      font-size: 9.5px;
      color: var(--ink-dim, rgba(230,236,255,0.66));
    }

    .gf-ncbi-status.is-error {
      color: var(--accent-yellow, #F2EC8B);
    }

    .gf-body {
      flex: 1 1 auto;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.18fr);
      gap: 7px;
      overflow: hidden;
    }

    .gf-col {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      background: var(--bg-panel, #080B32);
      border: 1px solid var(--line, rgba(230,236,255,0.18));
      overflow: hidden;
    }

    .gf-col-head {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 7px;
      min-height: 25px;
      background: rgba(230, 236, 255, 0.03);
      border-bottom: 1px solid var(--line-soft, rgba(230,236,255,0.12));
    }

    .gf-title {
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--ink, #E6ECFF);
      white-space: nowrap;
    }

    .gf-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 5px;
      font-size: 8.5px;
      letter-spacing: 0.04em;
      border: 1px solid var(--line, rgba(230,236,255,0.2));
      background: var(--bg-recess, #04061B);
      color: var(--ink-dim, rgba(230,236,255,0.7));
      white-space: nowrap;
    }

    .gf-badge-y {
      border-color: var(--accent-yellow-line, rgba(242,236,139,0.52));
      color: var(--accent-yellow, #F2EC8B);
      background: var(--accent-yellow-dim, rgba(242,236,139,0.12));
    }

    .gf-col-scroll {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
    }

    /* Left Column: Annotated Gene Table + Composition Bar */
    .gf-gene-table-wrap {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: auto;
    }

    .gf-gene-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5px;
    }

    .gf-gene-table thead th {
      position: sticky;
      top: 0;
      z-index: 1;
      text-align: left;
      padding: 4px 4px;
      font-size: 8px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink-muted, rgba(230,236,255,0.46));
      background: #070A2C;
      border-bottom: 1px solid var(--line, rgba(230,236,255,0.18));
      white-space: nowrap;
    }

    .gf-gene-table tbody tr {
      border-bottom: 1px solid var(--line-soft, rgba(230,236,255,0.08));
      transition: background-color 110ms ease;
    }

    .gf-gene-table tbody tr:hover {
      background: rgba(230, 236, 255, 0.045);
    }

    .gf-gene-table tbody tr.is-inspected {
      background: rgba(242, 236, 139, 0.07);
      box-shadow: inset 2px 0 0 var(--accent-yellow, #F2EC8B);
    }

    .gf-gene-table tbody tr.is-active .gf-gene-sym {
      color: var(--ink, #E6ECFF);
    }

    .gf-gene-table td {
      padding: 3px 4px;
      vertical-align: middle;
      white-space: nowrap;
    }

    .gf-gene-sym {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: transparent;
      border: 0;
      padding: 1px 0;
      color: var(--ink-dim, rgba(230,236,255,0.75));
      font-family: inherit;
      font-size: 9.5px;
      font-weight: 700;
      cursor: pointer;
      max-width: 78px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .gf-gene-sym:hover {
      color: var(--accent-yellow, #F2EC8B);
    }

    .gf-num {
      font-variant-numeric: tabular-nums;
      color: var(--ink-dim, rgba(230,236,255,0.7));
      text-align: right;
    }

    .gf-led {
      display: inline-block;
      width: 7px;
      height: 7px;
      border: 1px solid rgba(230, 236, 255, 0.28);
      background: rgba(230, 236, 255, 0.08);
      transition: background-color 80ms ease, box-shadow 80ms ease, border-color 80ms ease;
    }

    .gf-led.is-on {
      background: rgba(230, 236, 255, 0.52);
      border-color: rgba(230, 236, 255, 0.78);
    }

    .gf-led.is-firing {
      background: var(--accent-yellow, #F2EC8B) !important;
      border-color: var(--accent-yellow, #F2EC8B) !important;
      box-shadow: 0 0 8px rgba(242, 236, 139, 0.9);
    }

    .gf-gene-product-col {
      display: none;
      color: var(--ink-muted, rgba(230,236,255,0.48));
      max-width: 180px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .gf-comp {
      flex: 0 0 auto;
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 6px 7px;
      border-top: 1px solid var(--line, rgba(230,236,255,0.18));
      background: var(--bg-recess, #04061B);
    }

    .gf-comp-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 8.5px;
      color: var(--ink-muted, rgba(230,236,255,0.5));
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .gf-comp-bar {
      display: flex;
      width: 100%;
      height: 8px;
      background: rgba(230, 236, 255, 0.06);
      border: 1px solid var(--line-soft, rgba(230,236,255,0.15));
      overflow: hidden;
    }

    .gf-comp-seg {
      height: 100%;
      transition: width 180ms ease;
    }

    .gf-comp-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 7px;
      font-size: 8.5px;
      font-variant-numeric: tabular-nums;
    }

    .gf-comp-stats {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 3px;
    }

    .gf-stat {
      display: flex;
      flex-direction: column;
      gap: 1px;
      padding: 3px 4px;
      border: 1px solid var(--line-soft, rgba(230,236,255,0.1));
      background: rgba(230, 236, 255, 0.025);
    }

    .gf-stat-k {
      font-size: 7.5px;
      letter-spacing: 0.07em;
      color: var(--ink-muted, rgba(230,236,255,0.45));
      text-transform: uppercase;
    }

    .gf-stat-v {
      font-size: 9.5px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--ink, #E6ECFF);
    }

    .gf-preview-strip {
      padding: 3px 5px;
      font-size: 8.5px;
      letter-spacing: 0.05em;
      white-space: nowrap;
      overflow-x: auto;
      background: rgba(230, 236, 255, 0.02);
      border: 1px solid var(--line-soft, rgba(230,236,255,0.09));
    }

    /* Right Column: Phonosomic Core */
    .gf-core-body {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 6px 7px;
      overflow-y: auto;
    }

    .gf-mapper-block {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 5px 6px;
      background: var(--bg-recess, #04061B);
      border: 1px solid var(--line-soft, rgba(230,236,255,0.12));
    }

    .gf-mapper-row {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }

    .gf-map-slot {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 3px 1px 5px;
      border: 1px solid var(--line, rgba(230,236,255,0.2));
      background: rgba(230, 236, 255, 0.03);
      font-size: 9.5px;
      font-weight: 700;
    }

    .gf-map-slot select {
      background: transparent;
      color: var(--accent-yellow, #F2EC8B);
      border: 0;
      font-family: inherit;
      font-size: 9.5px;
      font-weight: 700;
      padding: 1px 0;
      cursor: pointer;
      outline: none;
    }

    .gf-map-slot select option {
      background: #080B32;
      color: #E6ECFF;
    }

    .gf-eq {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 9.5px;
      font-variant-numeric: tabular-nums;
      color: var(--ink-dim, rgba(230,236,255,0.75));
      border-top: 1px solid var(--line-soft, rgba(230,236,255,0.09));
      padding-top: 3px;
    }

    .gf-eq-main strong {
      color: var(--accent-yellow, #F2EC8B);
    }

    .gf-matrix-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 8.5px;
      color: var(--ink-muted, rgba(230,236,255,0.52));
      letter-spacing: 0.07em;
      text-transform: uppercase;
    }

    .gf-matrix {
      display: grid;
      grid-template-columns: repeat(8, minmax(0, 1fr));
      gap: 2px;
      width: 100%;
    }

    .gf-cell {
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: stretch;
      gap: 1px;
      min-width: 0;
      height: 28px;
      padding: 2px 2px;
      background: var(--bg-recess, #04061B);
      border: 1px solid rgba(230, 236, 255, 0.14);
      color: var(--ink, #E6ECFF);
      font-family: inherit;
      cursor: pointer;
      border-radius: 0;
      transition: border-color 90ms ease, background-color 90ms ease, color 90ms ease;
    }

    .gf-cell:hover {
      border-color: var(--line-bright, rgba(230,236,255,0.55));
      background: rgba(230, 236, 255, 0.09);
    }

    .gf-cell.is-stop {
      border-style: dashed;
      border-color: rgba(230, 236, 255, 0.34);
      background: rgba(230, 236, 255, 0.03);
    }

    .gf-cell.is-firing {
      background: var(--accent-yellow, #F2EC8B) !important;
      border-color: var(--accent-yellow, #F2EC8B) !important;
      color: #060824 !important;
      box-shadow: 0 0 9px rgba(242, 236, 139, 0.65);
    }

    .gf-cell.is-firing .gf-cell-triplet,
    .gf-cell.is-firing .gf-cell-dec,
    .gf-cell.is-firing .gf-cell-aa,
    .gf-cell.is-firing .gf-cell-note,
    .gf-cell.is-firing span {
      color: #060824 !important;
    }

    .gf-cell-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1px;
      line-height: 1;
      min-width: 0;
    }

    .gf-cell-triplet {
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.01em;
    }

    .gf-cell-dec {
      font-size: 7px;
      color: var(--ink-muted, rgba(230,236,255,0.48));
      font-variant-numeric: tabular-nums;
    }

    .gf-cell-aa {
      font-size: 6.5px;
      color: var(--ink-muted, rgba(230,236,255,0.5));
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .gf-cell-stop-tag {
      font-size: 6.5px;
      font-weight: 700;
      color: var(--accent-yellow, #F2EC8B);
      letter-spacing: 0.02em;
    }

    .gf-cell-note {
      font-size: 6.5px;
      color: rgba(230, 236, 255, 0.65);
      display: none;
    }

    .gf-ctrl-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 0.95fr);
      gap: 5px;
      padding: 5px 6px;
      background: var(--bg-recess, #04061B);
      border: 1px solid var(--line-soft, rgba(230,236,255,0.12));
    }

    .gf-ctrl {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .gf-ctrl-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font-size: 8px;
      letter-spacing: 0.06em;
      color: var(--ink-muted, rgba(230,236,255,0.55));
      text-transform: uppercase;
      white-space: nowrap;
    }

    .gf-ctrl-label strong {
      color: var(--ink, #E6ECFF);
      font-variant-numeric: tabular-nums;
    }

    .gf-protein-row {
      grid-column: 1 / -1;
      display: flex;
      align-items: center;
      gap: 7px;
      padding-top: 2px;
      border-top: 1px solid var(--line-soft, rgba(230,236,255,0.08));
    }

    .gf-check-label {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 8.5px;
      letter-spacing: 0.06em;
      color: var(--ink-dim, rgba(230,236,255,0.8));
      text-transform: uppercase;
      white-space: nowrap;
      cursor: pointer;
    }

    .gf-check-label input[type="checkbox"] {
      accent-color: #F2EC8B;
      margin: 0;
      width: 11px;
      height: 11px;
      cursor: pointer;
    }

    .gf-slider {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 2px;
      background: rgba(230, 236, 255, 0.24);
      outline: none;
      margin: 4px 0;
      cursor: pointer;
    }

    .gf-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 9px;
      height: 9px;
      background: #E6ECFF;
      border: 1px solid #060824;
      border-radius: 0;
      cursor: pointer;
    }

    .gf-slider::-webkit-slider-thumb:hover {
      background: #F2EC8B;
    }

    .gf-slider::-moz-range-thumb {
      width: 9px;
      height: 9px;
      background: #E6ECFF;
      border: 1px solid #060824;
      border-radius: 0;
      cursor: pointer;
    }

    /* Mutation Lab */
    .gf-mut {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 5px 6px;
      background: var(--bg-recess, #04061B);
      border: 1px solid var(--line-soft, rgba(230,236,255,0.14));
    }

    .gf-mut-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .gf-mut-rate {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 8.5px;
      color: var(--ink-muted, rgba(230,236,255,0.55));
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }

    .gf-mut-rate strong {
      color: var(--accent-yellow, #F2EC8B);
      min-width: 30px;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .gf-mut-btns {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 3px;
    }

    .gf-mut-ticker {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-height: 29px;
      padding: 3px 5px;
      border: 1px solid var(--line-soft, rgba(230,236,255,0.1));
      background: rgba(6, 8, 36, 0.72);
      font-size: 8.5px;
      line-height: 1.25;
      overflow: hidden;
    }

    .gf-mut-line {
      display: flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--ink-dim, rgba(230,236,255,0.7));
    }

    .gf-mut-line.is-latest {
      color: var(--ink, #E6ECFF);
    }

    .gf-mut-op {
      color: var(--accent-yellow, #F2EC8B);
      font-weight: 700;
      flex-shrink: 0;
    }

    /* Spacious Wide Mode expansion */
    @container gf-root (min-width: 820px) {
      .gf-root {
        padding: 10px;
        gap: 8px;
      }
      .gf-body {
        grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.25fr);
        gap: 10px;
      }
      .gf-gene-product-col {
        display: table-cell;
      }
      .gf-gene-sym {
        max-width: 120px;
      }
      .gf-cell {
        height: 36px;
        padding: 3px 5px;
      }
      .gf-cell-triplet {
        font-size: 9.5px;
      }
      .gf-cell-dec {
        font-size: 8px;
      }
      .gf-cell-aa {
        font-size: 7.5px;
      }
      .gf-cell-note {
        display: inline;
      }
    }

    /* Responsive single-column stacking below ~560px */
    @container gf-root (max-width: 560px) {
      .gf-body {
        grid-template-columns: 1fr;
        overflow-y: auto;
      }
      .gf-col {
        overflow: visible;
        min-height: auto;
      }
      .gf-gene-table-wrap {
        max-height: 210px;
      }
      .gf-core-body {
        overflow: visible;
      }
      .gf-cell {
        height: 31px;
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

function getGenomesArray() {
  if (Array.isArray(BUNDLED_GENOMES)) return BUNDLED_GENOMES;
  return Object.values(BUNDLED_GENOMES || {});
}

function findGenome(genomeId) {
  if (!genomeId) return getGenomesArray()[0] || null;
  if (!Array.isArray(BUNDLED_GENOMES) && BUNDLED_GENOMES && BUNDLED_GENOMES[genomeId]) {
    return BUNDLED_GENOMES[genomeId];
  }
  return getGenomesArray().find((g) => g.id === genomeId) || getGenomesArray()[0] || null;
}

function monoTripletHtml(codon) {
  return String(codon || '---')
    .split('')
    .map((b) => `<span style="color:${BASE_SHADE[b] || '#E6ECFF'}">${esc(b)}</span>`)
    .join('');
}

function monoPreviewHtml(seq, maxLen = 45) {
  const clean = String(seq || '').toUpperCase().replace(/[^ACGT]/g, '').slice(0, maxLen);
  if (!clean) return '—';
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    if (i > 0 && i % 3 === 0) out.push(' ');
    const b = clean[i];
    out.push(`<span style="color:${BASE_SHADE[b] || '#E6ECFF'}">${b}</span>`);
  }
  return out.join('');
}

function formatTime(ts) {
  const d = ts ? new Date(ts) : new Date();
  return d.toTimeString().slice(0, 8);
}

export class FaceGenome {
  constructor({ rootEl, state, audioEngine, onStateChange, onToast } = {}) {
    this.rootEl = rootEl;
    this.state = state;
    this.audioEngine = audioEngine;
    this.onStateChange = onStateChange || (() => {});
    this.onToast = onToast || (() => {});

    this._selectedPresetId = state?.genomeId || 'homo_sapiens';
    this._inspectedGeneIndex = null;
    this._drawer = null; // null | 'paste' | 'ncbi'
    this._pasteLabel = 'CUSTOM_DNA';
    this._pasteSeq = '';
    this._ncbiQuery = '';
    this._ncbiResults = [];
    this._ncbiStatus = '';
    this._ncbiError = false;
    this._ncbiSearching = false;
    this._ncbiHasSearched = false;
    this._ncbiLoadingAcc = '';
    this._isLoadingFile = false;
    this._mutationTarget = 'selected';
    this._lastAuditionText = 'Click any cell to audition';

    this._cellByDec = new Map();
    this._flashTimers = new Map();
    this._ledTimers = new Map();
    this._equationEl = null;
    this._lastAuditionEl = null;
    this._mutTickerEl = null;
    this._needsRender = false;
    this._destroyed = false;

    ensureGenomeStyles();

    this._unsubs = [
      bus.on('note:trigger', (payload) => this._handleNoteTrigger(payload)),
      bus.on('mutation:event', (evt) => this._handleMutationEvent(evt)),
      bus.on('genome:loaded', () => {
        if (this._destroyed) return;
        if (this._isVisible()) {
          this._needsRender = false;
          this.render();
        } else {
          this._needsRender = true;
        }
      }),
      bus.on('track:selected', (payload) => {
        if (this._destroyed) return;
        if (payload && Number.isInteger(payload.trackId)) {
          this._inspectedGeneIndex = null;
          if (this._isVisible()) {
            this.render();
          } else {
            this._needsRender = true;
          }
        }
      }),
    ];
  }

  _isVisible() {
    return this.state?.activeFace === 'genome' || Boolean(this.state?.cubeOrbit);
  }

  _toast(msg, kind = 'info') {
    if (typeof this.onToast === 'function') this.onToast(msg, kind);
  }

  _getSelectedTrack() {
    const idx = Math.max(0, Math.min(7, Number(this.state?.selectedTrackId ?? 0)));
    return this.state?.tracks?.[idx] || this.state?.tracks?.[0];
  }

  _getBaseMap() {
    const bm = this.state?.algo?.baseMap;
    if (bm && BASES.every((b) => Number.isInteger(bm[b]) && bm[b] >= 0 && bm[b] <= 3)) {
      return bm;
    }
    return { A: 0, C: 1, G: 2, T: 3 };
  }

  _getCurrentGenes() {
    if (Array.isArray(this.state?.loadedGenes) && this.state.loadedGenes.length > 0) {
      return this.state.loadedGenes;
    }
    return findGenome(this.state?.genomeId)?.genes || [];
  }

  _findAssignedTrack(geneObj) {
    const tracks = this.state?.tracks || [];
    if (!geneObj) return null;
    const seq = String(geneObj.sequence || '');
    const exact = tracks.find(
      (tr) => tr.gene === geneObj.gene && tr.sequence && (tr.wildTypeSequence === seq || tr.sequence === seq)
    );
    if (exact) return exact;
    return tracks.find((tr) => tr.gene === geneObj.gene && tr.sequence) || null;
  }

  _getInspectedSource() {
    const genes = this._getCurrentGenes();
    if (
      this._inspectedGeneIndex !== null &&
      this._inspectedGeneIndex >= 0 &&
      this._inspectedGeneIndex < genes.length
    ) {
      const g = genes[this._inspectedGeneIndex];
      const assigned = this._findAssignedTrack(g);
      return {
        label: g.gene || `GENE_${this._inspectedGeneIndex + 1}`,
        sequence: assigned?.sequence || g.sequence || '',
        trackId: assigned ? assigned.id : null,
      };
    }

    const selTrack = this._getSelectedTrack();
    if (selTrack?.sequence) {
      return {
        label: selTrack.gene || `T${selTrack.id + 1}`,
        sequence: selTrack.sequence,
        trackId: selTrack.id,
      };
    }

    const first = genes[0];
    if (first?.sequence) {
      return {
        label: first.gene || 'GENE_1',
        sequence: first.sequence,
        trackId: this._findAssignedTrack(first)?.id ?? null,
      };
    }
    return { label: '—', sequence: '', trackId: null };
  }

  _safeStats(seq) {
    const clean = String(seq || '').toUpperCase().replace(/[^ACGT]/g, '');
    if (!clean) {
      return {
        lengthBp: 0,
        codons: 0,
        gcPct: 0,
        counts: { A: 0, C: 0, G: 0, T: 0 },
        pcts: { A: 25, C: 25, G: 25, T: 25 },
        startCodons: 0,
        stopCodons: 0,
      };
    }
    const s = computeSequenceStats(clean);
    return {
      lengthBp: s.lengthBp ?? clean.length,
      codons: s.codons ?? Math.floor(clean.length / 3),
      gcPct: Number(s.gcPct ?? 0),
      counts: s.counts || { A: 0, C: 0, G: 0, T: 0 },
      pcts: s.pcts || { A: 0, C: 0, G: 0, T: 0 },
      startCodons: s.startCodons ?? 0,
      stopCodons: s.stopCodons ?? 0,
    };
  }

  _getCurrentCodon(overridePayload = null) {
    if (overridePayload && /^[ACGT]{3}$/.test(overridePayload.codon || '')) {
      return overridePayload.codon;
    }
    const track = this._getSelectedTrack();
    if (track?.sequence && track.sequence.length >= 3) {
      try {
        const res = evaluateEventWindow(
          track.sequence,
          overridePayload?.playheadBase ?? track.playheadBase ?? track.loopStart ?? 0,
          track,
          this.state?.algo || {},
          this.state?.transport || {}
        );
        const c1 = res?.windowCodons?.[0]?.codon;
        if (/^[ACGT]{3}$/.test(c1 || '')) return c1;
      } catch {
        // fallback below
      }
    }
    return 'ATG';
  }

  _buildEquationHtml(codonOverride = null) {
    const baseMap = this._getBaseMap();
    const codon = /^[ACGT]{3}$/.test(codonOverride || '') ? codonOverride : this._getCurrentCodon();
    const x = baseMap[codon[0]] ?? 0;
    const y = baseMap[codon[1]] ?? 0;
    const z = baseMap[codon[2]] ?? 0;
    const dec = x * 16 + y * 4 + z;
    const aa = CODON_AMINO_ACIDS[codon] || '—';
    return `
      <span class="gf-eq-main">${monoTripletHtml(codon)} → <strong>${x}</strong>·16 + <strong>${y}</strong>·4 + <strong>${z}</strong> = <strong>${String(dec).padStart(2, '0')}</strong></span>
      <span style="color:var(--ink-muted,rgba(230,236,255,0.5))">${esc(aa)}</span>
    `;
  }

  _buildMutTickerHtml() {
    const log = Array.isArray(this.state?.mutationLog) ? this.state.mutationLog.slice(0, 2) : [];
    if (!log.length) {
      return `<div class="gf-mut-line" data-role="mut-empty" style="color:var(--ink-muted,rgba(230,236,255,0.42))">No mutations yet — select target &amp; apply op.</div>`;
    }
    return log
      .map((entry, idx) => {
        const op = String(entry.op || 'snp').toUpperCase();
        const gene = entry.gene || (Number.isInteger(entry.trackId) ? `T${entry.trackId + 1}` : 'DNA');
        const diff = entry.fromCodon && entry.toCodon ? ` ${entry.fromCodon}→${entry.toCodon}` : '';
        const desc = entry.description || op;
        return `
          <div class="gf-mut-line ${idx === 0 ? 'is-latest' : ''}" title="${esc(`${gene}: ${desc}${diff}`)}">
            <span style="color:var(--ink-muted,rgba(230,236,255,0.45));flex-shrink:0">${esc(formatTime(entry.timestamp))}</span>
            <span class="gf-mut-op">[${esc(op)}]</span>
            <strong style="flex-shrink:0">${esc(gene)}</strong>
            <span style="overflow:hidden;text-overflow:ellipsis">${esc(desc)}${esc(diff)}</span>
          </div>
        `;
      })
      .join('');
  }

  _applyLoadedGenome(genomeOrGenes, label) {
    applyGenomeToState(this.state, genomeOrGenes);
    this._selectedPresetId = this.state.genomeId || this._selectedPresetId;
    this._inspectedGeneIndex = null;
    const count = this.state.loadedGenes?.length || 0;
    bus.emit('genome:loaded', { genomeId: this.state.genomeId, count });
    this._toast(`Loaded ${label} (${count} CDS)`, 'success');
    this.onStateChange('genome');
    this.render();
  }

  _assignGeneToTrack(geneIdx, targetTrackId) {
    const genes = this._getCurrentGenes();
    const g = genes[geneIdx];
    const track = this.state?.tracks?.[targetTrackId];
    if (!g || !track) return;

    const seq = String(g.sequence || '').toUpperCase().replace(/[^ACGT]/g, '');
    track.gene = g.gene || `GENE_${geneIdx + 1}`;
    track.product = g.product || 'Loaded coding sequence';
    track.sequence = seq;
    track.wildTypeSequence = seq;
    track.loopStart = 0;
    track.loopEnd = seq.length;
    track.playheadBase = 0;
    track.loopCount = 0;
    track.enabled = true;

    this.state.selectedTrackId = targetTrackId;
    this._inspectedGeneIndex = geneIdx;
    bus.emit('genome:loaded', { genomeId: this.state.genomeId, trackId: targetTrackId });
    this.onStateChange('track');
    this.render();
  }

  _handleLoadPreset() {
    const genome = findGenome(this._selectedPresetId);
    if (!genome) return;
    this._applyLoadedGenome(genome, genome.name || genome.scientificName || genome.id);
  }

  async _handleFile(file) {
    if (!file || this._isLoadingFile) return;
    this._isLoadingFile = true;
    const topbar = this.rootEl?.querySelector('[data-role="dropzone"]');
    if (topbar) topbar.classList.add('is-drag-over');

    try {
      const genes = await parseGenomicFile(file);
      if (this._destroyed) return;
      if (!Array.isArray(genes) || genes.length === 0) {
        throw new Error('No valid ATCG sequences parsed.');
      }
      const cleanName = file.name || 'UPLOAD';
      this._applyLoadedGenome(
        {
          id: `file_${cleanName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)}`,
          name: cleanName,
          scientificName: cleanName,
          description: `${genes.length} parsed sequence(s)`,
          genes,
        },
        cleanName
      );
    } catch (err) {
      if (this._destroyed) return;
      this._toast(`File error: ${err?.message || String(err)}`, 'error');
    } finally {
      this._isLoadingFile = false;
      this.rootEl?.querySelector('[data-role="dropzone"]')?.classList.remove('is-drag-over');
    }
  }

  _handlePasteLoad() {
    const label = (this._pasteLabel || 'CUSTOM_DNA').trim() || 'CUSTOM_DNA';
    const raw = this._pasteSeq || '';
    const sanitized = raw.toUpperCase().replace(/[^ACGT]/g, '');
    if (sanitized.length < 3) {
      this._toast('Need at least 3 valid A/C/G/T bases.', 'error');
      return;
    }
    try {
      const parsed = parseRawDNA(raw, label);
      if (!Array.isArray(parsed) || parsed.length === 0 || !parsed[0].sequence) {
        throw new Error('Unable to parse raw DNA.');
      }
      this._drawer = null;
      this._applyLoadedGenome(
        {
          id: `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
          name: label,
          scientificName: label,
          description: 'Custom pasted nucleotide sequence',
          genes: parsed,
        },
        label
      );
    } catch (err) {
      this._toast(`Paste error: ${err?.message || String(err)}`, 'error');
    }
  }

  async _handleNcbiSearch() {
    const query = this._ncbiQuery.trim();
    if (!query || this._ncbiSearching) return;

    this._ncbiSearching = true;
    this._ncbiHasSearched = true;
    this._ncbiError = false;
    this._ncbiStatus = 'Searching NCBI RefSeq…';
    this._updateNcbiDom();

    try {
      const results = await searchNCBI(query);
      if (this._destroyed) return;
      this._ncbiResults = Array.isArray(results) ? results : [];
      this._ncbiError = false;
      this._ncbiStatus =
        this._ncbiResults.length === 0
          ? 'No RefSeq hits found.'
          : `${this._ncbiResults.length} RefSeq hit(s)`;
    } catch (err) {
      if (this._destroyed) return;
      this._ncbiResults = [];
      this._ncbiError = true;
      this._ncbiStatus = `Offline: ${err?.message || 'NCBI Entrez unreachable.'}`;
    } finally {
      this._ncbiSearching = false;
      if (!this._destroyed) this._updateNcbiDom();
    }
  }

  async _handleNcbiLoad(accession) {
    if (!accession || this._ncbiLoadingAcc) return;
    this._ncbiLoadingAcc = accession;
    this._ncbiError = false;
    this._ncbiStatus = `Fetching ${accession}…`;
    this._updateNcbiDom();

    try {
      const genes = await fetchNCBISequence(accession);
      if (this._destroyed) return;
      if (!Array.isArray(genes) || genes.length === 0) {
        throw new Error('No coding sequence found in accession.');
      }
      this._ncbiLoadingAcc = '';
      this._drawer = null;
      this._applyLoadedGenome(
        {
          id: `ncbi_${accession}`,
          name: accession,
          scientificName: `NCBI RefSeq ${accession}`,
          description: genes[0]?.product || 'Fetched from NCBI Entrez',
          genes,
        },
        accession
      );
    } catch (err) {
      if (this._destroyed) return;
      this._ncbiLoadingAcc = '';
      this._ncbiError = true;
      this._ncbiStatus = `Offline: ${err?.message || 'Unable to fetch sequence.'}`;
      this._toast(`NCBI error: ${err?.message || 'Offline'}`, 'error');
      this._updateNcbiDom();
    }
  }

  _renderNcbiResultsInner() {
    if (!this._ncbiHasSearched && !this._ncbiSearching && !this._ncbiError) {
      return '';
    }
    if (this._ncbiSearching) {
      return `<div class="gf-ncbi-status">Searching NCBI RefSeq…</div>`;
    }
    if (!this._ncbiResults.length) {
      const msg = this._ncbiStatus || 'No RefSeq hits found.';
      return `<div class="gf-ncbi-status ${this._ncbiError ? 'is-error' : ''}">${esc(msg)}</div>`;
    }
    return this._ncbiResults
      .map((item) => {
        const acc = item.accession || item.accessionVersion || item.id || '';
        const title = item.title || item.name || acc;
        const len = Number(item.lengthBp ?? item.length ?? item.slen ?? 0);
        const isLoading = this._ncbiLoadingAcc === acc && acc !== '';
        return `
          <div class="gf-ncbi-item">
            <div class="gf-ncbi-meta">
              <div style="display:flex;align-items:center;gap:5px">
                <span class="gf-ncbi-acc">${esc(acc)}</span>
                ${len > 0 ? `<span class="gf-badge">${len.toLocaleString()} bp</span>` : ''}
              </div>
              <div class="gf-ncbi-title" title="${esc(title)}">${esc(title)}</div>
            </div>
            <button
              type="button"
              class="gf-btn gf-btn-xs gf-btn-accent"
              data-action="ncbi-load"
              data-accession="${esc(acc)}"
              ${isLoading || !acc ? 'disabled' : ''}
            >${isLoading ? '…' : 'LOAD'}</button>
          </div>
        `;
      })
      .join('');
  }

  _updateNcbiDom() {
    if (!this.rootEl) return;
    const statusEl = this.rootEl.querySelector('[data-role="ncbi-status"]');
    if (statusEl) {
      const showStatus = Boolean(this._ncbiStatus && this._ncbiResults.length > 0);
      statusEl.textContent = showStatus ? this._ncbiStatus : '';
      statusEl.style.display = showStatus ? 'block' : 'none';
      statusEl.classList.toggle('is-error', this._ncbiError);
    }
    const listEl = this.rootEl.querySelector('[data-role="ncbi-results"]');
    if (listEl) {
      listEl.innerHTML = this._renderNcbiResultsInner();
      listEl.querySelectorAll('[data-action="ncbi-load"]').forEach((btn) => {
        btn.addEventListener('click', () => this._handleNcbiLoad(btn.dataset.accession));
      });
    }
    const searchBtn = this.rootEl.querySelector('[data-action="ncbi-search"]');
    if (searchBtn) {
      searchBtn.disabled = this._ncbiSearching;
      searchBtn.textContent = this._ncbiSearching ? '…' : 'SEARCH';
    }
  }

  _flashCell(dec) {
    const cell = this._cellByDec.get(Number(dec));
    if (!cell) return;
    cell.classList.add('is-firing');
    const prev = this._flashTimers.get(dec);
    if (prev) clearTimeout(prev);
    this._flashTimers.set(
      dec,
      setTimeout(() => {
        if (this._destroyed) return;
        cell.classList.remove('is-firing');
      }, 220)
    );
  }

  _flashTrackLed(trackId) {
    if (!this.rootEl) return;
    const leds = this.rootEl.querySelectorAll(`[data-track-led="${trackId}"]`);
    if (!leds.length) return;
    leds.forEach((el) => el.classList.add('is-firing'));
    const prev = this._ledTimers.get(trackId);
    if (prev) clearTimeout(prev);
    this._ledTimers.set(
      trackId,
      setTimeout(() => {
        if (this._destroyed || !this.rootEl) return;
        this.rootEl.querySelectorAll(`[data-track-led="${trackId}"]`).forEach((el) => {
          el.classList.remove('is-firing');
        });
      }, 170)
    );
  }

  _handleNoteTrigger(payload) {
    if (this._destroyed || !payload || !this._isVisible()) return;
    const tid = Number(payload.trackId);
    if (Number.isInteger(tid)) this._flashTrackLed(tid);

    if (Number.isFinite(payload.dec)) {
      this._flashCell(payload.dec);
    } else if (payload.codon) {
      this._flashCell(codonToDecimal(payload.codon, this._getBaseMap()));
    }

    if (tid === Number(this.state?.selectedTrackId ?? 0) && this._equationEl && payload.codon) {
      this._equationEl.innerHTML = this._buildEquationHtml(payload.codon);
    }
  }

  _handleMutationEvent() {
    if (this._destroyed || !this._mutTickerEl) return;
    this._mutTickerEl.innerHTML = this._buildMutTickerHtml();
  }

  _reassignBase(base, newVal) {
    const targetVal = Math.max(0, Math.min(3, Number(newVal)));
    if (!this.state.algo.baseMap) {
      this.state.algo.baseMap = { A: 0, C: 1, G: 2, T: 3 };
    }
    const map = this.state.algo.baseMap;
    const oldVal = map[base];
    if (oldVal === targetVal) return;

    const otherBase = BASES.find((b) => b !== base && map[b] === targetVal);
    if (otherBase) map[otherBase] = oldVal;
    map[base] = targetVal;
    this.onStateChange('algo');
    this.render();
  }

  async _auditionCell(dec) {
    const baseMap = this._getBaseMap();
    const codon = decimalToCodon(dec, baseMap);
    const aa = CODON_AMINO_ACIDS[codon] || '—';
    const track = this._getSelectedTrack();
    const transport = this.state?.transport || {};
    const q = quantizeToScale(
      dec,
      transport.scaleId || 'dorian',
      transport.rootMidi ?? 50,
      track?.octave ?? 0,
      transport.octaveSpan ?? 3
    );

    this._flashCell(dec);
    this._lastAuditionText = `${codon} [${String(dec).padStart(2, '0')}] ${aa} · ${q.noteName} ${q.freqHz.toFixed(1)} Hz`;
    if (this._lastAuditionEl) {
      this._lastAuditionEl.textContent = this._lastAuditionText;
    }
    if (this._equationEl) {
      this._equationEl.innerHTML = this._buildEquationHtml(codon);
    }

    if (this.audioEngine && track) {
      try {
        if (typeof this.audioEngine.ensureRunning === 'function') {
          await this.audioEngine.ensureRunning();
        }
        if (typeof this.audioEngine.auditionCodon === 'function') {
          this.audioEngine.auditionCodon(track, q.freqHz, 95, 0.35);
        }
      } catch {
        this._toast('Audio engine unavailable — click anywhere to unlock.', 'error');
      }
    }
  }

  _runMutation(op) {
    const tracks =
      this._mutationTarget === 'all'
        ? (this.state?.tracks || []).filter((tr) => tr.enabled && tr.sequence)
        : [this._getSelectedTrack()].filter((tr) => tr && tr.sequence);

    if (tracks.length === 0) {
      this._toast('No loaded DNA sequence to mutate.', 'error');
      return;
    }

    let lastDesc = '';
    for (const track of tracks) {
      const result = mutateSequence(track.sequence, op, {
        wildType: track.wildTypeSequence || track.sequence,
        shift: 1,
      });
      if (!result?.sequence) continue;
      track.sequence = result.sequence;
      if (track.loopEnd === 0 || track.loopEnd > track.sequence.length || op === 'revert') {
        track.loopEnd = track.sequence.length;
      }
      if (track.loopStart >= track.loopEnd) track.loopStart = 0;
      if (track.playheadBase >= track.loopEnd) track.playheadBase = track.loopStart;

      const entry = {
        timestamp: Date.now(),
        trackId: track.id,
        gene: track.gene,
        op,
        description: result.description || op,
        index: result.index,
        fromBase: result.fromBase,
        toBase: result.toBase,
        fromCodon: result.fromCodon,
        toCodon: result.toCodon,
      };
      if (!Array.isArray(this.state.mutationLog)) this.state.mutationLog = [];
      this.state.mutationLog.unshift(entry);
      if (this.state.mutationLog.length > 60) {
        this.state.mutationLog.length = 60;
      }
      lastDesc = `${track.gene}: ${entry.description}`;
      bus.emit('mutation:event', entry);
    }

    if (lastDesc) {
      this._toast(`Mutated — ${lastDesc}`, 'success');
    }
    this.onStateChange('mutation');
    if (this._equationEl) {
      this._equationEl.innerHTML = this._buildEquationHtml();
    }
    if (this._mutTickerEl) {
      this._mutTickerEl.innerHTML = this._buildMutTickerHtml();
    }
  }

  _renderDrawerHtml() {
    if (this._drawer === 'paste') {
      const cleanLen = this._pasteSeq.toUpperCase().replace(/[^ACGT]/g, '').length;
      return `
        <div class="gf-drawer">
          <div class="gf-drawer-head">
            <span class="gf-drawer-title">Paste Raw DNA</span>
            <div style="display:flex;align-items:center;gap:5px">
              <span class="gf-badge" data-role="paste-count">${cleanLen} bp · ${Math.floor(cleanLen / 3)}c</span>
              <button type="button" class="gf-btn gf-btn-xs" data-action="close-drawer">×</button>
            </div>
          </div>
          <div class="gf-drawer-row">
            <input type="text" class="gf-input" style="flex:1 1 auto" data-role="paste-label" maxlength="32" value="${esc(this._pasteLabel)}" placeholder="CUSTOM_DNA" />
            <button type="button" class="gf-btn gf-btn-accent" data-action="paste-load">LOAD</button>
          </div>
          <textarea class="gf-textarea" data-role="paste-seq" spellcheck="false" placeholder="Paste A/C/G/T sequence or single FASTA block…">${esc(this._pasteSeq)}</textarea>
        </div>
      `;
    }

    if (this._drawer === 'ncbi') {
      const showStatus = Boolean(this._ncbiStatus && this._ncbiResults.length > 0);
      const statusHtml = `<div data-role="ncbi-status" class="gf-ncbi-status ${this._ncbiError ? 'is-error' : ''}" style="display:${showStatus ? 'block' : 'none'}">${esc(showStatus ? this._ncbiStatus : '')}</div>`;
      return `
        <div class="gf-drawer">
          <div class="gf-drawer-head">
            <span class="gf-drawer-title">NCBI RefSeq Search</span>
            <button type="button" class="gf-btn gf-btn-xs" data-action="close-drawer">×</button>
          </div>
          <div class="gf-drawer-row">
            <input type="text" class="gf-input" style="flex:1 1 auto" data-role="ncbi-input" value="${esc(this._ncbiQuery)}" placeholder="e.g. HBB homo sapiens, CFTR, GFP" />
            <button type="button" class="gf-btn gf-btn-accent" data-action="ncbi-search" ${this._ncbiSearching ? 'disabled' : ''}>${this._ncbiSearching ? '…' : 'SEARCH'}</button>
          </div>
          ${statusHtml}
          <div class="gf-ncbi-results" data-role="ncbi-results">${this._renderNcbiResultsInner()}</div>
        </div>
      `;
    }

    return '';
  }

  render() {
    if (!this.rootEl || this._destroyed) return;
    ensureGenomeStyles();

    const genomes = getGenomesArray();
    const selectedPreset = findGenome(this._selectedPresetId) || genomes[0];
    const activeGenome = findGenome(this.state?.genomeId);
    const genes = this._getCurrentGenes();
    const inspected = this._getInspectedSource();
    const stats = this._safeStats(inspected.sequence);
    const selTrack = this._getSelectedTrack();
    const tracks = this.state?.tracks || [];
    const algo = this.state?.algo || {};
    const transport = this.state?.transport || {};
    const baseMap = this._getBaseMap();

    const presetOptionsHtml = genomes
      .map((g) => `<option value="${esc(g.id)}" ${g.id === selectedPreset?.id ? 'selected' : ''}>${esc(g.name || g.id)}</option>`)
      .join('');

    const geneRowsHtml = genes.length
      ? genes
          .map((g, idx) => {
            const gStats = this._safeStats(g.sequence);
            const assigned = this._findAssignedTrack(g);
            const isActive = Boolean(assigned && assigned.enabled);
            const isInspected =
              this._inspectedGeneIndex === idx ||
              (this._inspectedGeneIndex === null && assigned?.id === selTrack?.id);

            const trackOpts = [
              `<option value="-1" ${!assigned ? 'selected' : ''}>—</option>`,
              ...Array.from({ length: 8 }, (_, tid) => `<option value="${tid}" ${assigned?.id === tid ? 'selected' : ''}>T${tid + 1}</option>`),
            ].join('');

            return `
              <tr class="${isActive ? 'is-active' : ''} ${isInspected ? 'is-inspected' : ''}" data-gene-idx="${idx}">
                <td>
                  <select class="gf-select" style="padding:1px 2px;font-size:9px;width:40px" data-action="assign-track" data-gene-idx="${idx}" aria-label="Assign track">${trackOpts}</select>
                </td>
                <td>
                  <button type="button" class="gf-btn gf-btn-xs ${isActive ? 'gf-btn-on' : ''}" data-action="toggle-gene" data-gene-idx="${idx}">${isActive ? 'ON' : 'OFF'}</button>
                </td>
                <td>
                  <button type="button" class="gf-gene-sym" data-action="inspect-gene" data-gene-idx="${idx}" title="${esc(g.product || g.gene || '')}">${esc(g.gene || `GENE_${idx + 1}`)}</button>
                </td>
                <td class="gf-gene-product-col" title="${esc(g.product || '')}">${esc(g.product || '—')}</td>
                <td class="gf-num">${gStats.lengthBp}/${gStats.codons}c</td>
                <td class="gf-num">${gStats.gcPct.toFixed(0)}%</td>
                <td style="text-align:center">
                  <span class="gf-led ${isActive ? 'is-on' : ''}" ${assigned ? `data-track-led="${assigned.id}"` : ''}></span>
                </td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="7" style="text-align:center;padding:12px;color:var(--ink-muted,rgba(230,236,255,0.45))">No CDS loaded.</td></tr>`;

    const compBarHtml = BASES.map((b) => {
      const pct = Math.max(0, Number(stats.pcts?.[b] ?? 0));
      return `<div class="gf-comp-seg" style="width:${pct.toFixed(2)}%;background:${BASE_SHADE[b]}" title="${b}: ${pct.toFixed(1)}%"></div>`;
    }).join('');

    const compLegendHtml = BASES.map((b) => {
      const pct = Number(stats.pcts?.[b] ?? 0);
      return `<span style="color:${BASE_SHADE[b]}"><strong>${b}</strong> ${pct.toFixed(1)}%</span>`;
    }).join('');

    const trackSelectOptions = tracks
      .map((tr) => `<option value="${tr.id}" ${tr.id === selTrack?.id ? 'selected' : ''}>T${tr.id + 1} · ${esc(tr.gene || `G${tr.id + 1}`)}</option>`)
      .join('');

    const mapperHtml = BASES.map((b) => {
      const val = baseMap[b];
      const opts = [0, 1, 2, 3]
        .map((d) => `<option value="${d}" ${val === d ? 'selected' : ''}>${d}</option>`)
        .join('');
      return `
        <label class="gf-map-slot">
          <span style="color:${BASE_SHADE[b]}">${b}</span>
          <span style="color:var(--ink-muted,rgba(230,236,255,0.45));font-size:8px">→</span>
          <select data-base-map="${b}" aria-label="Base ${b} digit">${opts}</select>
        </label>
      `;
    }).join('');

    const scaleLabel = SCALE_LABELS[transport.scaleId || 'dorian'] || transport.scaleId || 'Dorian';

    const matrixCellsHtml = Array.from({ length: 64 }, (_, dec) => {
      const codon = decimalToCodon(dec, baseMap);
      const aa = CODON_AMINO_ACIDS[codon] || '—';
      const isStop = STOP_CODONS.has(codon);
      const q = quantizeToScale(
        dec,
        transport.scaleId || 'dorian',
        transport.rootMidi ?? 50,
        selTrack?.octave ?? 0,
        transport.octaveSpan ?? 3
      );
      return `
        <button
          type="button"
          class="gf-cell ${isStop ? 'is-stop' : ''}"
          data-dec="${dec}"
          title="${esc(`${codon} [${String(dec).padStart(2, '0')}] ${aa} → ${q.noteName} (${q.freqHz.toFixed(1)} Hz)`)}"
        >
          <span class="gf-cell-row">
            <span class="gf-cell-triplet">${monoTripletHtml(codon)}</span>
            <span class="gf-cell-dec">${String(dec).padStart(2, '0')}</span>
          </span>
          <span class="gf-cell-row">
            ${isStop ? `<span class="gf-cell-stop-tag">STOP</span>` : `<span class="gf-cell-aa">${esc(aa)}</span>`}
            <span class="gf-cell-note">${esc(q.noteName)}</span>
          </span>
        </button>
      `;
    }).join('');

    const stopModeOpts = STOP_CODON_MODES.map(
      (mode) => `<option value="${mode}" ${algo.stopCodonMode === mode ? 'selected' : ''}>${esc(STOP_MODE_LABELS[mode] || mode)}</option>`
    ).join('');

    this.rootEl.innerHTML = `
      <div class="gf-root">
        <div class="gf-topbar" data-role="dropzone" title="Drop .fasta, .fa, .gb, .gbk, .bam, or .txt file here">
          <div class="gf-preset-group">
            <select class="gf-select" style="flex:1 1 auto" data-role="preset-select" aria-label="Bundled organism preset">${presetOptionsHtml}</select>
            <button type="button" class="gf-btn gf-btn-accent" data-action="load-preset">LOAD</button>
          </div>
          <div class="gf-drawer-actions">
            <input type="file" data-role="file-input" accept=".fasta,.fa,.fna,.gb,.gbk,.genbank,.bam,.txt" style="display:none" />
            <button type="button" class="gf-btn" data-action="pick-file" title="Import .fasta/.fa/.gb/.gbk/.bam/.txt">FILE / DROP</button>
            <button type="button" class="gf-btn ${this._drawer === 'paste' ? 'gf-btn-accent' : ''}" data-action="toggle-drawer" data-drawer="paste">PASTE DNA</button>
            <button type="button" class="gf-btn ${this._drawer === 'ncbi' ? 'gf-btn-accent' : ''}" data-action="toggle-drawer" data-drawer="ncbi">NCBI SEARCH</button>
          </div>
        </div>

        ${this._renderDrawerHtml()}

        <div class="gf-body">
          <section class="gf-col">
            <div class="gf-col-head">
              <span class="gf-title">GENES / CDS</span>
              <div style="display:flex;align-items:center;gap:4px;min-width:0">
                <span class="gf-badge gf-badge-y" style="max-width:118px;overflow:hidden;text-overflow:ellipsis">${esc(activeGenome?.scientificName || this.state?.genomeId || 'GENOME')}</span>
                <span class="gf-badge">${genes.length}</span>
              </div>
            </div>

            <div class="gf-gene-table-wrap">
              <table class="gf-gene-table">
                <thead>
                  <tr>
                    <th>TRK</th>
                    <th>ST</th>
                    <th>GENE</th>
                    <th class="gf-gene-product-col">PRODUCT</th>
                    <th style="text-align:right">LEN</th>
                    <th style="text-align:right">GC</th>
                    <th style="text-align:center">•</th>
                  </tr>
                </thead>
                <tbody>${geneRowsHtml}</tbody>
              </table>
            </div>

            <div class="gf-comp">
              <div class="gf-comp-head">
                <span>BASE COMPOSITION</span>
                <span style="color:var(--accent-yellow,#F2EC8B)">${esc(inspected.label)}</span>
              </div>
              <div class="gf-comp-bar" role="img" aria-label="Monochrome A C G T composition">${compBarHtml}</div>
              <div class="gf-comp-legend">${compLegendHtml}</div>
              <div class="gf-comp-stats">
                <div class="gf-stat">
                  <span class="gf-stat-k">GC%</span>
                  <span class="gf-stat-v" style="color:var(--accent-yellow,#F2EC8B)">${stats.gcPct.toFixed(1)}%</span>
                </div>
                <div class="gf-stat">
                  <span class="gf-stat-k">ATG</span>
                  <span class="gf-stat-v">${stats.startCodons}</span>
                </div>
                <div class="gf-stat">
                  <span class="gf-stat-k">STOP</span>
                  <span class="gf-stat-v">${stats.stopCodons}</span>
                </div>
                <div class="gf-stat">
                  <span class="gf-stat-k">BP</span>
                  <span class="gf-stat-v">${stats.lengthBp}</span>
                </div>
              </div>
              <div class="gf-preview-strip" title="Inspected sequence preview">${monoPreviewHtml(inspected.sequence, 42)}</div>
            </div>
          </section>

          <section class="gf-col">
            <div class="gf-col-head">
              <span class="gf-title">PHONOSOMIC CORE</span>
              <div style="display:flex;align-items:center;gap:4px">
                <span class="gf-badge">${esc(scaleLabel)}</span>
                <select class="gf-select" style="padding:1px 4px;font-size:9px;max-width:96px" data-role="core-track-select" aria-label="Selected track">${trackSelectOptions}</select>
              </div>
            </div>

            <div class="gf-core-body">
              <div class="gf-mapper-block">
                <div class="gf-mapper-row">
                  ${mapperHtml}
                  <button type="button" class="gf-btn gf-btn-xs" style="margin-left:auto" data-action="reset-map">RESET</button>
                </div>
                <div class="gf-eq" data-role="equation">${this._buildEquationHtml()}</div>
              </div>

              <div class="gf-matrix-head">
                <span>64-CODON MATRIX (8×8)</span>
                <span data-role="last-audition" style="color:var(--accent-yellow,#F2EC8B);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px;text-transform:none;letter-spacing:0.02em">${esc(this._lastAuditionText)}</span>
              </div>

              <div class="gf-matrix" role="grid" aria-label="64-codon audition matrix">${matrixCellsHtml}</div>

              <div class="gf-ctrl-grid">
                <label class="gf-ctrl">
                  <span class="gf-ctrl-label"><span>VEL MIN</span><strong data-val="velMin">${Number(algo.velMin ?? 28)}</strong></span>
                  <input type="range" class="gf-slider" min="0" max="120" step="1" value="${Number(algo.velMin ?? 28)}" data-algo="velMin" />
                </label>
                <label class="gf-ctrl">
                  <span class="gf-ctrl-label"><span>VEL MAX</span><strong data-val="velMax">${Number(algo.velMax ?? 124)}</strong></span>
                  <input type="range" class="gf-slider" min="7" max="127" step="1" value="${Number(algo.velMax ?? 124)}" data-algo="velMax" />
                </label>
                <label class="gf-ctrl">
                  <span class="gf-ctrl-label"><span>STOP RULE</span></span>
                  <select class="gf-select" style="padding:1px 3px;font-size:9px;height:18px" data-algo="stopCodonMode">${stopModeOpts}</select>
                </label>
                <div class="gf-protein-row">
                  <label class="gf-check-label">
                    <input type="checkbox" ${algo.soundProteinMode ? 'checked' : ''} data-algo="soundProteinMode" />
                    <span>Sound-Protein</span>
                  </label>
                  <input type="range" class="gf-slider" style="flex:1 1 auto" min="0" max="1" step="0.01" value="${Number(algo.soundProteinDepth ?? 0.45)}" data-algo="soundProteinDepth" aria-label="Sound-Protein depth" />
                  <span data-val="soundProteinDepth" style="font-size:8.5px;min-width:28px;text-align:right;font-variant-numeric:tabular-nums">${Math.round(Number(algo.soundProteinDepth ?? 0.45) * 100)}%</span>
                </div>
              </div>

              <div class="gf-mut">
                <div class="gf-mut-head">
                  <span class="gf-title" style="font-size:8.5px;color:var(--accent-yellow,#F2EC8B)">MUTATION LAB</span>
                  <div style="display:flex;align-items:center;gap:5px">
                    <select class="gf-select" style="padding:1px 3px;font-size:8.5px;height:18px" data-role="mut-target" aria-label="Mutation target">
                      <option value="selected" ${this._mutationTarget === 'selected' ? 'selected' : ''}>Selected (${esc(selTrack?.gene || `T${(selTrack?.id ?? 0) + 1}`)})</option>
                      <option value="all" ${this._mutationTarget === 'all' ? 'selected' : ''}>All Active</option>
                    </select>
                  </div>
                </div>
                <div class="gf-mut-rate">
                  <span style="white-space:nowrap">SNP RATE %</span>
                  <input type="range" class="gf-slider" style="flex:1 1 auto" min="0" max="25" step="0.5" value="${Number(algo.mutationRate ?? 0)}" data-algo="mutationRate" aria-label="SNP mutation rate" />
                  <strong data-val="mutationRate">${Number(algo.mutationRate ?? 0)}%</strong>
                </div>
                <div class="gf-mut-btns">
                  ${Object.entries(MUT_OP_LABELS)
                    .map(([op, label]) => `<button type="button" class="gf-btn gf-btn-xs ${op === 'snp' ? 'gf-btn-accent' : ''}" data-mut-op="${op}">${label}</button>`)
                    .join('')}
                </div>
                <div class="gf-mut-ticker" data-role="mut-ticker">${this._buildMutTickerHtml()}</div>
              </div>
            </div>
          </section>
        </div>
      </div>
    `;

    this._equationEl = this.rootEl.querySelector('[data-role="equation"]');
    this._lastAuditionEl = this.rootEl.querySelector('[data-role="last-audition"]');
    this._mutTickerEl = this.rootEl.querySelector('[data-role="mut-ticker"]');

    this._cellByDec.clear();
    this.rootEl.querySelectorAll('.gf-cell[data-dec]').forEach((el) => {
      this._cellByDec.set(Number(el.dataset.dec), el);
    });

    this._bindEvents();
  }

  _bindEvents() {
    if (!this.rootEl) return;

    this.rootEl.querySelector('[data-role="preset-select"]')?.addEventListener('change', (e) => {
      this._selectedPresetId = e.target.value;
    });

    this.rootEl.querySelector('[data-action="load-preset"]')?.addEventListener('click', () => {
      this._handleLoadPreset();
    });

    const dropzone = this.rootEl.querySelector('[data-role="dropzone"]');
    const fileInput = this.rootEl.querySelector('[data-role="file-input"]');
    this.rootEl.querySelector('[data-action="pick-file"]')?.addEventListener('click', () => {
      fileInput?.click();
    });
    fileInput?.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) this._handleFile(file);
      fileInput.value = '';
    });

    if (dropzone) {
      ['dragenter', 'dragover'].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.add('is-drag-over');
        });
      });
      ['dragleave', 'drop'].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.remove('is-drag-over');
        });
      });
      dropzone.addEventListener('drop', (e) => {
        const file = e.dataTransfer?.files?.[0];
        if (file) this._handleFile(file);
      });
    }

    this.rootEl.querySelectorAll('[data-action="toggle-drawer"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.drawer;
        this._drawer = this._drawer === target ? null : target;
        this.render();
      });
    });

    this.rootEl.querySelector('[data-action="close-drawer"]')?.addEventListener('click', () => {
      this._drawer = null;
      this.render();
    });

    // Paste drawer
    const pasteLabel = this.rootEl.querySelector('[data-role="paste-label"]');
    const pasteSeq = this.rootEl.querySelector('[data-role="paste-seq"]');
    const pasteCount = this.rootEl.querySelector('[data-role="paste-count"]');
    pasteLabel?.addEventListener('input', (e) => {
      this._pasteLabel = e.target.value;
    });
    pasteSeq?.addEventListener('input', (e) => {
      this._pasteSeq = e.target.value;
      const n = this._pasteSeq.toUpperCase().replace(/[^ACGT]/g, '').length;
      if (pasteCount) pasteCount.textContent = `${n} bp · ${Math.floor(n / 3)}c`;
    });
    this.rootEl.querySelector('[data-action="paste-load"]')?.addEventListener('click', () => {
      this._handlePasteLoad();
    });

    // NCBI drawer
    const ncbiInput = this.rootEl.querySelector('[data-role="ncbi-input"]');
    ncbiInput?.addEventListener('input', (e) => {
      this._ncbiQuery = e.target.value;
    });
    ncbiInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._handleNcbiSearch();
      }
    });
    this.rootEl.querySelector('[data-action="ncbi-search"]')?.addEventListener('click', () => {
      this._handleNcbiSearch();
    });
    this.rootEl.querySelectorAll('[data-action="ncbi-load"]').forEach((btn) => {
      btn.addEventListener('click', () => this._handleNcbiLoad(btn.dataset.accession));
    });

    // Gene Table
    this.rootEl.querySelectorAll('[data-action="assign-track"]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const geneIdx = Number(sel.dataset.geneIdx);
        const tid = Number(e.target.value);
        if (tid >= 0 && tid < 8) {
          this._assignGeneToTrack(geneIdx, tid);
        } else {
          const g = this._getCurrentGenes()[geneIdx];
          const assigned = this._findAssignedTrack(g);
          if (assigned) {
            assigned.enabled = false;
            this.onStateChange('track');
            this.render();
          }
        }
      });
    });

    this.rootEl.querySelectorAll('[data-action="toggle-gene"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const geneIdx = Number(btn.dataset.geneIdx);
        const g = this._getCurrentGenes()[geneIdx];
        const assigned = this._findAssignedTrack(g);
        if (assigned) {
          assigned.enabled = !assigned.enabled;
          this.onStateChange('track');
          this.render();
        } else {
          const tracks = this.state?.tracks || [];
          const free = tracks.find((tr) => !tr.enabled) || this._getSelectedTrack();
          this._assignGeneToTrack(geneIdx, free ? free.id : 0);
        }
      });
    });

    this.rootEl.querySelectorAll('[data-action="inspect-gene"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const geneIdx = Number(btn.dataset.geneIdx);
        this._inspectedGeneIndex = geneIdx;
        const g = this._getCurrentGenes()[geneIdx];
        const assigned = this._findAssignedTrack(g);
        if (assigned) {
          this.state.selectedTrackId = assigned.id;
          this.onStateChange('selectTrack');
        }
        this.render();
      });
    });

    // Phonosomic Core
    this.rootEl.querySelector('[data-role="core-track-select"]')?.addEventListener('change', (e) => {
      this.state.selectedTrackId = Number(e.target.value);
      this._inspectedGeneIndex = null;
      this.onStateChange('selectTrack');
      this.render();
    });

    this.rootEl.querySelectorAll('[data-base-map]').forEach((sel) => {
      sel.addEventListener('change', () => {
        this._reassignBase(sel.dataset.baseMap, Number(sel.value));
      });
    });

    this.rootEl.querySelector('[data-action="reset-map"]')?.addEventListener('click', () => {
      this.state.algo.baseMap = { A: 0, C: 1, G: 2, T: 3 };
      this.onStateChange('algo');
      this.render();
    });

    this.rootEl.querySelectorAll('.gf-cell[data-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._auditionCell(Number(btn.dataset.dec));
      });
    });

    this.rootEl.querySelectorAll('[data-algo]').forEach((el) => {
      const key = el.dataset.algo;
      const evtName = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(evtName, () => {
        const algo = this.state.algo;
        if (key === 'velMin') {
          const val = Math.min(Number(el.value), Number(algo.velMax ?? 124));
          algo.velMin = val;
          el.value = String(val);
          const v = this.rootEl.querySelector('[data-val="velMin"]');
          if (v) v.textContent = String(val);
        } else if (key === 'velMax') {
          const val = Math.max(Number(el.value), Number(algo.velMin ?? 28));
          algo.velMax = val;
          el.value = String(val);
          const v = this.rootEl.querySelector('[data-val="velMax"]');
          if (v) v.textContent = String(val);
        } else if (key === 'stopCodonMode') {
          algo.stopCodonMode = el.value;
        } else if (key === 'soundProteinMode') {
          algo.soundProteinMode = Boolean(el.checked);
        } else if (key === 'soundProteinDepth') {
          algo.soundProteinDepth = Number(el.value);
          const v = this.rootEl.querySelector('[data-val="soundProteinDepth"]');
          if (v) v.textContent = `${Math.round(algo.soundProteinDepth * 100)}%`;
        } else if (key === 'mutationRate') {
          algo.mutationRate = Number(el.value);
          const v = this.rootEl.querySelector('[data-val="mutationRate"]');
          if (v) v.textContent = `${algo.mutationRate}%`;
        }
        this.onStateChange('algo');
      });
    });

    this.rootEl.querySelector('[data-role="mut-target"]')?.addEventListener('change', (e) => {
      this._mutationTarget = e.target.value === 'all' ? 'all' : 'selected';
    });

    this.rootEl.querySelectorAll('[data-mut-op]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._runMutation(btn.dataset.mutOp);
      });
    });
  }

  updateLang() {
    this.render();
  }

  onShow() {
    if (!this._cellByDec.size || this._needsRender) {
      this._needsRender = false;
      this.render();
    } else if (this._mutTickerEl) {
      this._mutTickerEl.innerHTML = this._buildMutTickerHtml();
    }
  }

  onHide() {
    // No continuous rAF loops on FaceGenome; timers clean up naturally.
  }

  resize() {
    // Pure CSS grid with @container queries adapts automatically.
  }

  destroy() {
    this._destroyed = true;
    for (const timer of this._flashTimers.values()) clearTimeout(timer);
    this._flashTimers.clear();
    for (const timer of this._ledTimers.values()) clearTimeout(timer);
    this._ledTimers.clear();
    for (const unsub of this._unsubs) {
      if (typeof unsub === 'function') unsub();
    }
    this._unsubs = [];
  }
}
