// Face 5: MIXER — 8 compact Blueprint channel strips, Aux A/B, Master Stereo, calibrated dB VU meters & Selected Track Quick Bar
import {
  ENGINE_TYPES,
  INSERT_FX_TYPES,
  SYNTH_PRESET_LABELS,
  TRACK_COLORS,
  bus,
  midiToFreq,
} from '../contracts.js';
import { t } from '../i18n.js';

const VU_HEIGHT_PX = 104;
const VU_WIDTH_PX = 16;
const VU_DB_FLOOR = -48;
const VU_DB_RANGE = 48; // -48 dB .. 0 dB mapped linearly to [0 .. 1]
const CLIP_HOLD_MS = 1200;

const VU_SCALE_MARKS = [
  { label: '0', pct: 100, cls: 'is-clip' },
  { label: '-6', pct: 87.5, cls: 'is-hot' },
  { label: '-12', pct: 75, cls: 'is-hot' },
  { label: '-24', pct: 50, cls: '' },
  { label: '-36', pct: 25, cls: '' },
];

const VU_GRADIENT =
  'linear-gradient(to top, #E6ECFF 0%, #E6ECFF 75%, #F2EC8B 75%, #F2EC8B 96%, #E84855 96%, #E84855 100%)';

const VU_GHOST_GRADIENT =
  'linear-gradient(to top, rgba(230,236,255,0.08) 0%, rgba(230,236,255,0.08) 75%, rgba(242,236,139,0.11) 75%, rgba(242,236,139,0.11) 96%, rgba(232,72,85,0.16) 96%, rgba(232,72,85,0.16) 100%)';

function tr(key, fallback, vars) {
  const out = t('en', key, vars);
  return !out || out === key ? fallback : out;
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

function ampToDb(amp) {
  const a = Number(amp);
  if (!Number.isFinite(a) || a <= 0.00005) return -Infinity;
  return 20 * Math.log10(a);
}

function dbToNorm(db) {
  if (!Number.isFinite(db)) return 0;
  return clamp((db - VU_DB_FLOOR) / VU_DB_RANGE, 0, 1);
}

function gainToDbText(gain) {
  const g = Number(gain);
  if (!Number.isFinite(g) || g <= 0.0005) return '-∞';
  const db = 20 * Math.log10(g);
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

function meterDbText(db, isClip) {
  if (isClip) return 'CLIP';
  if (!Number.isFinite(db) || db <= VU_DB_FLOOR + 0.05) return '-∞';
  const clamped = Math.min(0, db);
  return clamped.toFixed(1);
}

function panToText(pan) {
  const p = Number(pan) || 0;
  if (Math.abs(p) < 0.02) return 'C';
  return p < 0 ? `L${Math.round(Math.abs(p) * 100)}` : `R${Math.round(p * 100)}`;
}

function formatFreq(hz) {
  const f = Number(hz) || 0;
  if (f >= 1000) return `${(f / 1000).toFixed(2)} kHz`;
  return `${Math.round(f)} Hz`;
}

function buildVuScaleHtml(side = 'right') {
  const ticks = VU_SCALE_MARKS.map((m) => {
    const posStyle = m.pct >= 100 ? 'top:0;transform:translateY(-2px);' : `bottom:${m.pct}%;transform:translateY(50%);`;
    const color =
      m.cls === 'is-clip'
        ? '#E84855'
        : m.cls === 'is-hot'
          ? 'rgba(242,236,139,0.78)'
          : 'rgba(230,236,255,0.52)';
    const tickBg = m.cls === 'is-clip' ? '#E84855' : m.cls === 'is-hot' ? '#F2EC8B' : 'rgba(230,236,255,0.38)';
    if (side === 'left') {
      return `
        <span style="position:absolute;right:0;${posStyle}display:flex;align-items:center;gap:2px;font-size:8px;line-height:1;font-family:ui-monospace,monospace;color:${color};white-space:nowrap;">
          <span>${m.label}</span>
          <span style="width:3px;height:1px;background:${tickBg};display:inline-block;"></span>
        </span>
      `;
    }
    return `
      <span style="position:absolute;left:0;${posStyle}display:flex;align-items:center;gap:2px;font-size:8px;line-height:1;font-family:ui-monospace,monospace;color:${color};white-space:nowrap;">
        <span style="width:3px;height:1px;background:${tickBg};display:inline-block;"></span>
        <span>${m.label}</span>
      </span>
    `;
  }).join('');

  return `<div class="vu-scale" aria-hidden="true" style="position:relative;width:22px;height:${VU_HEIGHT_PX}px;flex:0 0 22px;user-select:none;pointer-events:none;">${ticks}</div>`;
}

function buildVuMeterHtml({ fillAttr, peakAttr, boxAttr = '', title = '' }) {
  return `
    <div class="vu-meter" ${boxAttr} title="${escHtml(title)}" style="position:relative;box-sizing:content-box;width:${VU_WIDTH_PX}px;height:${VU_HEIGHT_PX}px;flex:0 0 ${VU_WIDTH_PX}px;background:#04061B;border:1px solid rgba(230,236,255,0.34);overflow:hidden;">
      <div style="position:absolute;inset:0;background:${VU_GHOST_GRADIENT};pointer-events:none;z-index:0;"></div>
      <div class="vu-fill" ${fillAttr} style="position:absolute;left:0;right:0;bottom:0;height:0%;background:${VU_GRADIENT};background-size:100% ${VU_HEIGHT_PX}px;background-position:left bottom;background-repeat:no-repeat;will-change:height;z-index:1;"></div>
      <div class="vu-seg-mask" style="position:absolute;inset:0;background:repeating-linear-gradient(to top, transparent 0px, transparent 3px, #04061B 3px, #04061B 5px);pointer-events:none;z-index:2;"></div>
      <div class="vu-peak" ${peakAttr} style="position:absolute;left:0;right:0;bottom:0%;height:2px;background:#F2EC8B;box-shadow:0 0 5px rgba(242,236,139,0.85);opacity:0;pointer-events:none;z-index:3;"></div>
    </div>
  `;
}

function buildDbReadoutHtml(attr, extraStyle = '') {
  return `<div class="vu-db-readout" ${attr} style="min-width:34px;padding:1px 3px;background:#04061B;border:1px solid rgba(230,236,255,0.2);font-size:9px;line-height:1.25;font-family:ui-monospace,monospace;text-align:center;color:rgba(230,236,255,0.68);letter-spacing:0.01em;${extraStyle}">-∞</div>`;
}

const ENGINE_LABELS = {
  hybrid: 'HYBRID',
  granular: 'GRANULAR',
  tamboura: 'TAMBOURA',
  guitar: 'GUITAR',
  midi: 'MIDI',
};

const EXCITER_SHORT = {
  acoustic_bow: 'ACOUSTIC BOW',
  metallic_shimmer: 'METAL SHIMMER',
  pink_noise: 'PINK NOISE',
  harmonic_organ: 'ORGAN',
  wood_mallet: 'WOOD MALLET',
};

export class FaceMixer {
  constructor({
    rootEl,
    state,
    audioEngine,
    midiBridge,
    onSelectTrack,
    onOpenSynthLab,
    onStateChange,
    onToast,
  }) {
    this.rootEl = rootEl;
    this.state = state;
    this.audioEngine = audioEngine;
    this.midiBridge = midiBridge;
    this.onSelectTrack = onSelectTrack;
    this.onOpenSynthLab = onOpenSynthLab;
    this.onStateChange = onStateChange;
    this.onToast = onToast;

    this._visible = false;
    this._rafId = null;
    this._destroyed = false;
    this._lastFrameMs = 0;

    // 0..7 = tracks, 8 = aux return, 9 = master L, 10 = master R
    this._peakHold = new Float32Array(11);
    this._clipUntil = new Float64Array(11);
    this._lastDbText = new Array(11).fill('');
    this._lastDbTone = new Array(11).fill('');

    this._meterRefs = [];
    this._auxMeter = null;
    this._masterMeterL = null;
    this._masterMeterR = null;
  }

  _getMidiOutputs() {
    try {
      return this.midiBridge?.getOutputs?.() || [];
    } catch (_err) {
      return [];
    }
  }

  _buildMidiOutputOptions(selectedId) {
    const outputs = this._getMidiOutputs();
    const noneLabel = tr('mixer.midiNone', '— None —');
    const opts = [`<option value="" ${!selectedId ? 'selected' : ''}>${escHtml(noneLabel)}</option>`];
    for (const out of outputs) {
      const sel = out.id === selectedId ? 'selected' : '';
      const name = out.manufacturer ? `${out.name} (${out.manufacturer})` : out.name;
      opts.push(`<option value="${escHtml(out.id)}" ${sel}>${escHtml(name)}</option>`);
    }
    return opts.join('');
  }

  _buildChannelStripHtml(track) {
    const id = track.id;
    const isSel = Number(this.state.selectedTrackId) === id;
    const tone = TRACK_COLORS[id % TRACK_COLORS.length] || '#E6ECFF';
    const topBarColor = isSel ? '#F2EC8B' : tone;
    const engineOpts = ENGINE_TYPES.map((e) => {
      const sel = track.engine === e ? 'selected' : '';
      return `<option value="${e}" ${sel}>${escHtml(tr(`engine.${e}`, ENGINE_LABELS[e] || e.toUpperCase()))}</option>`;
    }).join('');

    const makeFxBlock = (slotKey, slotIdx, labelFallback) => {
      const cfg = track[slotKey] || { type: 'none', amount: 0.35, freq: 2400 };
      const fxOpts = INSERT_FX_TYPES.map((fx) => {
        const sel = cfg.type === fx ? 'selected' : '';
        return `<option value="${fx}" ${sel}>${escHtml(tr(`fx.${fx}`, fx.toUpperCase()))}</option>`;
      }).join('');
      return `
        <div class="strip-fx-slot" style="border-top:1px solid rgba(230,236,255,0.12);padding-top:3px;margin-top:2px;">
          <div style="font-size:8px;color:rgba(230,236,255,0.42);letter-spacing:0.06em;margin-bottom:2px;">${escHtml(labelFallback)}</div>
          <select class="bp-select" data-trk="${id}" data-fx-slot="${slotIdx}" data-fx-field="type" style="width:100%;font-size:9px;padding:2px 2px;margin-bottom:2px;">
            ${fxOpts}
          </select>
          <div style="display:flex;align-items:center;gap:3px;margin-bottom:1px;">
            <span style="font-size:8px;color:rgba(230,236,255,0.52);width:18px;flex:0 0 18px;">AM</span>
            <input type="range" class="bp-slider" data-trk="${id}" data-fx-slot="${slotIdx}" data-fx-field="amount" min="0" max="1" step="0.01" value="${Number(cfg.amount ?? 0.3).toFixed(2)}" style="flex:1;min-width:0;" />
          </div>
          <div style="display:flex;align-items:center;gap:3px;">
            <span style="font-size:8px;color:rgba(230,236,255,0.52);width:18px;flex:0 0 18px;">FQ</span>
            <input type="range" class="bp-slider" data-trk="${id}" data-fx-slot="${slotIdx}" data-fx-field="freq" min="80" max="12000" step="10" value="${Math.round(Number(cfg.freq ?? 2000))}" style="flex:1;min-width:0;" />
          </div>
        </div>
      `;
    };

    const chOpts = Array.from({ length: 16 }, (_, i) => {
      const ch = i + 1;
      return `<option value="${ch}" ${Number(track.midiChannel) === ch ? 'selected' : ''}>${ch}</option>`;
    }).join('');

    const muteStyle = track.mute
      ? 'background:#E6ECFF;color:#060824;border-color:#E6ECFF;font-weight:700;'
      : '';
    const soloStyle = track.solo
      ? 'background:#F2EC8B;color:#060824;border-color:#F2EC8B;font-weight:700;'
      : '';
    const armStyle = track.recArm
      ? 'background:#E84855;color:#060824;border-color:#E84855;font-weight:700;'
      : '';

    return `
      <div class="channel-strip ${isSel ? 'selected' : ''}" data-strip-id="${id}" style="flex:0 0 101px;width:101px;min-width:101px;box-sizing:border-box;display:flex;flex-direction:column;gap:3px;padding:5px 4px;background:#080B32;border:1px solid ${isSel ? '#F2EC8B' : 'rgba(230,236,255,0.2)'};box-shadow:${isSel ? 'inset 0 0 0 1px rgba(242,236,139,0.28)' : 'none'};position:relative;">
        <div data-strip-topbar="${id}" style="position:absolute;top:0;left:0;right:0;height:2px;background:${topBarColor};opacity:${track.mute ? '0.28' : '0.95'};"></div>

        <button type="button" class="strip-select-btn" data-select-trk="${id}" style="display:flex;align-items:center;justify-content:space-between;gap:3px;background:#04061B;border:1px solid ${isSel ? 'rgba(242,236,139,0.65)' : 'rgba(230,236,255,0.18)'};padding:3px 4px;margin-top:1px;color:#E6ECFF;cursor:pointer;text-align:left;width:100%;box-sizing:border-box;">
          <span style="display:flex;align-items:center;gap:4px;min-width:0;">
            <span style="width:6px;height:6px;border-radius:50%;background:${isSel ? '#F2EC8B' : '#E6ECFF'};opacity:${track.enabled && !track.mute ? '1' : '0.35'};flex:0 0 auto;"></span>
            <span style="font-size:10px;font-weight:700;color:${isSel ? '#F2EC8B' : '#E6ECFF'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(track.gene || `GENE_${id + 1}`)}</span>
          </span>
          <span style="font-size:9px;color:rgba(230,236,255,0.45);flex:0 0 auto;font-family:ui-monospace,monospace;">${id + 1}</span>
        </button>

        <select class="bp-select" data-trk="${id}" data-field="engine" style="width:100%;font-size:9px;padding:2px 3px;">
          ${engineOpts}
        </select>

        <div class="fader-wrap" style="display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:6px 4px 5px;background:#04061B;border:1px solid rgba(230,236,255,0.18);">
          <div style="display:flex;align-items:center;justify-content:center;gap:5px;height:${VU_HEIGHT_PX}px;">
            <div style="display:flex;align-items:center;justify-content:center;width:20px;height:${VU_HEIGHT_PX}px;flex:0 0 20px;">
              <input type="range" class="bp-slider bp-fader-vert" data-trk="${id}" data-field="gain" min="0" max="1" step="0.01" value="${Number(track.gain ?? 0.75).toFixed(2)}" orient="vertical" aria-label="Track ${id + 1} gain" style="writing-mode:vertical-lr;direction:rtl;width:16px;height:${VU_HEIGHT_PX - 2}px;cursor:pointer;" />
            </div>
            <div style="display:flex;align-items:center;gap:3px;">
              ${buildVuMeterHtml({
                fillAttr: `data-vu-trk="${id}"`,
                peakAttr: `data-vu-peak-trk="${id}"`,
                boxAttr: `data-vu-box-trk="${id}"`,
                title: `CH ${id + 1} Peak Meter (dBFS)`,
              })}
              ${buildVuScaleHtml('right')}
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:2px;">
            <span data-gain-lbl="${id}" style="font-size:8px;font-family:ui-monospace,monospace;color:rgba(230,236,255,0.68);white-space:nowrap;">${escHtml(gainToDbText(track.gain))}</span>
            ${buildDbReadoutHtml(`data-vu-db-trk="${id}"`, 'min-width:30px;padding:1px 2px;font-size:8.5px;')}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:1px;">
          <div style="display:flex;justify-content:space-between;font-size:8px;color:rgba(230,236,255,0.52);font-family:ui-monospace,monospace;">
            <span>PAN</span>
            <span data-pan-lbl="${id}" style="color:#E6ECFF;">${escHtml(panToText(track.pan))}</span>
          </div>
          <input type="range" class="bp-slider" data-trk="${id}" data-field="pan" min="-1" max="1" step="0.01" value="${Number(track.pan ?? 0).toFixed(2)}" style="width:100%;" />
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1.25fr;gap:2px;">
          <button type="button" class="bp-btn bp-btn-sm ${track.mute ? 'bp-btn-active' : ''}" data-trk="${id}" data-toggle="mute" style="padding:2px 1px;font-size:9px;${muteStyle}" title="Mute">M</button>
          <button type="button" class="bp-btn bp-btn-sm ${track.solo ? 'bp-btn-active' : ''}" data-trk="${id}" data-toggle="solo" style="padding:2px 1px;font-size:9px;${soloStyle}" title="Solo">S</button>
          <button type="button" class="bp-btn bp-btn-sm ${track.recArm ? 'bp-btn-danger bp-btn-active' : ''}" data-trk="${id}" data-toggle="recArm" style="padding:2px 1px;font-size:9px;${armStyle}" title="Arm for Recording">ARM</button>
        </div>

        ${makeFxBlock('insert1', 0, 'INS 1')}
        ${makeFxBlock('insert2', 1, 'INS 2')}

        <div style="border-top:1px solid rgba(230,236,255,0.12);padding-top:3px;display:flex;flex-direction:column;gap:2px;">
          <div style="display:flex;align-items:center;gap:3px;">
            <span style="font-size:8px;color:rgba(230,236,255,0.52);width:18px;flex:0 0 18px;">AX1</span>
            <input type="range" class="bp-slider" data-trk="${id}" data-field="auxA" min="0" max="1" step="0.01" value="${Number(track.auxA ?? 0).toFixed(2)}" style="flex:1;min-width:0;" title="Aux A Reverb Send" />
          </div>
          <div style="display:flex;align-items:center;gap:3px;">
            <span style="font-size:8px;color:rgba(230,236,255,0.52);width:18px;flex:0 0 18px;">AX2</span>
            <input type="range" class="bp-slider" data-trk="${id}" data-field="auxB" min="0" max="1" step="0.01" value="${Number(track.auxB ?? 0).toFixed(2)}" style="flex:1;min-width:0;" title="Aux B Delay Send" />
          </div>
        </div>

        <div style="border-top:1px solid rgba(230,236,255,0.12);padding-top:3px;display:flex;align-items:center;justify-content:space-between;gap:2px;font-size:8.5px;">
          <label style="display:flex;align-items:center;gap:2px;color:rgba(230,236,255,0.62);cursor:pointer;">
            <input type="checkbox" data-trk="${id}" data-field="midiEnabled" ${track.midiEnabled ? 'checked' : ''} style="margin:0;" />
            <span>MID</span>
          </label>
          <div style="display:flex;align-items:center;gap:2px;">
            <span style="font-size:8px;color:rgba(230,236,255,0.4);">C</span>
            <select class="bp-select" data-trk="${id}" data-field="midiChannel" style="font-size:9px;padding:1px 2px;width:36px;">
              ${chOpts}
            </select>
          </div>
        </div>
      </div>
    `;
  }

  _buildAuxStripHtml() {
    const auxA = this.state.mixer?.auxA || { decay: 2.6, damp: 0.4, returnGain: 0.65 };
    const auxB = this.state.mixer?.auxB || { timeBeats: 0.75, feedback: 0.42, tone: 3200, returnGain: 0.55 };

    return `
      <div class="aux-strip" style="flex:0 0 142px;width:142px;min-width:142px;box-sizing:border-box;display:flex;flex-direction:column;gap:3px;padding:5px;background:#0A0E3D;border:1px solid rgba(230,236,255,0.34);position:relative;">
        <div style="position:absolute;top:0;left:0;right:0;height:2px;background:#E6ECFF;"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:1px;">
          <span style="font-size:10px;font-weight:700;color:#E6ECFF;letter-spacing:0.06em;">AUX A / B</span>
          <span style="font-size:8px;color:rgba(230,236,255,0.48);font-family:ui-monospace,monospace;">RET</span>
        </div>

        <div class="fader-wrap" style="display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 4px 5px;background:#04061B;border:1px solid rgba(230,236,255,0.2);">
          <div style="display:flex;align-items:center;justify-content:center;gap:4px;height:${VU_HEIGHT_PX}px;">
            <div style="display:flex;flex-direction:column;align-items:center;justify-content:space-between;height:${VU_HEIGHT_PX}px;width:54px;font-size:8px;color:rgba(230,236,255,0.58);padding:2px 0;box-sizing:border-box;">
              <div style="display:flex;flex-direction:column;align-items:center;gap:2px;width:100%;">
                <span style="font-family:ui-monospace,monospace;letter-spacing:0.04em;">REV RET</span>
                <input type="range" class="bp-slider" data-aux="auxA" data-param="returnGain" min="0" max="1" step="0.01" value="${Number(auxA.returnGain).toFixed(2)}" style="width:100%;" />
                <span data-aux-lbl="auxA.returnGain" style="font-family:ui-monospace,monospace;color:#E6ECFF;">${escHtml(gainToDbText(auxA.returnGain))}</span>
              </div>
              <div style="display:flex;flex-direction:column;align-items:center;gap:2px;width:100%;border-top:1px solid rgba(230,236,255,0.12);padding-top:4px;">
                <span style="font-family:ui-monospace,monospace;letter-spacing:0.04em;">DLY RET</span>
                <input type="range" class="bp-slider" data-aux="auxB" data-param="returnGain" min="0" max="1" step="0.01" value="${Number(auxB.returnGain).toFixed(2)}" style="width:100%;" />
                <span data-aux-lbl="auxB.returnGain" style="font-family:ui-monospace,monospace;color:#E6ECFF;">${escHtml(gainToDbText(auxB.returnGain))}</span>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:3px;">
              ${buildVuMeterHtml({
                fillAttr: 'data-vu-aux="1"',
                peakAttr: 'data-vu-peak-aux="1"',
                boxAttr: 'data-vu-box-aux="1"',
                title: 'AUX A+B Return Peak Meter (dBFS)',
              })}
              ${buildVuScaleHtml('right')}
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;width:100%;gap:4px;">
            <span style="font-size:8.5px;font-family:ui-monospace,monospace;color:rgba(230,236,255,0.52);">BUS PEAK</span>
            ${buildDbReadoutHtml('data-vu-db-aux="1"', 'min-width:38px;')}
          </div>
        </div>

        <div style="border:1px solid rgba(230,236,255,0.16);padding:5px;background:rgba(4,6,27,0.65);display:flex;flex-direction:column;gap:3px;">
          <div style="font-size:9px;font-weight:700;color:#E6ECFF;letter-spacing:0.05em;">AUX A · REVERB</div>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>DECAY</span><span data-aux-lbl="auxA.decay" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Number(auxA.decay).toFixed(2)} s</span></span>
            <input type="range" class="bp-slider" data-aux="auxA" data-param="decay" min="0.2" max="8" step="0.05" value="${Number(auxA.decay).toFixed(2)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>DAMP</span><span data-aux-lbl="auxA.damp" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Math.round(Number(auxA.damp) * 100)}%</span></span>
            <input type="range" class="bp-slider" data-aux="auxA" data-param="damp" min="0" max="1" step="0.01" value="${Number(auxA.damp).toFixed(2)}" />
          </label>
        </div>

        <div style="border:1px solid rgba(230,236,255,0.16);padding:5px;background:rgba(4,6,27,0.65);display:flex;flex-direction:column;gap:3px;">
          <div style="font-size:9px;font-weight:700;color:#E6ECFF;letter-spacing:0.05em;">AUX B · DELAY</div>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>TIME</span><span data-aux-lbl="auxB.timeBeats" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Number(auxB.timeBeats).toFixed(2)} b</span></span>
            <input type="range" class="bp-slider" data-aux="auxB" data-param="timeBeats" min="0.125" max="2" step="0.0625" value="${Number(auxB.timeBeats).toFixed(4)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>FEEDBACK</span><span data-aux-lbl="auxB.feedback" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Math.round(Number(auxB.feedback) * 100)}%</span></span>
            <input type="range" class="bp-slider" data-aux="auxB" data-param="feedback" min="0" max="0.92" step="0.01" value="${Number(auxB.feedback).toFixed(2)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>TONE</span><span data-aux-lbl="auxB.tone" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${escHtml(formatFreq(auxB.tone))}</span></span>
            <input type="range" class="bp-slider" data-aux="auxB" data-param="tone" min="300" max="12000" step="20" value="${Math.round(Number(auxB.tone))}" />
          </label>
        </div>
      </div>
    `;
  }

  _buildMasterStripHtml() {
    const m = this.state.mixer?.master || { gain: 0.85, eqLow: 0, eqMid: 0, eqHigh: 0, width: 1.0, limiterThresh: -1.5 };

    return `
      <div class="master-strip" style="flex:0 0 166px;width:166px;min-width:166px;box-sizing:border-box;display:flex;flex-direction:column;gap:3px;padding:5px;background:#0A0E3D;border:1px solid rgba(242,236,139,0.52);position:relative;">
        <div style="position:absolute;top:0;left:0;right:0;height:2px;background:#F2EC8B;"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:1px;">
          <span style="font-size:10px;font-weight:700;color:#F2EC8B;letter-spacing:0.06em;">MASTER OUT</span>
          <span style="font-size:8px;color:rgba(242,236,139,0.72);font-family:ui-monospace,monospace;">L / R</span>
        </div>

        <div class="fader-wrap" style="display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:6px 5px 5px;background:#04061B;border:1px solid rgba(242,236,139,0.28);">
          <div style="display:flex;align-items:center;justify-content:center;gap:6px;height:${VU_HEIGHT_PX}px;">
            <div style="display:flex;align-items:center;justify-content:center;width:22px;height:${VU_HEIGHT_PX}px;flex:0 0 22px;">
              <input type="range" class="bp-slider bp-fader-vert" data-master="gain" min="0" max="1.25" step="0.01" value="${Number(m.gain).toFixed(2)}" orient="vertical" aria-label="Master gain" style="writing-mode:vertical-lr;direction:rtl;width:16px;height:${VU_HEIGHT_PX - 2}px;cursor:pointer;" />
            </div>
            <div style="display:flex;align-items:center;gap:4px;">
              ${buildVuMeterHtml({
                fillAttr: 'data-vu-master="L"',
                peakAttr: 'data-vu-peak-master="L"',
                boxAttr: 'data-vu-box-master="L"',
                title: 'Master Left Peak Meter (dBFS)',
              })}
              ${buildVuMeterHtml({
                fillAttr: 'data-vu-master="R"',
                peakAttr: 'data-vu-peak-master="R"',
                boxAttr: 'data-vu-box-master="R"',
                title: 'Master Right Peak Meter (dBFS)',
              })}
              ${buildVuScaleHtml('right')}
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
            <span data-master-lbl="gain" style="font-size:9px;font-family:ui-monospace,monospace;color:#F2EC8B;white-space:nowrap;">${escHtml(gainToDbText(m.gain))}</span>
            <div style="display:flex;gap:3px;align-items:center;">
              <span style="font-size:8px;color:rgba(230,236,255,0.45);font-family:ui-monospace,monospace;">L</span>
              ${buildDbReadoutHtml('data-vu-db-master="L"', 'min-width:30px;padding:1px 2px;font-size:8.5px;')}
              <span style="font-size:8px;color:rgba(230,236,255,0.45);font-family:ui-monospace,monospace;">R</span>
              ${buildDbReadoutHtml('data-vu-db-master="R"', 'min-width:30px;padding:1px 2px;font-size:8.5px;')}
            </div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:3px;border:1px solid rgba(230,236,255,0.16);padding:5px;background:rgba(4,6,27,0.65);">
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>EQ LOW</span><span data-master-lbl="eqLow" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Number(m.eqLow).toFixed(1)} dB</span></span>
            <input type="range" class="bp-slider" data-master="eqLow" min="-12" max="12" step="0.5" value="${Number(m.eqLow).toFixed(1)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>EQ MID</span><span data-master-lbl="eqMid" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Number(m.eqMid).toFixed(1)} dB</span></span>
            <input type="range" class="bp-slider" data-master="eqMid" min="-12" max="12" step="0.5" value="${Number(m.eqMid).toFixed(1)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>EQ HIGH</span><span data-master-lbl="eqHigh" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Number(m.eqHigh).toFixed(1)} dB</span></span>
            <input type="range" class="bp-slider" data-master="eqHigh" min="-12" max="12" step="0.5" value="${Number(m.eqHigh).toFixed(1)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>WIDTH</span><span data-master-lbl="width" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Math.round(Number(m.width) * 100)}%</span></span>
            <input type="range" class="bp-slider" data-master="width" min="0" max="2" step="0.05" value="${Number(m.width).toFixed(2)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:1px;font-size:8.5px;color:rgba(230,236,255,0.6);">
            <span style="display:flex;justify-content:space-between;"><span>LIMITER</span><span data-master-lbl="limiterThresh" style="color:#E6ECFF;font-family:ui-monospace,monospace;">${Number(m.limiterThresh).toFixed(1)} dB</span></span>
            <input type="range" class="bp-slider" data-master="limiterThresh" min="-24" max="0" step="0.5" value="${Number(m.limiterThresh).toFixed(1)}" />
          </label>
        </div>
      </div>
    `;
  }

  _buildQuickBarHtml(track) {
    if (!track) return '';
    const engine = track.engine || 'hybrid';
    const customMeta = track.customSample || this.audioEngine?.getCustomSampleMeta?.(track.id) || null;
    const presetId = track.engineParams?.hybrid?.preset || 'glass_helix';
    let badgeText = '';
    if (customMeta) {
      badgeText = `${customMeta.name} (${Number(customMeta.durationSec || 0).toFixed(1)}s)`;
    } else if (engine === 'hybrid') {
      badgeText = SYNTH_PRESET_LABELS[presetId] || presetId.toUpperCase();
    } else if (engine === 'granular') {
      const ex = track.engineParams?.granular?.exciter || 'acoustic_bow';
      badgeText = EXCITER_SHORT[ex] || ex.toUpperCase();
    } else if (engine === 'midi') {
      badgeText = `CH ${Number(track.midiChannel) || (track.id + 1)}`;
    } else {
      badgeText = ENGINE_LABELS[engine] || engine.toUpperCase();
    }

    const midiOutId = this.state.mixer?.midiOutputId || '';

    return `
      <div class="mixer-quick-bar" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;">
          <span class="bp-badge" style="color:#F2EC8B;border-color:rgba(242,236,139,0.52);font-weight:700;">CH ${track.id + 1} · ${escHtml(track.gene || `GENE_${track.id + 1}`)}</span>
          <span class="bp-badge" style="color:#E6ECFF;border-color:rgba(230,236,255,0.3);">${escHtml(ENGINE_LABELS[engine] || engine.toUpperCase())}</span>
          <span class="bp-badge" style="color:${customMeta ? '#F2EC8B' : 'rgba(230,236,255,0.72)'};border-color:${customMeta ? 'rgba(242,236,139,0.45)' : 'rgba(230,236,255,0.2)'};max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(badgeText)}</span>

          <div class="wav-dropzone" data-wav-drop role="button" tabindex="0" title="Drop or click to load custom .WAV sample into this track" style="display:inline-flex;align-items:center;gap:5px;padding:3px 7px;border:1px dashed ${customMeta ? '#F2EC8B' : 'rgba(230,236,255,0.36)'};background:#04061B;color:${customMeta ? '#F2EC8B' : 'rgba(230,236,255,0.68)'};font-size:10px;font-family:ui-monospace,monospace;cursor:pointer;">
            <span>${customMeta ? 'WAV LOADED' : 'DROP .WAV'}</span>
            <input type="file" data-wav-input accept="audio/*,.wav,.mp3,.ogg,.flac,.aiff,.m4a" style="display:none;" />
            ${customMeta ? '<button type="button" class="bp-btn bp-btn-sm" data-action="clear-wav" style="padding:0 4px;font-size:9px;line-height:1.3;" title="Clear custom sample">×</button>' : ''}
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;">
          <button type="button" class="bp-btn bp-btn-sm" data-action="audition-track" title="Audition selected track">♪ TEST</button>
          <button type="button" class="bp-btn bp-btn-sm bp-btn-accent bp-btn-active" data-action="open-synth-lab" style="font-weight:700;letter-spacing:0.04em;">EDIT IN SYNTH LAB [3] →</button>
          <span style="width:1px;height:18px;background:rgba(230,236,255,0.16);margin:0 2px;"></span>
          <label style="display:inline-flex;align-items:center;gap:4px;font-size:9px;color:rgba(230,236,255,0.58);letter-spacing:0.04em;">
            <span>MIDI</span>
            <select class="bp-select" data-action="midi-device" style="font-size:10px;padding:2px 4px;max-width:136px;">
              ${this._buildMidiOutputOptions(midiOutId)}
            </select>
          </label>
          <button type="button" class="bp-btn bp-btn-sm" data-action="refresh-midi" style="padding:2px 5px;font-size:10px;" title="Refresh WebMIDI outputs">↻</button>
          <button type="button" class="bp-btn bp-btn-sm" data-action="midi-panic" style="border-color:rgba(230,236,255,0.46);color:#E6ECFF;font-weight:700;letter-spacing:0.05em;" title="All Notes Off">■ PANIC</button>
        </div>
      </div>
    `;
  }

  render() {
    if (!this.rootEl || this._destroyed) return;
    const prevScrollEl = this.rootEl.querySelector('.mixer-strips');
    const savedScrollLeft = prevScrollEl ? prevScrollEl.scrollLeft : 0;

    const tracks = (this.state.tracks || []).slice(0, 8);
    const selId = Math.max(0, Math.min(Math.max(0, tracks.length - 1), Number(this.state.selectedTrackId) || 0));
    this.state.selectedTrackId = selId;
    const selectedTrack = tracks[selId];

    const stripsHtml = tracks.map((trk) => this._buildChannelStripHtml(trk)).join('');

    this.rootEl.innerHTML = `
      <div class="mixer-layout" style="display:flex;flex-direction:column;gap:4px;width:100%;height:100%;min-height:0;overflow-y:auto;overflow-x:hidden;padding:6px;box-sizing:border-box;">
        <section class="panel" style="padding:5px 6px;display:flex;flex-direction:column;gap:4px;flex:0 0 auto;background:#080B32;border:1px solid rgba(230,236,255,0.18);">
          <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:3px;border-bottom:1px solid rgba(230,236,255,0.12);">
            <span style="font-size:10.5px;font-weight:700;letter-spacing:0.08em;color:#F2EC8B;">${escHtml(tr('mixer.title', 'MIXER CONSOLE'))}</span>
            <span style="font-size:9px;color:rgba(230,236,255,0.52);font-family:ui-monospace,monospace;">8 CH · AUX A/B · MASTER L/R · dBFS VU</span>
          </div>
          <div class="mixer-strips" style="display:flex;gap:5px;overflow-x:auto;overflow-y:hidden;padding-bottom:3px;align-items:stretch;">
            ${stripsHtml}
            ${this._buildAuxStripHtml()}
            ${this._buildMasterStripHtml()}
          </div>
        </section>

        <section class="panel" data-quick-bar style="padding:6px 8px;flex:0 0 auto;background:#080B32;border:1px solid rgba(230,236,255,0.22);">
          ${selectedTrack ? this._buildQuickBarHtml(selectedTrack) : ''}
        </section>
      </div>
    `;

    const newScrollEl = this.rootEl.querySelector('.mixer-strips');
    if (newScrollEl && savedScrollLeft > 0) {
      newScrollEl.scrollLeft = savedScrollLeft;
    }

    this._lastDbText.fill('');
    this._lastDbTone.fill('');
    this._cacheMeterRefs();
    this._bindStripEvents();
    this._bindQuickBarEvents();
  }

  _rerenderQuickBarOnly() {
    const bar = this.rootEl?.querySelector('[data-quick-bar]');
    if (!bar) return;
    const selId = Math.max(0, Math.min(7, Number(this.state.selectedTrackId) || 0));
    const track = this.state.tracks?.[selId];
    if (!track) return;

    this.rootEl.querySelectorAll('[data-strip-id]').forEach((el) => {
      const id = Number(el.getAttribute('data-strip-id'));
      const active = id === selId;
      const trk = this.state.tracks?.[id];
      el.classList.toggle('selected', active);
      el.style.borderColor = active ? '#F2EC8B' : 'rgba(230,236,255,0.2)';
      el.style.boxShadow = active ? 'inset 0 0 0 1px rgba(242,236,139,0.28)' : 'none';
      const topBar = el.querySelector(`[data-strip-topbar="${id}"]`);
      if (topBar) topBar.style.background = active ? '#F2EC8B' : (TRACK_COLORS[id % TRACK_COLORS.length] || '#E6ECFF');
      const btn = el.querySelector('[data-select-trk]');
      if (btn) btn.style.borderColor = active ? 'rgba(242,236,139,0.65)' : 'rgba(230,236,255,0.18)';
      const dot = btn?.querySelector('span span:first-child');
      if (dot) dot.style.background = active ? '#F2EC8B' : '#E6ECFF';
      const geneSpan = btn?.querySelector('span span:last-child');
      if (geneSpan) geneSpan.style.color = active ? '#F2EC8B' : '#E6ECFF';
      if (topBar && trk) topBar.style.opacity = trk.mute ? '0.28' : '0.95';
    });

    bar.innerHTML = this._buildQuickBarHtml(track);
    this._bindQuickBarEvents();
  }

  _cacheMeterRefs() {
    if (!this.rootEl) return;
    this._meterRefs = [];
    for (let i = 0; i < 8; i++) {
      this._meterRefs.push({
        fill: this.rootEl.querySelector(`[data-vu-trk="${i}"]`),
        peak: this.rootEl.querySelector(`[data-vu-peak-trk="${i}"]`),
        db: this.rootEl.querySelector(`[data-vu-db-trk="${i}"]`),
        box: this.rootEl.querySelector(`[data-vu-box-trk="${i}"]`),
      });
    }
    this._auxMeter = {
      fill: this.rootEl.querySelector('[data-vu-aux="1"]'),
      peak: this.rootEl.querySelector('[data-vu-peak-aux="1"]'),
      db: this.rootEl.querySelector('[data-vu-db-aux="1"]'),
      box: this.rootEl.querySelector('[data-vu-box-aux="1"]'),
    };
    this._masterMeterL = {
      fill: this.rootEl.querySelector('[data-vu-master="L"]'),
      peak: this.rootEl.querySelector('[data-vu-peak-master="L"]'),
      db: this.rootEl.querySelector('[data-vu-db-master="L"]'),
      box: this.rootEl.querySelector('[data-vu-box-master="L"]'),
    };
    this._masterMeterR = {
      fill: this.rootEl.querySelector('[data-vu-master="R"]'),
      peak: this.rootEl.querySelector('[data-vu-peak-master="R"]'),
      db: this.rootEl.querySelector('[data-vu-db-master="R"]'),
      box: this.rootEl.querySelector('[data-vu-box-master="R"]'),
    };
  }

  _syncRecorderArm(trackId, armed) {
    const rec = this.state.recorder;
    if (!rec || !Array.isArray(rec.tracks)) return;
    if (rec.tracks[trackId]) {
      rec.tracks[trackId].armed = Boolean(armed);
    }
    const armedList = [];
    for (let i = 0; i < rec.tracks.length; i++) {
      if (rec.tracks[i].armed) armedList.push(i);
    }
    rec.armedTracks = armedList;
    bus.emit('recorder:update', { reason: 'armSync', trackIndex: trackId });
  }

  _bindStripEvents() {
    this.rootEl.querySelectorAll('[data-select-trk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-select-trk'));
        this.state.selectedTrackId = id;
        this.onSelectTrack?.(id);
        this._rerenderQuickBarOnly();
      });
    });

    this.rootEl.querySelectorAll('[data-field="engine"]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = Number(sel.getAttribute('data-trk'));
        const track = this.state.tracks?.[id];
        if (!track) return;
        track.engine = sel.value;
        this.audioEngine?.updateTrackMix?.(track, this.state.tracks);
        this.onStateChange?.();
        if (Number(this.state.selectedTrackId) === id) {
          this._rerenderQuickBarOnly();
        }
      });
    });

    this.rootEl
      .querySelectorAll('input[data-field="gain"], input[data-field="pan"], input[data-field="auxA"], input[data-field="auxB"]')
      .forEach((inp) => {
        inp.addEventListener('input', () => {
          const id = Number(inp.getAttribute('data-trk'));
          const field = inp.getAttribute('data-field');
          const track = this.state.tracks?.[id];
          if (!track) return;
          const val = Number(inp.value);
          track[field] = val;
          if (field === 'gain') {
            const lbl = this.rootEl.querySelector(`[data-gain-lbl="${id}"]`);
            if (lbl) lbl.textContent = gainToDbText(val);
          } else if (field === 'pan') {
            const lbl = this.rootEl.querySelector(`[data-pan-lbl="${id}"]`);
            if (lbl) lbl.textContent = panToText(val);
          }
          this.audioEngine?.updateTrackMix?.(track, this.state.tracks);
          this.onStateChange?.();
        });
      });

    this.rootEl.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-trk'));
        const field = btn.getAttribute('data-toggle');
        const track = this.state.tracks?.[id];
        if (!track) return;
        track[field] = !track[field];
        const on = Boolean(track[field]);
        btn.classList.toggle('bp-btn-active', on);
        if (field === 'mute') {
          btn.style.background = on ? '#E6ECFF' : '';
          btn.style.color = on ? '#060824' : '';
          btn.style.borderColor = on ? '#E6ECFF' : '';
          btn.style.fontWeight = on ? '700' : '';
          const topBar = this.rootEl.querySelector(`[data-strip-topbar="${id}"]`);
          if (topBar) topBar.style.opacity = on ? '0.28' : '0.95';
          this.audioEngine?.updateAllMixes?.(this.state);
        } else if (field === 'solo') {
          btn.style.background = on ? '#F2EC8B' : '';
          btn.style.color = on ? '#060824' : '';
          btn.style.borderColor = on ? '#F2EC8B' : '';
          btn.style.fontWeight = on ? '700' : '';
          this.audioEngine?.updateAllMixes?.(this.state);
        } else if (field === 'recArm') {
          btn.classList.toggle('bp-btn-danger', on);
          btn.style.background = on ? '#E84855' : '';
          btn.style.color = on ? '#060824' : '';
          btn.style.borderColor = on ? '#E84855' : '';
          btn.style.fontWeight = on ? '700' : '';
          this._syncRecorderArm(id, track.recArm);
        }
        this.onStateChange?.();
      });
    });

    this.rootEl.querySelectorAll('[data-fx-slot]').forEach((el) => {
      const evtName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evtName, () => {
        const id = Number(el.getAttribute('data-trk'));
        const slotIdx = Number(el.getAttribute('data-fx-slot'));
        const field = el.getAttribute('data-fx-field');
        const track = this.state.tracks?.[id];
        if (!track) return;
        const slotKey = slotIdx === 0 ? 'insert1' : 'insert2';
        if (!track[slotKey]) track[slotKey] = { type: 'none', amount: 0.35, freq: 2400 };
        track[slotKey][field] = field === 'type' ? el.value : Number(el.value);
        this.audioEngine?.rebuildInsert?.(id, slotIdx, track[slotKey]);
        this.onStateChange?.();
      });
    });

    this.rootEl.querySelectorAll('[data-field="midiEnabled"]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = Number(chk.getAttribute('data-trk'));
        const track = this.state.tracks?.[id];
        if (!track) return;
        track.midiEnabled = chk.checked;
        this.onStateChange?.();
      });
    });

    this.rootEl.querySelectorAll('[data-field="midiChannel"]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = Number(sel.getAttribute('data-trk'));
        const track = this.state.tracks?.[id];
        if (!track) return;
        track.midiChannel = Number(sel.value) || (id + 1);
        this.onStateChange?.();
        if (Number(this.state.selectedTrackId) === id && track.engine === 'midi') {
          this._rerenderQuickBarOnly();
        }
      });
    });

    this.rootEl.querySelectorAll('[data-aux]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const busKey = inp.getAttribute('data-aux');
        const param = inp.getAttribute('data-param');
        const val = Number(inp.value);
        if (!this.state.mixer[busKey]) this.state.mixer[busKey] = {};
        this.state.mixer[busKey][param] = val;
        const lbl = this.rootEl.querySelector(`[data-aux-lbl="${busKey}.${param}"]`);
        if (lbl) {
          if (param === 'decay') lbl.textContent = `${val.toFixed(2)} s`;
          else if (param === 'timeBeats') lbl.textContent = `${val.toFixed(2)} b`;
          else if (param === 'tone') lbl.textContent = formatFreq(val);
          else if (param === 'returnGain') lbl.textContent = gainToDbText(val);
          else lbl.textContent = `${Math.round(val * 100)}%`;
        }
        this.audioEngine?.updateMasterMix?.(this.state.mixer, this.state.transport?.bpm || 108);
        this.onStateChange?.();
      });
    });

    this.rootEl.querySelectorAll('[data-master]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const param = inp.getAttribute('data-master');
        const val = Number(inp.value);
        this.state.mixer.master[param] = val;
        const lbl = this.rootEl.querySelector(`[data-master-lbl="${param}"]`);
        if (lbl) {
          if (param === 'gain') lbl.textContent = gainToDbText(val);
          else if (param === 'width') lbl.textContent = `${Math.round(val * 100)}%`;
          else lbl.textContent = `${val.toFixed(1)} dB`;
        }
        this.audioEngine?.updateMasterMix?.(this.state.mixer, this.state.transport?.bpm || 108);
        this.onStateChange?.();
      });
    });
  }

  _bindQuickBarEvents() {
    const bar = this.rootEl?.querySelector('[data-quick-bar]');
    if (!bar) return;
    const selId = Math.max(0, Math.min(7, Number(this.state.selectedTrackId) || 0));
    const track = this.state.tracks?.[selId];

    const openLabBtn = bar.querySelector('[data-action="open-synth-lab"]');
    if (openLabBtn) {
      openLabBtn.addEventListener('click', () => {
        this.onOpenSynthLab?.(selId);
      });
    }

    const auditionBtn = bar.querySelector('[data-action="audition-track"]');
    if (auditionBtn && track) {
      auditionBtn.addEventListener('click', async () => {
        await this.audioEngine?.ensureRunning?.();
        const root = Number(this.state.transport?.rootMidi) || 50;
        const oct = Number(track.octave) || 0;
        const midi = Math.max(24, Math.min(96, root + oct * 12));
        if (track.engine === 'midi') {
          this.midiBridge?.sendNote?.(track.midiChannel || (track.id + 1), midi, 100, 0.45, 0);
        } else {
          this.audioEngine?.auditionCodon?.(track, midiToFreq(midi), 102, 0.65);
        }
      });
    }

    const dropzone = bar.querySelector('[data-wav-drop]');
    const wavInput = bar.querySelector('[data-wav-input]');
    const clearBtn = bar.querySelector('[data-action="clear-wav"]');

    const handleFile = async (file) => {
      if (!file || !track) return;
      try {
        await this.audioEngine?.ensureRunning?.();
        const buf = await file.arrayBuffer();
        const meta = await this.audioEngine?.loadCustomSample?.(track.id, buf, file.name);
        if (meta) {
          track.customSample = meta;
          this.onStateChange?.();
          this._rerenderQuickBarOnly();
          this.onToast?.(tr('status.sampleLoaded', `Sample loaded: ${file.name}`, { name: file.name }));
        } else {
          throw new Error('Decoder returned empty metadata');
        }
      } catch (err) {
        console.error('[FaceMixer] WAV load failed:', err);
        this.onToast?.(tr('status.sampleError', `Audio decode error: ${err.message || err}`));
      }
    };

    if (dropzone && wavInput) {
      dropzone.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('input')) return;
        wavInput.click();
      });
      dropzone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          wavInput.click();
        }
      });
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.style.borderColor = '#F2EC8B';
        dropzone.style.background = 'rgba(242,236,139,0.12)';
      });
      dropzone.addEventListener('dragleave', () => {
        dropzone.style.borderColor = track?.customSample ? '#F2EC8B' : 'rgba(230,236,255,0.36)';
        dropzone.style.background = '#04061B';
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.style.borderColor = track?.customSample ? '#F2EC8B' : 'rgba(230,236,255,0.36)';
        dropzone.style.background = '#04061B';
        const file = e.dataTransfer?.files?.[0];
        if (file) handleFile(file);
      });
      wavInput.addEventListener('change', () => {
        const file = wavInput.files?.[0];
        if (file) handleFile(file);
        wavInput.value = '';
      });
    }

    if (clearBtn && track) {
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        track.customSample = null;
        this.audioEngine?.clearCustomSample?.(track.id);
        this.onStateChange?.();
        this._rerenderQuickBarOnly();
      });
    }

    const midiSel = bar.querySelector('[data-action="midi-device"]');
    if (midiSel) {
      midiSel.addEventListener('change', () => {
        this.state.mixer.midiOutputId = midiSel.value;
        this.midiBridge?.setOutput?.(midiSel.value);
        this.onStateChange?.();
      });
    }

    const refreshBtn = bar.querySelector('[data-action="refresh-midi"]');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        const cur = this.state.mixer?.midiOutputId || '';
        if (midiSel) midiSel.innerHTML = this._buildMidiOutputOptions(cur);
        const outs = this._getMidiOutputs();
        if (outs.length > 0) {
          this.onToast?.(tr('status.midiConnected', `MIDI outputs: ${outs.length}`, { count: outs.length }));
        } else {
          this.onToast?.(tr('status.midiUnavailable', 'No WebMIDI outputs detected.'));
        }
      });
    }

    const panicBtn = bar.querySelector('[data-action="midi-panic"]');
    if (panicBtn) {
      panicBtn.addEventListener('click', () => this._triggerPanic());
    }
  }

  _triggerPanic() {
    this.midiBridge?.panic?.();
    this.audioEngine?.stopAllVoices?.();
    this.onToast?.('PANIC: All Notes Off');
  }

  _applyMeter(slot, refs, normRaw, dbRaw, fall, nowMs) {
    if (!refs) return;
    const norm = clamp(normRaw, 0, 1);
    const db = typeof dbRaw === 'number' ? dbRaw : -Infinity;
    const isClip = norm >= 0.96 || (Number.isFinite(db) && db >= -2.0);
    const isHardClip = norm >= 0.992 || (Number.isFinite(db) && db >= -0.2);

    if (isHardClip) {
      this._clipUntil[slot] = nowMs + CLIP_HOLD_MS;
    }
    const latchedClip = nowMs < this._clipUntil[slot];

    this._peakHold[slot] = Math.max(norm, this._peakHold[slot] - fall);
    const hold = this._peakHold[slot];

    if (refs.fill) {
      refs.fill.style.height = `${(norm * 100).toFixed(1)}%`;
    }
    if (refs.peak) {
      if (hold > 0.01) {
        refs.peak.style.opacity = '1';
        refs.peak.style.bottom = `${(Math.min(0.985, hold) * 100).toFixed(1)}%`;
        const peakClip = hold >= 0.96;
        refs.peak.style.background = peakClip ? '#E84855' : '#F2EC8B';
        refs.peak.style.boxShadow = peakClip
          ? '0 0 5px rgba(232,72,85,0.9)'
          : '0 0 5px rgba(242,236,139,0.85)';
      } else {
        refs.peak.style.opacity = '0';
      }
    }
    if (refs.box) {
      refs.box.style.borderColor = latchedClip
        ? '#E84855'
        : isClip
          ? 'rgba(232,72,85,0.75)'
          : 'rgba(230,236,255,0.34)';
    }
    if (refs.db) {
      const txt = meterDbText(db, latchedClip || isHardClip);
      if (txt !== this._lastDbText[slot]) {
        this._lastDbText[slot] = txt;
        refs.db.textContent = txt;
      }
      const tone = latchedClip || isClip
        ? 'clip'
        : Number.isFinite(db) && db >= -12
          ? 'hot'
          : 'normal';
      if (tone !== this._lastDbTone[slot]) {
        this._lastDbTone[slot] = tone;
        if (tone === 'clip') {
          refs.db.style.color = '#E84855';
          refs.db.style.borderColor = 'rgba(232,72,85,0.7)';
        } else if (tone === 'hot') {
          refs.db.style.color = '#F2EC8B';
          refs.db.style.borderColor = 'rgba(242,236,139,0.45)';
        } else {
          refs.db.style.color = 'rgba(230,236,255,0.72)';
          refs.db.style.borderColor = 'rgba(230,236,255,0.2)';
        }
      }
    }
  }

  _startMeterLoop() {
    if (this._rafId != null || this._destroyed || !this._visible) return;
    this._lastFrameMs = performance.now();
    const tick = (now) => {
      if (this._destroyed || !this._visible) {
        this._rafId = null;
        return;
      }
      const dt = Math.min(0.1, Math.max(0.001, (now - this._lastFrameMs) / 1000));
      this._lastFrameMs = now;

      let data = null;
      if (this.audioEngine && typeof this.audioEngine.getMeterData === 'function') {
        try {
          data = this.audioEngine.getMeterData();
        } catch (_err) {
          data = null;
        }
      }

      const fall = dt * 0.42;
      const hasTrackDb = Array.isArray(data?.trackDb);
      const trkPeaks = data?.trackPeaks || null;

      for (let i = 0; i < 8; i++) {
        let db;
        let norm;
        if (hasTrackDb) {
          db = Number(data.trackDb[i]);
          if (!Number.isFinite(db)) db = -Infinity;
          norm = clamp(Number(trkPeaks?.[i]) || 0, 0, 1);
        } else {
          db = ampToDb(trkPeaks?.[i] || 0);
          norm = dbToNorm(db);
        }
        this._applyMeter(i, this._meterRefs[i], norm, db, fall, now);
      }

      let auxDb = -Infinity;
      let auxNorm = 0;
      if (data && Object.prototype.hasOwnProperty.call(data, 'auxDb')) {
        auxDb = Number(data.auxDb);
        if (!Number.isFinite(auxDb)) auxDb = -Infinity;
        auxNorm = clamp(Number(data.auxPeak) || 0, 0, 1);
      } else if (data?.auxPeak != null) {
        auxDb = ampToDb(data.auxPeak);
        auxNorm = dbToNorm(auxDb);
      }
      this._applyMeter(8, this._auxMeter, auxNorm, auxDb, fall, now);

      let masterDbL = -Infinity;
      let masterDbR = -Infinity;
      let masterNormL = 0;
      let masterNormR = 0;
      if (data && Object.prototype.hasOwnProperty.call(data, 'masterDbL')) {
        masterDbL = Number(data.masterDbL);
        if (!Number.isFinite(masterDbL)) masterDbL = -Infinity;
        masterDbR = Number(data.masterDbR);
        if (!Number.isFinite(masterDbR)) masterDbR = -Infinity;
        masterNormL = clamp(Number(data.masterPeakL) || 0, 0, 1);
        masterNormR = clamp(Number(data.masterPeakR) || 0, 0, 1);
      } else if (data) {
        const linL = Number(data.masterPeakL ?? data.masterPeak) || 0;
        const mRms = Number(data.masterRms) || 0;
        const linR = Number(data.masterPeakR ?? Math.max(mRms * 1.12, linL * 0.94)) || 0;
        masterDbL = ampToDb(linL);
        masterDbR = ampToDb(linR);
        masterNormL = dbToNorm(masterDbL);
        masterNormR = dbToNorm(masterDbR);
      }
      this._applyMeter(9, this._masterMeterL, masterNormL, masterDbL, fall, now);
      this._applyMeter(10, this._masterMeterR, masterNormR, masterDbR, fall, now);

      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _stopMeterLoop() {
    if (this._rafId != null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  updateLang() {
    this.render();
  }

  onShow() {
    this._visible = true;
    this._cacheMeterRefs();
    this._startMeterLoop();
  }

  onHide() {
    this._visible = false;
    this._stopMeterLoop();
  }

  resize() {
    this._cacheMeterRefs();
  }

  destroy() {
    this._destroyed = true;
    this._visible = false;
    this._stopMeterLoop();
  }
}
