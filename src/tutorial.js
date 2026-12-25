// 5-Step Midnight Blueprint Onboarding Modal & Architectural 3-Color SVG Diagrams for SYNTHא v2

import { BASE_COLORS } from './contracts.js';
import { t } from './i18n.js';

const STORAGE_KEY = 'synth_aleph_hide_tutorial';
const STYLE_ELEMENT_ID = 'synth-aleph-tutorial-style';
const TOTAL_STEPS = 5;

const NAVY_VOID = '#060824';
const NAVY_PANEL = '#080B32';
const NAVY_RECESS = '#04061B';
const ICE = '#E6ECFF';
const YELLOW = '#F2EC8B';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function shouldAutoOpenTutorial() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return true;
    return localStorage.getItem(STORAGE_KEY) !== '1';
  } catch {
    return true;
  }
}

export function setHideTutorialOnLaunch(hide) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    if (hide) {
      localStorage.setItem(STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted sandboxed contexts
  }
}

function getHideTutorialFlag() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return false;
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function ensureStylesInjected() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .sa-tut-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9500;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      background:
        radial-gradient(circle at 50% 24%, rgba(230, 236, 255, 0.06), transparent 55%),
        radial-gradient(circle at 80% 80%, rgba(242, 236, 139, 0.05), transparent 45%),
        rgba(4, 6, 27, 0.88);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      animation: saTutFadeIn 0.2s ease-out;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
      box-sizing: border-box;
    }

    .sa-tut-backdrop *,
    .sa-tut-backdrop *::before,
    .sa-tut-backdrop *::after {
      box-sizing: border-box;
    }

    @keyframes saTutFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes saTutRise {
      from { opacity: 0; transform: translateY(10px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    .sa-tut-modal {
      position: relative;
      width: min(860px, 100%);
      max-height: min(92vh, 800px);
      display: flex;
      flex-direction: column;
      background: linear-gradient(180deg, #0A0E3D 0%, #060824 100%);
      border: 1px solid rgba(230, 236, 255, 0.42);
      box-shadow:
        0 0 0 1px rgba(230, 236, 255, 0.08) inset,
        0 28px 80px rgba(0, 0, 0, 0.72),
        0 0 40px rgba(242, 236, 139, 0.06);
      color: #E6ECFF;
      overflow: hidden;
      animation: saTutRise 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .sa-tut-corner {
      position: absolute;
      width: 14px;
      height: 14px;
      pointer-events: none;
      z-index: 2;
      border-color: #F2EC8B;
      border-style: solid;
      border-width: 0;
      opacity: 0.92;
    }
    .sa-tut-corner--tl { top: 0; left: 0; border-top-width: 2px; border-left-width: 2px; }
    .sa-tut-corner--tr { top: 0; right: 0; border-top-width: 2px; border-right-width: 2px; }
    .sa-tut-corner--bl { bottom: 0; left: 0; border-bottom-width: 2px; border-left-width: 2px; }
    .sa-tut-corner--br { bottom: 0; right: 0; border-bottom-width: 2px; border-right-width: 2px; }

    .sa-tut-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 18px;
      border-bottom: 1px solid rgba(230, 236, 255, 0.18);
      background: rgba(4, 6, 27, 0.65);
    }

    .sa-tut-brand-group {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .sa-tut-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 3px 8px;
      border: 1px solid rgba(242, 236, 139, 0.56);
      background: rgba(242, 236, 139, 0.12);
      color: #F2EC8B;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.12em;
      white-space: nowrap;
    }

    .sa-tut-header-title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      letter-spacing: 0.06em;
      color: #E6ECFF;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .sa-tut-header-controls {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .sa-tut-step-counter {
      font-size: 11px;
      letter-spacing: 0.08em;
      color: rgba(230, 236, 255, 0.68);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .sa-tut-close-btn {
      appearance: none;
      width: 28px;
      height: 28px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px solid rgba(230, 236, 255, 0.28);
      background: rgba(230, 236, 255, 0.04);
      color: #E6ECFF;
      font-size: 17px;
      line-height: 1;
      cursor: pointer;
    }
    .sa-tut-close-btn:hover {
      border-color: #F2EC8B;
      color: #F2EC8B;
      background: rgba(242, 236, 139, 0.12);
    }

    .sa-tut-body {
      padding: 16px 20px 14px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
      flex: 1 1 auto;
    }

    .sa-tut-diagram-frame {
      position: relative;
      width: 100%;
      border: 1px solid rgba(230, 236, 255, 0.24);
      background-color: #04061B;
      background-image:
        linear-gradient(rgba(230, 236, 255, 0.05) 1px, transparent 1px),
        linear-gradient(90deg, rgba(230, 236, 255, 0.05) 1px, transparent 1px);
      background-size: 20px 20px;
      padding: 10px 12px;
      overflow: hidden;
    }

    .sa-tut-diagram-svg {
      display: block;
      width: 100%;
      height: auto;
      max-height: 242px;
    }

    .sa-tut-copy {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .sa-tut-step-title {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      line-height: 1.28;
      color: #F2EC8B;
      letter-spacing: 0.02em;
    }

    .sa-tut-step-body {
      margin: 0;
      font-size: 13px;
      line-height: 1.62;
      color: rgba(230, 236, 255, 0.88);
    }

    .sa-tut-tip {
      display: flex;
      align-items: center;
      gap: 9px;
      margin-top: 2px;
      padding: 8px 12px;
      border-left: 2px solid #F2EC8B;
      background: rgba(242, 236, 139, 0.08);
      font-size: 12px;
      line-height: 1.45;
      color: #E6ECFF;
    }

    .sa-tut-tip-dot {
      flex: 0 0 auto;
      width: 6px;
      height: 6px;
      background: #F2EC8B;
      box-shadow: 0 0 8px rgba(242, 236, 139, 0.72);
    }

    .sa-tut-shortcuts-wrap {
      margin-top: 4px;
      border: 1px solid rgba(230, 236, 255, 0.2);
      background: rgba(4, 6, 27, 0.82);
      padding: 10px 12px;
    }

    .sa-tut-shortcuts-title {
      font-size: 10.5px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #F2EC8B;
      margin-bottom: 8px;
    }

    .sa-tut-shortcuts-grid {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
    }

    .sa-tut-shortcuts-grid td {
      padding: 5px 8px;
      border-top: 1px solid rgba(230, 236, 255, 0.1);
      color: rgba(230, 236, 255, 0.84);
      vertical-align: middle;
    }

    .sa-tut-shortcuts-grid tr:first-child td {
      border-top: 0;
    }

    .sa-tut-kbd {
      display: inline-block;
      padding: 2px 7px;
      border: 1px solid rgba(242, 236, 139, 0.5);
      background: rgba(242, 236, 139, 0.1);
      color: #F2EC8B;
      font-size: 10.5px;
      font-weight: 600;
      white-space: nowrap;
    }

    .sa-tut-progress-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 20px;
      border-top: 1px solid rgba(230, 236, 255, 0.14);
      background: rgba(4, 6, 27, 0.52);
      flex-wrap: wrap;
    }

    .sa-tut-dots {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .sa-tut-dot {
      appearance: none;
      width: 24px;
      height: 5px;
      padding: 0;
      border: 1px solid rgba(230, 236, 255, 0.36);
      background: rgba(230, 236, 255, 0.08);
      cursor: pointer;
    }
    .sa-tut-dot:hover {
      border-color: #E6ECFF;
      background: rgba(230, 236, 255, 0.3);
    }
    .sa-tut-dot.is-active {
      width: 38px;
      border-color: #F2EC8B;
      background: #F2EC8B;
      box-shadow: 0 0 10px rgba(242, 236, 139, 0.5);
    }
    .sa-tut-dot.is-done {
      border-color: rgba(230, 236, 255, 0.62);
      background: rgba(230, 236, 255, 0.32);
    }

    .sa-tut-checkbox-label {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 11.5px;
      color: rgba(230, 236, 255, 0.72);
      cursor: pointer;
      user-select: none;
    }

    .sa-tut-checkbox-label input {
      width: 14px;
      height: 14px;
      accent-color: #F2EC8B;
      cursor: pointer;
    }

    .sa-tut-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 20px 15px;
      border-top: 1px solid rgba(230, 236, 255, 0.18);
      background: #04061B;
      flex-wrap: wrap;
    }

    .sa-tut-nav-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .sa-tut-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 7px 14px;
      border: 1px solid rgba(230, 236, 255, 0.36);
      background: rgba(230, 236, 255, 0.05);
      color: #E6ECFF;
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.04em;
      cursor: pointer;
      white-space: nowrap;
    }
    .sa-tut-btn:hover:not(:disabled) {
      border-color: #F2EC8B;
      background: rgba(242, 236, 139, 0.12);
      color: #F2EC8B;
    }
    .sa-tut-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .sa-tut-btn--ghost {
      border-color: transparent;
      background: transparent;
      color: rgba(230, 236, 255, 0.62);
      padding-inline: 10px;
    }
    .sa-tut-btn--ghost:hover:not(:disabled) {
      border-color: rgba(230, 236, 255, 0.25);
      background: rgba(230, 236, 255, 0.06);
      color: #E6ECFF;
    }

    .sa-tut-btn--cta {
      border: 1px solid #F2EC8B;
      background: #F2EC8B;
      color: #060824;
      font-weight: 700;
      letter-spacing: 0.06em;
      padding: 8px 16px;
      box-shadow: 0 0 18px rgba(242, 236, 139, 0.32);
    }
    .sa-tut-btn--cta:hover:not(:disabled) {
      border-color: #E6ECFF;
      background: #E6ECFF;
      color: #060824;
      box-shadow: 0 0 22px rgba(230, 236, 255, 0.45);
    }

    .sa-tut-btn:focus-visible,
    .sa-tut-dot:focus-visible,
    .sa-tut-close-btn:focus-visible {
      outline: 2px solid #F2EC8B;
      outline-offset: 2px;
    }

    @media (max-width: 640px) {
      .sa-tut-backdrop { padding: 10px; }
      .sa-tut-header { padding: 10px 12px; }
      .sa-tut-body { padding: 12px; }
      .sa-tut-progress-row,
      .sa-tut-footer { padding: 10px 12px; }
      .sa-tut-step-title { font-size: 16px; }
      .sa-tut-btn--cta { width: 100%; }
      .sa-tut-nav-group { width: 100%; justify-content: space-between; }
    }
  `;
  document.head.appendChild(style);
}

function renderStep1Svg() {
  const fGenome = escapeHtml(t('nav.faces.genome'));
  const fSeq = escapeHtml(t('nav.faces.sequenze'));
  const fSynth = escapeHtml(t('nav.faces.synthlab'));
  const f3d = escapeHtml(t('nav.faces.dna3d'));
  const fMix = escapeHtml(t('nav.faces.mixer'));
  const fRec = escapeHtml(t('nav.faces.registratore'));

  return `
  <svg class="sa-tut-diagram-svg" viewBox="0 0 760 220" role="img" aria-label="Real 6-Face 3D Blueprint Cube Architecture">
    <!-- Orbital drafting rings -->
    <circle cx="380" cy="112" r="96" fill="none" stroke="rgba(230,236,255,0.14)" stroke-dasharray="3 5"/>
    <ellipse cx="380" cy="112" rx="148" ry="38" fill="none" stroke="rgba(242,236,139,0.22)" stroke-dasharray="6 4"/>

    <!-- Orbit rotation arrows -->
    <path d="M 244 112 A 148 38 0 0 0 315 144" fill="none" stroke="${YELLOW}" stroke-width="1.2" opacity="0.85"/>
    <polygon points="319,145 309,140 312,149" fill="${YELLOW}"/>
    <path d="M 516 112 A 148 38 0 0 0 445 80" fill="none" stroke="${ICE}" stroke-width="1.2" opacity="0.65"/>
    <polygon points="441,79 451,84 448,75" fill="${ICE}" opacity="0.78"/>

    <!-- Hidden rear isometric edges -->
    <g stroke="rgba(230,236,255,0.24)" stroke-width="1" stroke-dasharray="4 4">
      <line x1="380" y1="30" x2="380" y2="112"/>
      <line x1="380" y1="112" x2="310" y2="152"/>
      <line x1="380" y1="112" x2="450" y2="152"/>
    </g>

    <!-- Visible cube faces in strict Navy / Ice-White / Yellow -->
    <polygon points="380,30 450,70 380,110 310,70" fill="rgba(230,236,255,0.08)"/>
    <polygon points="310,70 380,110 380,192 310,152" fill="rgba(242,236,139,0.10)"/>
    <polygon points="380,110 450,70 450,152 380,192" fill="rgba(230,236,255,0.05)"/>

    <!-- Mini wireframe icons on cube faces -->
    <!-- Top (+Y MIXER): faders -->
    <g stroke="rgba(230,236,255,0.68)" stroke-width="1.15">
      <line x1="358" y1="68" x2="384" y2="53"/>
      <line x1="370" y1="75" x2="396" y2="60"/>
      <line x1="382" y1="82" x2="408" y2="67"/>
      <circle cx="371" cy="61" r="2.2" fill="${YELLOW}" stroke="none"/>
      <circle cx="388" cy="65" r="2.2" fill="${ICE}" stroke="none"/>
      <circle cx="394" cy="75" r="2.2" fill="${ICE}" stroke="none" opacity="0.72"/>
    </g>

    <!-- Front-Left (+Z GENOME): DNA rows -->
    <g stroke="none">
      <rect x="323" y="102" width="38" height="4" transform="skewY(30) translate(0,-173)" fill="${ICE}" opacity="0.75"/>
      <rect x="323" y="114" width="28" height="4" transform="skewY(30) translate(0,-173)" fill="${YELLOW}" opacity="0.9"/>
      <rect x="323" y="126" width="42" height="4" transform="skewY(30) translate(0,-173)" fill="${ICE}" opacity="0.52"/>
      <rect x="323" y="138" width="24" height="4" transform="skewY(30) translate(0,-173)" fill="${ICE}" opacity="0.38"/>
    </g>

    <!-- Front-Right (+X SEQUENCES): harmonic ring -->
    <ellipse cx="415" cy="131" rx="20" ry="26" fill="none" stroke="rgba(230,236,255,0.45)" stroke-width="1"/>
    <polygon points="415,111 430,136 400,141" fill="none" stroke="${YELLOW}" stroke-width="1.15"/>

    <!-- Outer cube edges -->
    <g stroke="${ICE}" stroke-width="1.45">
      <polygon points="380,30 450,70 450,152 380,192 310,152 310,70" fill="none"/>
      <line x1="310" y1="70" x2="380" y2="110"/>
      <line x1="450" y1="70" x2="380" y2="110"/>
      <line x1="380" y1="110" x2="380" y2="192"/>
    </g>

    <!-- Vertex nodes -->
    <g stroke="${YELLOW}" stroke-width="1">
      <circle cx="380" cy="30" r="2.8" fill="${NAVY_PANEL}"/>
      <circle cx="450" cy="70" r="2.8" fill="${NAVY_PANEL}"/>
      <circle cx="310" cy="70" r="2.8" fill="${NAVY_PANEL}"/>
      <circle cx="380" cy="110" r="3.4" fill="${YELLOW}"/>
      <circle cx="310" cy="152" r="2.8" fill="${NAVY_PANEL}"/>
      <circle cx="450" cy="152" r="2.8" fill="${NAVY_PANEL}"/>
      <circle cx="380" cy="192" r="2.8" fill="${NAVY_PANEL}"/>
    </g>

    <!-- Leader Callouts for all 6 v2 Cube Faces -->
    <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5" font-weight="600">
      <!-- +Y Top: MIXER -->
      <polyline points="380,48 418,22 528,22" fill="none" stroke="rgba(230,236,255,0.65)" stroke-width="1"/>
      <circle cx="380" cy="48" r="2.5" fill="${ICE}"/>
      <text x="536" y="19" fill="rgba(230,236,255,0.65)">[5] +Y · TOP</text>
      <text x="536" y="34" fill="${ICE}" font-size="12.5">${fMix}</text>

      <!-- +X Right: SEQUENCES -->
      <polyline points="444,108 492,98 552,98" fill="none" stroke="${YELLOW}" stroke-width="1.1"/>
      <circle cx="444" cy="108" r="2.5" fill="${YELLOW}"/>
      <text x="560" y="95" fill="${YELLOW}">[2] +X · RIGHT</text>
      <text x="560" y="110" fill="${ICE}" font-size="12.5">${fSeq}</text>

      <!-- -Y Bottom: RECORDER -->
      <polyline points="392,184 446,192 528,192" fill="none" stroke="rgba(230,236,255,0.65)" stroke-width="1"/>
      <circle cx="392" cy="184" r="2.5" fill="${ICE}"/>
      <text x="536" y="188" fill="rgba(230,236,255,0.65)">[6] −Y · BOTTOM</text>
      <text x="536" y="203" fill="${ICE}" font-size="12.5">${fRec}</text>

      <!-- -Z Back: SYNTH LAB -->
      <polyline points="348,54 312,26 218,26" fill="none" stroke="${YELLOW}" stroke-width="1"/>
      <circle cx="348" cy="54" r="2.5" fill="${YELLOW}"/>
      <text x="210" y="22" fill="${YELLOW}" text-anchor="end">[3] −Z · BACK</text>
      <text x="210" y="37" fill="${ICE}" font-size="12.5" text-anchor="end">${fSynth}</text>

      <!-- -X Left: DNA 3D -->
      <polyline points="310,112 260,98 192,98" fill="none" stroke="rgba(230,236,255,0.65)" stroke-width="1"/>
      <circle cx="310" cy="112" r="2.5" fill="${ICE}"/>
      <text x="184" y="95" fill="rgba(230,236,255,0.65)" text-anchor="end">[4] −X · LEFT</text>
      <text x="184" y="110" fill="${ICE}" font-size="12.5" text-anchor="end">${f3d}</text>

      <!-- +Z Front: GENOME -->
      <polyline points="335,160 282,192 214,192" fill="none" stroke="${YELLOW}" stroke-width="1.1"/>
      <circle cx="335" cy="160" r="2.5" fill="${YELLOW}"/>
      <text x="206" y="188" fill="${YELLOW}" text-anchor="end">[1] +Z · FRONT</text>
      <text x="206" y="203" fill="${ICE}" font-size="12.5" text-anchor="end">${fGenome}</text>
    </g>
  </svg>`;
}

function renderStep2Svg() {
  const miniCells = [];
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const idx = r * 8 + c;
      const isAtg = idx === 14;
      const isTac = idx === 49;
      const fill = isAtg
        ? 'rgba(242,236,139,0.34)'
        : isTac
          ? 'rgba(230,236,255,0.24)'
          : 'rgba(230,236,255,0.05)';
      const stroke = isAtg
        ? YELLOW
        : isTac
          ? ICE
          : 'rgba(230,236,255,0.16)';
      miniCells.push(
        `<rect x="${548 + c * 20}" y="${44 + r * 14}" width="18" height="12" fill="${fill}" stroke="${stroke}" stroke-width="${isAtg || isTac ? 1.1 : 0.6}"/>`,
      );
    }
  }

  return `
  <svg class="sa-tut-diagram-svg" viewBox="0 0 760 220" role="img" aria-label="GENOME DNA base-4 triplet ATG equals 032 equals 14, TAC equals 49, 8x8 matrix and Mutation Lab">
    <!-- Left Base Map Ledger -->
    <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
      <rect x="20" y="24" width="136" height="172" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.3)"/>
      <text x="88" y="44" text-anchor="middle" font-size="10" fill="rgba(230,236,255,0.72)" letter-spacing="1.2">BASE-4 MAP</text>
      <line x1="32" y1="52" x2="144" y2="52" stroke="rgba(230,236,255,0.18)"/>

      <circle cx="46" cy="76" r="9" fill="rgba(230,236,255,0.12)" stroke="${BASE_COLORS.A}"/>
      <text x="46" y="80" text-anchor="middle" font-size="12" font-weight="700" fill="${BASE_COLORS.A}">A</text>
      <text x="66" y="80" font-size="11.5" fill="${ICE}">→ 0</text>
      <text x="142" y="80" text-anchor="end" font-size="9.5" fill="rgba(230,236,255,0.58)">comp T</text>

      <circle cx="46" cy="108" r="9" fill="rgba(230,236,255,0.10)" stroke="${BASE_COLORS.C}"/>
      <text x="46" y="112" text-anchor="middle" font-size="12" font-weight="700" fill="${BASE_COLORS.C}">C</text>
      <text x="66" y="112" font-size="11.5" fill="${ICE}">→ 1</text>
      <text x="142" y="112" text-anchor="end" font-size="9.5" fill="rgba(230,236,255,0.58)">comp G</text>

      <circle cx="46" cy="140" r="9" fill="rgba(230,236,255,0.08)" stroke="${BASE_COLORS.G}"/>
      <text x="46" y="144" text-anchor="middle" font-size="12" font-weight="700" fill="${BASE_COLORS.G}">G</text>
      <text x="66" y="144" font-size="11.5" fill="${ICE}">→ 2</text>
      <text x="142" y="144" text-anchor="end" font-size="9.5" fill="rgba(230,236,255,0.58)">comp C</text>

      <circle cx="46" cy="172" r="9" fill="rgba(230,236,255,0.06)" stroke="${BASE_COLORS.T}"/>
      <text x="46" y="176" text-anchor="middle" font-size="12" font-weight="700" fill="${BASE_COLORS.T}">T</text>
      <text x="66" y="176" font-size="11.5" fill="${ICE}">→ 3</text>
      <text x="142" y="176" text-anchor="end" font-size="9.5" fill="rgba(230,236,255,0.58)">comp A</text>
    </g>

    <!-- Arrow -->
    <line x1="156" y1="96" x2="188" y2="96" stroke="${YELLOW}" stroke-width="1.3" stroke-dasharray="4 3"/>
    <polygon points="192,96 183,91 183,101" fill="${YELLOW}"/>

    <!-- Center ATG Triplet Highlight -->
    <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
      <rect x="196" y="24" width="298" height="172" fill="${NAVY_PANEL}" stroke="${YELLOW}" stroke-width="1.3"/>
      <text x="345" y="43" text-anchor="middle" font-size="10" fill="${YELLOW}" letter-spacing="1.2">GENOME · TRIPLET &amp; COMPLEMENT</text>

      <!-- A T G tiles -->
      <rect x="220" y="54" width="68" height="52" fill="rgba(242,236,139,0.12)" stroke="${YELLOW}" stroke-width="1.15"/>
      <text x="254" y="80" text-anchor="middle" font-size="22" font-weight="700" fill="${YELLOW}">A</text>
      <text x="254" y="98" text-anchor="middle" font-size="10" fill="${ICE}">0 × 16</text>

      <rect x="311" y="54" width="68" height="52" fill="rgba(230,236,255,0.08)" stroke="${ICE}" stroke-width="1.1"/>
      <text x="345" y="80" text-anchor="middle" font-size="22" font-weight="700" fill="${ICE}">T</text>
      <text x="345" y="98" text-anchor="middle" font-size="10" fill="${ICE}">3 × 4</text>

      <rect x="402" y="54" width="68" height="52" fill="rgba(230,236,255,0.08)" stroke="${ICE}" stroke-width="1.1"/>
      <text x="436" y="80" text-anchor="middle" font-size="22" font-weight="700" fill="${ICE}">G</text>
      <text x="436" y="98" text-anchor="middle" font-size="10" fill="${ICE}">2 × 1</text>

      <text x="299" y="84" text-anchor="middle" font-size="13" fill="${YELLOW}">+</text>
      <text x="390" y="84" text-anchor="middle" font-size="13" fill="${YELLOW}">+</text>

      <!-- Result box -->
      <rect x="220" y="116" width="250" height="30" fill="rgba(242,236,139,0.15)" stroke="${YELLOW}"/>
      <text x="345" y="135" text-anchor="middle" font-size="13" font-weight="700" fill="${YELLOW}">ATG = 032₄ = 14₁₀</text>

      <!-- Watson-Crick mirror -->
      <rect x="220" y="154" width="250" height="28" fill="rgba(230,236,255,0.06)" stroke="rgba(230,236,255,0.42)"/>
      <text x="345" y="172" text-anchor="middle" font-size="11.5" fill="${ICE}">COMP: TAC = 301₄ = <tspan fill="${YELLOW}" font-weight="700">49₁₀</tspan>  (63 − 14)</text>
    </g>

    <!-- Arrow to 8x8 Matrix -->
    <line x1="494" y1="96" x2="526" y2="96" stroke="rgba(230,236,255,0.58)" stroke-width="1.3" stroke-dasharray="4 3"/>
    <polygon points="530,96 521,91 521,101" fill="${ICE}"/>

    <!-- Right: 8x8 Codon Matrix + Mutation Lab -->
    <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
      <rect x="534" y="24" width="188" height="172" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.3)"/>
      <text x="628" y="39" text-anchor="middle" font-size="9.5" fill="${YELLOW}" letter-spacing="1.1">8×8 MATRIX (64)</text>
      ${miniCells.join('')}
      <!-- Legend -->
      <text x="548" y="169" font-size="8.5" fill="${YELLOW}">■ 14 ATG</text>
      <text x="614" y="169" font-size="8.5" fill="${ICE}">■ 49 TAC</text>
      <!-- Mutation bar -->
      <rect x="548" y="175" width="158" height="14" fill="rgba(230,236,255,0.05)" stroke="rgba(230,236,255,0.28)"/>
      <text x="627" y="185" text-anchor="middle" font-size="8" fill="rgba(230,236,255,0.82)">SNP · COMP · REV-C · SHIFT+1</text>
    </g>
  </svg>`;
}

function renderStep3Svg() {
  const spaceLabel = escapeHtml(t('seq.harmonicSpace'));

  return `
  <svg class="sa-tut-diagram-svg" viewBox="0 0 760 220" role="img" aria-label="Polyrhythmic DNA Tracks and 3D Harmonic Space">
    <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
      <text x="24" y="25" font-size="10" fill="rgba(230,236,255,0.72)" letter-spacing="1.2">POLYMETRIC DNA TRACK LANES</text>

      <!-- Track 1 (1/8) with phosphor-yellow 3-codon bracket -->
      <text x="24" y="63" font-size="10.5" fill="${YELLOW}">TRK 1 · 1/8</text>
      <rect x="110" y="45" width="330" height="28" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.22)"/>
      ${['ATG', 'GCC', 'ATT', 'GTA', 'GGG', 'CCG', 'CTG', 'AAA', 'TAG'].map((c, i) => `
        <rect x="${112 + i * 36}" y="47" width="34" height="24" fill="${i < 3 ? 'rgba(242,236,139,0.20)' : 'rgba(230,236,255,0.04)'}" stroke="${i < 3 ? YELLOW : 'rgba(230,236,255,0.16)'}"/>
        <text x="${129 + i * 36}" y="63" text-anchor="middle" font-size="9.5" fill="${i < 3 ? YELLOW : 'rgba(230,236,255,0.62)'}">${c}</text>
      `).join('')}

      <rect x="111" y="43" width="108" height="32" fill="none" stroke="${YELLOW}" stroke-width="1.6"/>
      <text x="104" y="88" text-anchor="start" font-size="7.6" fill="${YELLOW}">C1·PITCH</text>
      <text x="166" y="88" text-anchor="middle" font-size="7.6" fill="${ICE}">C2·VEL</text>
      <text x="224" y="88" text-anchor="start" font-size="7.6" fill="rgba(230,236,255,0.72)">C3·DUR</text>

      <!-- Track 2 (1/4) -->
      <text x="24" y="123" font-size="10.5" fill="${ICE}">TRK 2 · 1/4</text>
      <rect x="110" y="105" width="222" height="28" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.34)"/>
      ${['ATG', 'CAC', 'TTT', 'GGA', 'CGT', 'TAA'].map((c, i) => `
        <rect x="${112 + i * 36}" y="107" width="34" height="24" fill="${i >= 1 && i <= 3 ? 'rgba(230,236,255,0.14)' : 'rgba(230,236,255,0.04)'}" stroke="${i >= 1 && i <= 3 ? ICE : 'rgba(230,236,255,0.14)'}"/>
        <text x="${129 + i * 36}" y="123" text-anchor="middle" font-size="9.5" fill="${i >= 1 && i <= 3 ? ICE : 'rgba(230,236,255,0.56)'}">${c}</text>
      `).join('')}
      <text x="342" y="123" font-size="9" fill="rgba(230,236,255,0.68)">↺ LOOP 6</text>

      <!-- Track 3 (1/2) -->
      <text x="24" y="169" font-size="10.5" fill="rgba(230,236,255,0.72)">TRK 3 · 1/2</text>
      <rect x="110" y="151" width="294" height="28" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.24)"/>
      ${['ATG', 'GAG', 'CTG', 'CCA', 'AAC', 'GAT', 'TCG', 'TGA'].map((c, i) => `
        <rect x="${112 + i * 36}" y="153" width="34" height="24" fill="${i >= 2 && i <= 4 ? 'rgba(230,236,255,0.10)' : 'rgba(230,236,255,0.03)'}" stroke="${i >= 2 && i <= 4 ? 'rgba(230,236,255,0.6)' : 'rgba(230,236,255,0.12)'}"/>
        <text x="${129 + i * 36}" y="169" text-anchor="middle" font-size="9.5" fill="${i >= 2 && i <= 4 ? ICE : 'rgba(230,236,255,0.52)'}">${c}</text>
      `).join('')}
      <text x="412" y="169" font-size="9" fill="rgba(230,236,255,0.56)">↺ 8</text>

      <!-- Polyphony chips -->
      <g font-size="8.6">
        <rect x="110" y="191" width="60" height="17" fill="rgba(242,236,139,0.14)" stroke="${YELLOW}"/>
        <text x="140" y="203" text-anchor="middle" fill="${YELLOW}">MATRIX</text>
        <rect x="176" y="191" width="54" height="17" fill="rgba(230,236,255,0.06)" stroke="rgba(230,236,255,0.36)"/>
        <text x="203" y="203" text-anchor="middle" fill="${ICE}">CANON</text>
        <rect x="236" y="191" width="76" height="17" fill="rgba(230,236,255,0.06)" stroke="rgba(230,236,255,0.36)"/>
        <text x="274" y="203" text-anchor="middle" fill="${ICE}">COMPLEMENT</text>
        <rect x="318" y="191" width="88" height="17" fill="rgba(230,236,255,0.06)" stroke="rgba(230,236,255,0.36)"/>
        <text x="362" y="203" text-anchor="middle" fill="${ICE}">CONSTELLATION</text>
      </g>

      <!-- Flow lines -->
      <path d="M 440 59 C 484 59, 488 104, 528 104" fill="none" stroke="${YELLOW}" stroke-width="1.15" stroke-dasharray="4 3"/>
      <path d="M 404 165 C 460 165, 486 124, 528 124" fill="none" stroke="rgba(230,236,255,0.48)" stroke-dasharray="4 3"/>

      <!-- 3D Harmonic Space Ring -->
      <text x="626" y="15" text-anchor="middle" font-size="9.5" fill="${YELLOW}" letter-spacing="1.1">${spaceLabel}</text>
      <circle cx="626" cy="116" r="76" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.3)"/>
      <ellipse cx="626" cy="116" rx="76" ry="26" fill="none" stroke="rgba(230,236,255,0.22)"/>
      <ellipse cx="626" cy="116" rx="34" ry="76" fill="none" stroke="rgba(230,236,255,0.14)" stroke-dasharray="3 4"/>

      <!-- Firing phosphor-yellow arcs -->
      <path d="M 626 44 Q 656 112 691 146" fill="none" stroke="${YELLOW}" stroke-width="1.65"/>
      <path d="M 691 146 Q 624 128 564 148" fill="none" stroke="${ICE}" stroke-width="1.25" opacity="0.75"/>
      <path d="M 564 148 Q 588 88 626 44" fill="none" stroke="${YELLOW}" stroke-width="1.3" opacity="0.85"/>

      ${['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F'].map((note, idx) => {
        const ang = (idx / 12) * Math.PI * 2 - Math.PI / 2;
        const r = 76;
        const x = (626 + Math.cos(ang) * r).toFixed(1);
        const y = (116 + Math.sin(ang) * r).toFixed(1);
        const lx = (626 + Math.cos(ang) * (r + 14)).toFixed(1);
        const ly = (120 + Math.sin(ang) * (r + 14)).toFixed(1);
        const isActive = idx === 0 || idx === 4 || idx === 8;
        const col = idx === 0 || idx === 8 ? YELLOW : isActive ? ICE : 'rgba(230,236,255,0.36)';
        return `
          <circle cx="${x}" cy="${y}" r="${isActive ? 5 : 2.1}" fill="${col}"/>
          <text x="${lx}" y="${ly}" text-anchor="middle" font-size="${isActive ? 9.8 : 8.2}" font-weight="${isActive ? 700 : 400}" fill="${isActive ? col : 'rgba(230,236,255,0.48)'}">${note}</text>
        `;
      }).join('')}
      <text x="626" y="120" text-anchor="middle" font-size="9.5" fill="${YELLOW}">D · F · A</text>
    </g>
  </svg>`;
}

function renderStep4Svg() {
  return `
  <svg class="sa-tut-diagram-svg" viewBox="0 0 760 220" role="img" aria-label="SYNTH LAB Dual Wavetable FM Wavefold, Granular WAV Resonator, Dual Filter, 3xLFO Mod Matrix and Scope FFT">
    <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
      <!-- Top Signal Chain -->
      <text x="22" y="20" font-size="9.5" fill="${YELLOW}" letter-spacing="1.2">SYNTH LAB · HYBRID BIO-MODULAR SIGNAL PATH</text>

      <!-- OSC A/B Block -->
      <rect x="22" y="30" width="144" height="74" fill="${NAVY_PANEL}" stroke="${ICE}" stroke-width="1"/>
      <text x="94" y="46" text-anchor="middle" font-size="9" fill="${YELLOW}" font-weight="700">OSC A + B / FM</text>
      <polyline points="34,76 48,58 62,76 76,92 90,76 104,60 118,86 132,68 148,76" fill="none" stroke="${ICE}" stroke-width="1.35"/>
      <text x="94" y="96" text-anchor="middle" font-size="7.8" fill="rgba(230,236,255,0.68)">MORPH · FM · FOLD</text>

      <!-- Granular + Resonator Block -->
      <rect x="180" y="30" width="154" height="74" fill="${NAVY_PANEL}" stroke="${YELLOW}" stroke-width="1" stroke-dasharray="4 2"/>
      <text x="257" y="46" text-anchor="middle" font-size="9" fill="${YELLOW}" font-weight="700">.WAV + 6-BAND RES</text>
      <rect x="210" y="54" width="32" height="30" fill="rgba(242,236,139,0.14)" stroke="${YELLOW}" stroke-width="0.9"/>
      <polyline points="192,70 202,60 212,80 222,58 232,82 242,64 252,74" fill="none" stroke="${ICE}" stroke-width="1.1"/>
      ${[0, 1, 2, 3, 4, 5].map((i) => {
        const bx = 264 + i * 10;
        const bh = [18, 26, 22, 16, 20, 14][i];
        return `<line x1="${bx}" y1="84" x2="${bx}" y2="${84 - bh}" stroke="${i % 2 === 0 ? YELLOW : ICE}" stroke-width="2"/>`;
      }).join('')}
      <text x="257" y="96" text-anchor="middle" font-size="7.8" fill="rgba(230,236,255,0.68)">GRAINS → MODAL BANK</text>

      <!-- Flow Arrows -->
      <line x1="166" y1="67" x2="180" y2="67" stroke="${YELLOW}" stroke-width="1.2"/>
      <line x1="334" y1="67" x2="348" y2="67" stroke="${YELLOW}" stroke-width="1.2"/>

      <!-- Dual Filter + Envs Block -->
      <rect x="348" y="30" width="166" height="74" fill="${NAVY_PANEL}" stroke="${ICE}" stroke-width="1"/>
      <text x="431" y="46" text-anchor="middle" font-size="9" fill="${ICE}" font-weight="700">DUAL FILTER + ADSR</text>
      <!-- Filter curve -->
      <path d="M 360 84 L 392 84 Q 406 84 410 56 Q 418 76 436 84" fill="none" stroke="${YELLOW}" stroke-width="1.4"/>
      <!-- ADSR curve -->
      <polyline points="448,84 460,56 476,68 492,68 504,84" fill="none" stroke="${ICE}" stroke-width="1.35"/>
      <text x="431" y="96" text-anchor="middle" font-size="7.8" fill="rgba(230,236,255,0.68)">SERIES / PAR · ENV1+2</text>

      <line x1="514" y1="67" x2="528" y2="67" stroke="${YELLOW}" stroke-width="1.2"/>

      <!-- Live Scope / FFT Block -->
      <rect x="528" y="30" width="210" height="74" fill="${NAVY_RECESS}" stroke="${YELLOW}" stroke-width="1.2"/>
      <text x="633" y="46" text-anchor="middle" font-size="9" fill="${YELLOW}" font-weight="700">LIVE SCOPE + FFT</text>
      ${Array.from({ length: 16 }, (_, i) => {
        const h = Math.round(10 + Math.abs(Math.sin(i * 0.72)) * 26);
        return `<rect x="${542 + i * 11.4}" y="${88 - h}" width="7" height="${h}" fill="rgba(242,236,139,0.28)"/>`;
      }).join('')}
      <polyline points="540,72 558,56 576,84 594,54 612,80 630,60 648,82 666,58 684,78 702,64 724,72" fill="none" stroke="${ICE}" stroke-width="1.5"/>

      <!-- Bottom Row: 3xLFO & 6-Slot DNA Mod Matrix -->
      <line x1="22" y1="120" x2="738" y2="120" stroke="rgba(230,236,255,0.16)" stroke-dasharray="4 4"/>
      <text x="22" y="138" font-size="9.5" fill="rgba(230,236,255,0.72)" letter-spacing="1.2">3× LFO + 6-SLOT DNA MODULATION MATRIX</text>

      <rect x="22" y="148" width="236" height="58" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.3)"/>
      <text x="140" y="164" text-anchor="middle" font-size="9" fill="${ICE}" font-weight="700">LFO 1 · LFO 2 · LFO 3</text>
      <path d="M 38 186 Q 52 168 66 186 T 94 186" fill="none" stroke="${YELLOW}" stroke-width="1.25"/>
      <polyline points="112,194 128,172 144,194 160,172" fill="none" stroke="${ICE}" stroke-width="1.1"/>
      <polyline points="178,188 190,188 190,172 204,172 204,194 218,194 218,178 240,178" fill="none" stroke="rgba(230,236,255,0.68)" stroke-width="1.1"/>

      <rect x="272" y="148" width="466" height="58" fill="${NAVY_PANEL}" stroke="rgba(242,236,139,0.52)"/>
      <text x="505" y="164" text-anchor="middle" font-size="9" fill="${YELLOW}" font-weight="700">6-SLOT DNA MOD MATRIX (SRC → DST ±AMT)</text>
      ${[
        ['DNA C4 → CUTOFF A', '+45%', 288, 173],
        ['DNA C1 → MORPH', '+38%', 436, 173],
        ['LFO 1 → GRAIN POS', '+32%', 584, 173],
        ['ENV 2 → FM INDEX', '+28%', 288, 189],
        ['VEL → RES BRIGHT', '+40%', 436, 189],
        ['LFO 2 → WAVEFOLD', '±MOD', 584, 189],
      ].map(([lbl, amt, x, y]) => `
        <rect x="${x}" y="${y}" width="138" height="13" fill="rgba(230,236,255,0.04)" stroke="rgba(230,236,255,0.2)"/>
        <text x="${x + 5}" y="${y + 9.5}" font-size="7.6" fill="${ICE}">${lbl}</text>
        <text x="${x + 133}" y="${y + 9.5}" text-anchor="end" font-size="7.6" fill="${YELLOW}">${amt}</text>
      `).join('')}
    </g>
  </svg>`;
}

function renderStep5Svg() {
  const trackRows = [
    { label: 'TRK 1', start: 230, width: 162 },
    { label: 'TRK 2', start: 256, width: 204 },
    { label: 'AUX', start: 242, width: 184 },
    { label: 'MASTER', start: 230, width: 224 },
  ];

  return `
  <svg class="sa-tut-diagram-svg" viewBox="0 0 760 198" role="img" aria-label="MIXER dB VU Meters and 10-Track Recorder Export Profiles">
    <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
      <!-- Left: Mixer Segmented dB VU Meters -->
      <rect x="20" y="24" width="140" height="162" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.3)"/>
      <text x="90" y="42" text-anchor="middle" font-size="9.5" fill="${YELLOW}" letter-spacing="1.1">MIXER dB VU</text>
      <!-- dB ticks -->
      ${[
        ['0', 58],
        ['-6', 74],
        ['-12', 92],
        ['-24', 118],
        ['-36', 146],
      ].map(([db, y]) => `
        <text x="48" y="${y + 3}" text-anchor="end" font-size="7.5" fill="rgba(230,236,255,0.6)">${db}</text>
        <line x1="52" y1="${y}" x2="57" y2="${y}" stroke="rgba(230,236,255,0.35)"/>
      `).join('')}
      <!-- 4 segmented VU bars -->
      ${[0, 1, 2, 3].map((m) => {
        const mx = 64 + m * 22;
        const lit = [10, 12, 8, 13][m];
        const segs = [];
        for (let s = 0; s < 14; s += 1) {
          const sy = 152 - s * 7;
          const active = s < lit;
          const fill = !active
            ? 'rgba(230,236,255,0.08)'
            : s >= 10
              ? YELLOW
              : ICE;
          segs.push(`<rect x="${mx}" y="${sy}" width="14" height="5" fill="${fill}"/>`);
        }
        return segs.join('');
      }).join('')}
      <text x="90" y="175" text-anchor="middle" font-size="7.8" fill="rgba(230,236,255,0.66)">T1  T2  AUX  M</text>

      <!-- Center: 10-Track Recorder -->
      <text x="318" y="20" text-anchor="middle" font-size="9.5" fill="${YELLOW}" letter-spacing="1.1">10-TRACK RECORDER</text>
      <rect x="176" y="28" width="290" height="12" fill="rgba(242,236,139,0.12)" stroke="${YELLOW}" stroke-width="0.9"/>
      <text x="321" y="37" text-anchor="middle" font-size="7.5" fill="${YELLOW}">LOOP / BOUNCE · 4 BARS</text>

      ${trackRows.map((row, idx) => {
        const y = 48 + idx * 34;
        const mid = y + 13;
        const pts = [];
        const segs = Math.max(8, Math.floor(row.width / 10));
        for (let i = 0; i <= segs; i += 1) {
          const x = row.start + (i / segs) * row.width;
          const amp = (Math.sin(i * 1.9 + idx * 1.2) * 0.55 + Math.cos(i * 0.7) * 0.45) * 8;
          pts.push(`${x.toFixed(1)},${(mid + amp).toFixed(1)}`);
        }
        const stroke = idx === 3 ? YELLOW : ICE;
        return `
          <rect x="176" y="${y}" width="50" height="26" fill="${NAVY_PANEL}" stroke="rgba(230,236,255,0.22)"/>
          <text x="201" y="${y + 16}" text-anchor="middle" font-size="8.2" font-weight="600" fill="${stroke}">${row.label}</text>
          <rect x="230" y="${y}" width="236" height="26" fill="${NAVY_RECESS}" stroke="rgba(230,236,255,0.14)"/>
          <rect x="${row.start}" y="${y + 3}" width="${row.width}" height="20" fill="rgba(230,236,255,0.04)" stroke="${stroke}" stroke-width="0.9"/>
          <polyline points="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-width="1.15" opacity="0.9"/>
        `;
      }).join('')}

      <!-- Playhead -->
      <line x1="330" y1="26" x2="330" y2="184" stroke="${YELLOW}" stroke-width="1.35"/>
      <polygon points="325,26 335,26 330,33" fill="${YELLOW}"/>

      <!-- Arrow to export -->
      <line x1="468" y1="108" x2="498" y2="108" stroke="${YELLOW}" stroke-width="1.3" stroke-dasharray="4 3"/>
      <polygon points="502,108 493,103 493,113" fill="${YELLOW}"/>

      <!-- Right: Export Profiles -->
      <rect x="508" y="24" width="232" height="162" fill="${NAVY_PANEL}" stroke="${YELLOW}" stroke-width="1"/>
      <text x="624" y="42" text-anchor="middle" font-size="9.5" fill="${YELLOW}" letter-spacing="1.1">EXPORT PROFILES</text>
      ${[
        ['STUDIO WAV · 24-bit / 48 kHz', true],
        ['CD MASTER · 16-bit / 44.1 kHz', false],
        ['TRACKER · 16-bit / 22.05 kHz', false],
        ['LO-FI · 12-bit / 16 kHz', false],
        ['RETRO · 8-bit / 22.05 kHz', false],
        ['SMF TYPE-1 · .MID STEMS', true],
      ].map(([label, highlight], idx) => `
        <rect x="520" y="${52 + idx * 21}" width="208" height="17" fill="${highlight ? 'rgba(242,236,139,0.1)' : 'rgba(230,236,255,0.03)'}" stroke="${highlight ? YELLOW : 'rgba(230,236,255,0.28)'}" stroke-width="0.85"/>
        <text x="624" y="${64 + idx * 21}" text-anchor="middle" font-size="8.4" font-weight="600" fill="${highlight ? YELLOW : ICE}">${label}</text>
      `).join('')}
    </g>
  </svg>`;
}

function renderShortcutsTable() {
  return `
    <div class="sa-tut-shortcuts-wrap">
      <div class="sa-tut-shortcuts-title">${escapeHtml(t('tutorial.shortcutsTitle'))}</div>
      <table class="sa-tut-shortcuts-grid">
        <tbody>
          <tr>
            <td><span class="sa-tut-kbd">Space</span></td>
            <td>${escapeHtml(t('tutorial.shortcutSpace'))}</td>
            <td><span class="sa-tut-kbd">0 / Tab</span></td>
            <td>${escapeHtml(t('tutorial.shortcutCube'))}</td>
          </tr>
          <tr>
            <td><span class="sa-tut-kbd">1 – 6</span></td>
            <td>${escapeHtml(t('tutorial.shortcutFaces'))}</td>
            <td><span class="sa-tut-kbd">W</span></td>
            <td>${escapeHtml(t('tutorial.shortcutWide'))}</td>
          </tr>
          <tr>
            <td><span class="sa-tut-kbd">R</span></td>
            <td>${escapeHtml(t('tutorial.shortcutRec'))}</td>
            <td><span class="sa-tut-kbd">M</span></td>
            <td>${escapeHtml(t('tutorial.shortcutMutate'))}</td>
          </tr>
          <tr>
            <td><span class="sa-tut-kbd">← / →</span></td>
            <td>${escapeHtml(t('tutorial.shortcutArrows'))}</td>
            <td><span class="sa-tut-kbd">Esc</span></td>
            <td>${escapeHtml(t('tutorial.shortcutEsc'))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

export class TutorialController {
  constructor({ rootEl, state, onStartDemo, onClose } = {}) {
    this.rootEl = rootEl || null;
    this.state = state || { lang: 'en', tutorialOpen: false, tutorialStep: 0 };
    this.onStartDemo = typeof onStartDemo === 'function' ? onStartDemo : null;
    this.onClose = typeof onClose === 'function' ? onClose : null;

    this._open = false;
    this._step = 0;
    this._boundKeydown = this._handleKeydown.bind(this);
    this._keyListenerAttached = false;
  }

  _clampStep(step) {
    const num = Number.isFinite(Number(step)) ? Math.floor(Number(step)) : 0;
    return Math.max(0, Math.min(TOTAL_STEPS - 1, num));
  }

  _attachKeyListener() {
    if (this._keyListenerAttached || typeof window === 'undefined') return;
    window.addEventListener('keydown', this._boundKeydown);
    this._keyListenerAttached = true;
  }

  _detachKeyListener() {
    if (!this._keyListenerAttached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._boundKeydown);
    this._keyListenerAttached = false;
  }

  _handleKeydown(event) {
    if (!this._open) return;
    const tag = event.target?.tagName?.toUpperCase?.();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.close();
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = this._clampStep(this._step + 1);
      if (next !== this._step) {
        this._step = next;
        if (this.state) this.state.tutorialStep = next;
        this.render();
      }
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = this._clampStep(this._step - 1);
      if (next !== this._step) {
        this._step = next;
        if (this.state) this.state.tutorialStep = next;
        this.render();
      }
    }
  }

  open(step = 0) {
    this._step = this._clampStep(step);
    this._open = true;
    if (this.state) {
      this.state.tutorialOpen = true;
      this.state.tutorialStep = this._step;
    }
    this._attachKeyListener();
    this.render();
  }

  close() {
    const wasOpen = this._open;
    this._open = false;
    if (this.state) {
      this.state.tutorialOpen = false;
    }
    this._detachKeyListener();
    if (this.rootEl) {
      this.rootEl.innerHTML = '';
    }
    if (wasOpen && this.onClose) {
      this.onClose();
    }
  }

  isOpen() {
    return this._open;
  }

  destroy() {
    this._open = false;
    this._detachKeyListener();
    if (this.rootEl) {
      this.rootEl.innerHTML = '';
    }
  }

  _getStepSvg(step) {
    switch (step) {
      case 0: return renderStep1Svg();
      case 1: return renderStep2Svg();
      case 2: return renderStep3Svg();
      case 3: return renderStep4Svg();
      case 4: return renderStep5Svg();
      default: return renderStep1Svg();
    }
  }

  render() {
    if (!this.rootEl) return;
    if (!this._open) {
      this.rootEl.innerHTML = '';
      return;
    }

    ensureStylesInjected();

    const stepNum = this._step + 1;
    const hideChecked = getHideTutorialFlag();

    const title = escapeHtml(t(`tutorial.step${stepNum}Title`));
    const body = escapeHtml(t(`tutorial.step${stepNum}Body`));
    const tip = escapeHtml(t(`tutorial.step${stepNum}Tip`));
    const stepOf = escapeHtml(t('tutorial.stepOf', { current: stepNum, total: TOTAL_STEPS }));

    const dotsHtml = Array.from({ length: TOTAL_STEPS }, (_, idx) => {
      const cls = idx === this._step ? 'is-active' : idx < this._step ? 'is-done' : '';
      return `<button type="button" class="sa-tut-dot ${cls}" data-tut-dot="${idx}" aria-label="${escapeHtml(t('tutorial.stepOf', { current: idx + 1, total: TOTAL_STEPS }))}"></button>`;
    }).join('');

    const isLast = this._step === TOTAL_STEPS - 1;

    this.rootEl.innerHTML = `
      <div class="sa-tut-backdrop" data-tut-backdrop="1" dir="ltr" role="dialog" aria-modal="true" aria-labelledby="sa-tut-step-heading">
        <div class="sa-tut-modal" data-tut-modal="1">
          <span class="sa-tut-corner sa-tut-corner--tl" aria-hidden="true"></span>
          <span class="sa-tut-corner sa-tut-corner--tr" aria-hidden="true"></span>
          <span class="sa-tut-corner sa-tut-corner--bl" aria-hidden="true"></span>
          <span class="sa-tut-corner sa-tut-corner--br" aria-hidden="true"></span>

          <div class="sa-tut-header">
            <div class="sa-tut-brand-group">
              <span class="sa-tut-badge">SYNTHא</span>
              <h2 class="sa-tut-header-title">${escapeHtml(t('tutorial.title'))}</h2>
            </div>
            <div class="sa-tut-header-controls">
              <span class="sa-tut-step-counter">${stepOf}</span>
              <button type="button" class="sa-tut-close-btn" data-tut-close="1" aria-label="${escapeHtml(t('tutorial.finish'))}">×</button>
            </div>
          </div>

          <div class="sa-tut-body">
            <div class="sa-tut-diagram-frame">
              ${this._getStepSvg(this._step)}
            </div>
            <div class="sa-tut-copy">
              <h3 class="sa-tut-step-title" id="sa-tut-step-heading">${title}</h3>
              <p class="sa-tut-step-body">${body}</p>
              <div class="sa-tut-tip">
                <span class="sa-tut-tip-dot" aria-hidden="true"></span>
                <span>${tip}</span>
              </div>
              ${isLast ? renderShortcutsTable() : ''}
            </div>
          </div>

          <div class="sa-tut-progress-row">
            <div class="sa-tut-dots" role="tablist" aria-label="Tutorial steps">
              ${dotsHtml}
            </div>
            <label class="sa-tut-checkbox-label">
              <input type="checkbox" data-tut-dont-show="1"${hideChecked ? ' checked' : ''} />
              <span>${escapeHtml(t('tutorial.dontShow'))}</span>
            </label>
          </div>

          <div class="sa-tut-footer">
            <div class="sa-tut-nav-group">
              <button type="button" class="sa-tut-btn sa-tut-btn--ghost" data-tut-skip="1">${escapeHtml(t('tutorial.skip'))}</button>
              <button type="button" class="sa-tut-btn" data-tut-prev="1"${this._step === 0 ? ' disabled' : ''}>← ${escapeHtml(t('tutorial.prev'))}</button>
              ${isLast
                ? `<button type="button" class="sa-tut-btn" data-tut-finish="1">${escapeHtml(t('tutorial.finish'))}</button>`
                : `<button type="button" class="sa-tut-btn" data-tut-next="1">${escapeHtml(t('tutorial.next'))} →</button>`}
            </div>
            <button type="button" class="sa-tut-btn sa-tut-btn--cta" data-tut-demo="1">${escapeHtml(t('tutorial.startDemo'))}</button>
          </div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    if (!this.rootEl || typeof this.rootEl.querySelector !== 'function') return;

    const backdrop = this.rootEl.querySelector('[data-tut-backdrop]');
    if (backdrop) {
      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) {
          this.close();
        }
      });
    }

    const closeBtn = this.rootEl.querySelector('[data-tut-close]');
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());

    const skipBtn = this.rootEl.querySelector('[data-tut-skip]');
    if (skipBtn) skipBtn.addEventListener('click', () => this.close());

    const finishBtn = this.rootEl.querySelector('[data-tut-finish]');
    if (finishBtn) finishBtn.addEventListener('click', () => this.close());

    const prevBtn = this.rootEl.querySelector('[data-tut-prev]');
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        this._step = this._clampStep(this._step - 1);
        if (this.state) this.state.tutorialStep = this._step;
        this.render();
      });
    }

    const nextBtn = this.rootEl.querySelector('[data-tut-next]');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        this._step = this._clampStep(this._step + 1);
        if (this.state) this.state.tutorialStep = this._step;
        this.render();
      });
    }

    const demoBtn = this.rootEl.querySelector('[data-tut-demo]');
    if (demoBtn) {
      demoBtn.addEventListener('click', () => {
        const startCb = this.onStartDemo;
        this.close();
        if (startCb) startCb();
      });
    }

    const dontShowInput = this.rootEl.querySelector('[data-tut-dont-show]');
    if (dontShowInput) {
      dontShowInput.addEventListener('change', (event) => {
        setHideTutorialOnLaunch(Boolean(event.target?.checked));
      });
    }

    const dotBtns = this.rootEl.querySelectorAll('[data-tut-dot]');
    for (const dot of dotBtns) {
      dot.addEventListener('click', () => {
        const idx = Number(dot.getAttribute('data-tut-dot'));
        this._step = this._clampStep(idx);
        if (this.state) this.state.tutorialStep = this._step;
        this.render();
      });
    }
  }
}
