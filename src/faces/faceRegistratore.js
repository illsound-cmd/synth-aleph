// Face 6: RECORDER — 10-Track Multitrack Audio Recorder, Waveform Editor & Multi-Bitrate Exporter
import { EXPORT_PROFILES, TRACK_COLORS, bus } from '../contracts.js';
import { t } from '../i18n.js';
import { buildMidiFile, downloadMidi } from '../midiExport.js';

const LANE_HEIGHT_PX = 64;
const WAVE_HEIGHT_PX = 52;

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

function formatTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const ms = Math.floor((rem - whole) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

const PROFILE_FALLBACKS = {
  studio24_48: 'Studio 24-bit/48kHz',
  cd16_44: 'CD 16-bit/44.1kHz',
  tracker16_22: 'Tracker 16-bit/22.05kHz',
  lofi12_16: 'Lo-Fi 12-bit/16kHz',
  retro8_22: 'Retro 8-bit/22.05kHz',
};

const BOUNCE_BAR_OPTIONS = [1, 2, 4, 8, 16, 32];

export class FaceRegistratore {
  constructor({ rootEl, state, recorder, onStateChange, onToast }) {
    this.rootEl = rootEl;
    this.state = state;
    this.recorder = recorder;
    this.onStateChange = onStateChange;
    this.onToast = onToast;

    this._visible = false;
    this._destroyed = false;
    this._bounceProgress = null;
    this._playheadEls = [];
    this._playheadReadout = null;
    this._lanesWrap = null;
    this._unsubs = [];
    this._isBouncing = false;

    this._bindBus();
  }

  _bindBus() {
    const offUpdate = bus.on('recorder:update', () => {
      if (this._destroyed || !this._visible) return;
      const active = document.activeElement;
      const insideRec = active && this.rootEl?.contains(active);
      const isInputFocused = insideRec && (active.tagName === 'INPUT' || active.tagName === 'SELECT');
      if (isInputFocused) {
        this._updateTransportUiOnly();
        return;
      }
      this.render();
    });

    const offPlayhead = bus.on('recorder:playhead', (payload) => {
      if (this._destroyed || !this._visible) return;
      const sec = typeof payload === 'number'
        ? payload
        : Number(payload?.playheadSec ?? this.state.recorder?.playheadSec ?? 0);
      this.state.recorder.playheadSec = sec;
      this._updatePlayheadOnly(sec);
    });

    this._unsubs.push(offUpdate, offPlayhead);
  }

  _getTimelineDurationSec() {
    const rec = this.state.recorder;
    let maxEnd = Math.max(16, Number(rec.loopEndSec) || 8);
    for (const trk of rec.tracks || []) {
      for (const reg of trk.regions || []) {
        const end = (Number(reg.startSec) || 0) + (Number(reg.durationSec) || 0);
        if (end + 4 > maxEnd) maxEnd = end + 4;
      }
    }
    return Math.ceil(maxEnd);
  }

  _getSelectedRegion() {
    const rec = this.state.recorder;
    const ti = Math.max(0, Math.min(9, Number(rec.selectedTrackIndex) || 0));
    const trk = rec.tracks?.[ti];
    if (!trk || !rec.selectedRegionId) return { track: trk, trackIndex: ti, region: null };
    const region = (trk.regions || []).find((r) => r.id === rec.selectedRegionId) || null;
    return { track: trk, trackIndex: ti, region };
  }

  _getTrackColor(idx) {
    if (idx < 8) return TRACK_COLORS[idx % TRACK_COLORS.length] || '#E6ECFF';
    if (idx === 8) return '#C2D1FA';
    return '#F2EC8B';
  }

  _getTrackSourceLabel(idx) {
    if (idx < 8) return this.state.tracks?.[idx]?.gene || `GENE ${idx + 1}`;
    if (idx === 8) return 'AUX A+B';
    return 'MAIN OUT';
  }

  _updateTransportUiOnly() {
    const rec = this.state.recorder;
    const recBtn = this.rootEl?.querySelector('[data-action="rec-toggle"]');
    if (recBtn) {
      recBtn.classList.toggle('bp-btn-active', Boolean(rec.isRecording));
      recBtn.classList.toggle('is-recording', Boolean(rec.isRecording));
    }
    const statusBadge = this.rootEl?.querySelector('[data-rec-status]');
    if (statusBadge) {
      if (this._isBouncing) {
        statusBadge.textContent = `BOUNCE ${Math.round((this._bounceProgress || 0) * 100)}%`;
        statusBadge.style.color = '#F2EC8B';
        statusBadge.style.borderColor = 'rgba(242,236,139,0.52)';
      } else if (rec.isRecording) {
        statusBadge.textContent = `● ${tr('rec.recording', 'RECORDING')}`;
        statusBadge.style.color = '#E84855';
        statusBadge.style.borderColor = 'rgba(232,72,85,0.65)';
      } else if (rec.isPlaying) {
        statusBadge.textContent = `▶ ${tr('transport.playing', 'PLAYING')}`;
        statusBadge.style.color = '#F2EC8B';
        statusBadge.style.borderColor = 'rgba(242,236,139,0.52)';
      } else {
        statusBadge.textContent = tr('rec.statusReady', 'READY');
        statusBadge.style.color = 'rgba(230,236,255,0.68)';
        statusBadge.style.borderColor = 'rgba(230,236,255,0.28)';
      }
    }
    this._updatePlayheadOnly(rec.playheadSec || 0);
  }

  _updatePlayheadOnly(sec) {
    const zoom = Math.max(20, Number(this.state.recorder?.zoomPxPerSec) || 80);
    const px = Math.max(0, sec * zoom);
    for (const el of this._playheadEls) {
      el.style.transform = `translateX(${px.toFixed(1)}px)`;
    }
    if (this._playheadReadout) {
      this._playheadReadout.textContent = formatTime(sec);
    }
  }

  _applyZoomInPlace() {
    const rec = this.state.recorder;
    const zoom = Math.max(20, Math.min(260, Number(rec.zoomPxPerSec) || 80));
    const totalSec = this._getTimelineDurationSec();
    const timelineWidth = Math.max(640, Math.round(totalSec * zoom));

    const zoomLbl = this.rootEl?.querySelector('[data-zoom-val]');
    if (zoomLbl) zoomLbl.textContent = `${zoom} px/s`;

    const inner = this.rootEl?.querySelector('[data-timeline-inner]');
    if (inner) inner.style.width = `${timelineWidth}px`;
    const ruler = this.rootEl?.querySelector('[data-ruler]');
    if (ruler) ruler.style.width = `${timelineWidth}px`;
    this.rootEl?.querySelectorAll('[data-lane-drop]').forEach((lane) => {
      lane.style.width = `${timelineWidth}px`;
    });

    const loopLeft = Math.max(0, (Number(rec.loopStartSec) || 0) * zoom);
    const loopWidth = Math.max(8, ((Number(rec.loopEndSec) || 8) - (Number(rec.loopStartSec) || 0)) * zoom);
    this.rootEl?.querySelectorAll('[data-loop-brace]').forEach((el) => {
      el.style.left = `${loopLeft.toFixed(1)}px`;
      el.style.width = `${loopWidth.toFixed(1)}px`;
    });

    this.rootEl?.querySelectorAll('[data-reg-id]').forEach((el) => {
      const trkIdx = Number(el.getAttribute('data-reg-trk'));
      const regId = el.getAttribute('data-reg-id');
      const reg = rec.tracks?.[trkIdx]?.regions?.find((r) => r.id === regId);
      if (!reg) return;
      el.style.left = `${Math.max(0, (Number(reg.startSec) || 0) * zoom).toFixed(1)}px`;
      el.style.width = `${Math.max(8, (Number(reg.durationSec) || 0.1) * zoom).toFixed(1)}px`;
    });

    this._updatePlayheadOnly(rec.playheadSec || 0);
    this._drawRuler(totalSec, zoom, timelineWidth);
    this._drawAllRegionWaveforms();
  }

  render() {
    if (!this.rootEl || this._destroyed) return;
    const prevScrollEl = this.rootEl.querySelector('[data-timeline-scroll]');
    const savedScrollLeft = prevScrollEl ? prevScrollEl.scrollLeft : 0;
    const prevWrap = this.rootEl.querySelector('.rec-layout');
    const savedScrollTop = prevWrap ? prevWrap.scrollTop : 0;

    const rec = this.state.recorder;
    const zoom = Math.max(20, Math.min(260, Number(rec.zoomPxPerSec) || 80));
    rec.zoomPxPerSec = zoom;
    const totalSec = this._getTimelineDurationSec();
    const timelineWidth = Math.max(640, Math.round(totalSec * zoom));
    const { trackIndex: selTrackIdx, region: selRegion } = this._getSelectedRegion();

    const bounceOpts = BOUNCE_BAR_OPTIONS.map((b) => {
      return `<option value="${b}" ${Number(rec.bounceBars) === b ? 'selected' : ''}>${b}</option>`;
    }).join('');

    const profileOpts = Object.values(EXPORT_PROFILES).map((prof) => {
      const sel = rec.exportProfile === prof.id ? 'selected' : '';
      const rawLabel = tr(prof.labelKey, PROFILE_FALLBACKS[prof.id] || prof.id);
      const srK = (prof.sampleRate / 1000).toFixed(prof.sampleRate % 1000 === 0 ? 0 : prof.sampleRate === 22050 ? 2 : 1);
      const displayLabel = /bit/i.test(rawLabel) ? rawLabel : `${rawLabel} (${prof.quantBits}-bit/${srK}kHz)`;
      return `<option value="${escHtml(prof.id)}" ${sel}>${escHtml(displayLabel)}</option>`;
    }).join('');

    const statusText = this._isBouncing
      ? `BOUNCE ${Math.round((this._bounceProgress || 0) * 100)}%`
      : rec.isRecording
        ? `● ${tr('rec.recording', 'RECORDING')}`
        : rec.isPlaying
          ? `▶ ${tr('transport.playing', 'PLAYING')}`
          : tr('rec.statusReady', 'READY');
    const statusColor = this._isBouncing
      ? '#F2EC8B'
      : rec.isRecording
        ? '#E84855'
        : rec.isPlaying
          ? '#F2EC8B'
          : 'rgba(230,236,255,0.68)';
    const statusBorder = this._isBouncing
      ? 'rgba(242,236,139,0.52)'
      : rec.isRecording
        ? 'rgba(232,72,85,0.65)'
        : rec.isPlaying
          ? 'rgba(242,236,139,0.52)'
          : 'rgba(230,236,255,0.28)';

    const playheadPx = Math.max(0, (Number(rec.playheadSec) || 0) * zoom);
    const loopLeft = Math.max(0, (Number(rec.loopStartSec) || 0) * zoom);
    const loopWidth = Math.max(8, ((Number(rec.loopEndSec) || 8) - (Number(rec.loopStartSec) || 0)) * zoom);

    const headersHtml = (rec.tracks || []).map((trk, idx) => {
      const color = this._getTrackColor(idx);
      const isSel = idx === selTrackIdx;
      const srcTag = this._getTrackSourceLabel(idx);
      const armStyle = trk.armed
        ? 'background:#E84855;color:#060824;border-color:#E84855;font-weight:700;'
        : '';
      const muteStyle = trk.mute
        ? 'background:#E6ECFF;color:#060824;border-color:#E6ECFF;font-weight:700;'
        : '';
      const soloStyle = trk.solo
        ? 'background:#F2EC8B;color:#060824;border-color:#F2EC8B;font-weight:700;'
        : '';

      return `
        <div class="rec-header ${isSel ? 'selected' : ''}" data-rec-header="${idx}" style="height:${LANE_HEIGHT_PX}px;display:flex;flex-direction:column;justify-content:space-between;padding:4px 6px;background:${isSel ? 'rgba(242,236,139,0.08)' : '#080B32'};border-bottom:1px solid rgba(230,236,255,0.14);border-right:1px solid ${isSel ? '#F2EC8B' : 'rgba(230,236,255,0.2)'};border-left:3px solid ${escHtml(isSel ? '#F2EC8B' : color)};box-sizing:border-box;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:3px;">
            <button type="button" data-select-rec-trk="${idx}" style="background:none;border:none;color:#E6ECFF;font-size:10px;font-weight:700;cursor:pointer;padding:0;display:flex;align-items:center;gap:4px;min-width:0;">
              <span style="color:${escHtml(isSel ? '#F2EC8B' : color)};white-space:nowrap;">${escHtml(trk.label)}</span>
              <span style="font-size:8.5px;color:rgba(230,236,255,0.45);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:64px;">${escHtml(srcTag)}</span>
            </button>
            <div style="display:flex;gap:2px;flex:0 0 auto;">
              <button type="button" class="bp-btn bp-btn-sm ${trk.armed ? 'bp-btn-danger bp-btn-active' : ''}" data-rec-trk="${idx}" data-rec-toggle="armed" style="padding:1px 4px;font-size:9px;${armStyle}" title="Arm track for recording">●</button>
              <button type="button" class="bp-btn bp-btn-sm ${trk.mute ? 'bp-btn-active' : ''}" data-rec-trk="${idx}" data-rec-toggle="mute" style="padding:1px 4px;font-size:9px;${muteStyle}" title="Mute">M</button>
              <button type="button" class="bp-btn bp-btn-sm ${trk.solo ? 'bp-btn-active' : ''}" data-rec-trk="${idx}" data-rec-toggle="solo" style="padding:1px 4px;font-size:9px;${soloStyle}" title="Solo">S</button>
              <button type="button" class="bp-btn bp-btn-sm" data-rec-upload="${idx}" style="padding:1px 4px;font-size:9px;" title="Import .WAV">↑</button>
              <input type="file" data-rec-file="${idx}" accept="audio/*,.wav,.mp3,.ogg,.flac,.aiff,.m4a" style="display:none;" />
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;align-items:center;font-size:8.5px;color:rgba(230,236,255,0.58);font-family:ui-monospace,monospace;">
            <label style="display:flex;align-items:center;gap:3px;">
              <span>G</span>
              <input type="range" class="bp-slider" data-rec-trk="${idx}" data-rec-param="gain" min="0" max="1.25" step="0.01" value="${Number(trk.gain ?? 0.8).toFixed(2)}" style="width:100%;" />
            </label>
            <label style="display:flex;align-items:center;gap:3px;">
              <span>P</span>
              <input type="range" class="bp-slider" data-rec-trk="${idx}" data-rec-param="pan" min="-1" max="1" step="0.01" value="${Number(trk.pan ?? 0).toFixed(2)}" style="width:100%;" />
            </label>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:3px;font-size:8px;color:rgba(230,236,255,0.44);font-family:ui-monospace,monospace;">
            <label style="display:flex;align-items:center;gap:2px;">
              <span>L</span>
              <input type="range" class="bp-slider" data-rec-trk="${idx}" data-rec-param="eqLow" min="-12" max="12" step="0.5" value="${Number(trk.eqLow ?? 0).toFixed(1)}" style="width:100%;" />
            </label>
            <label style="display:flex;align-items:center;gap:2px;">
              <span>M</span>
              <input type="range" class="bp-slider" data-rec-trk="${idx}" data-rec-param="eqMid" min="-12" max="12" step="0.5" value="${Number(trk.eqMid ?? 0).toFixed(1)}" style="width:100%;" />
            </label>
            <label style="display:flex;align-items:center;gap:2px;">
              <span>H</span>
              <input type="range" class="bp-slider" data-rec-trk="${idx}" data-rec-param="eqHigh" min="-12" max="12" step="0.5" value="${Number(trk.eqHigh ?? 0).toFixed(1)}" style="width:100%;" />
            </label>
          </div>
        </div>
      `;
    }).join('');

    const lanesHtml = (rec.tracks || []).map((trk, idx) => {
      const isSelTrk = idx === selTrackIdx;
      const regionsHtml = (trk.regions || []).map((reg) => {
        const rx = Math.max(0, (Number(reg.startSec) || 0) * zoom);
        const rw = Math.max(8, (Number(reg.durationSec) || 0.1) * zoom);
        const isRegSel = isSelTrk && rec.selectedRegionId === reg.id;
        return `
          <div class="rec-region ${isRegSel ? 'selected' : ''}" data-reg-id="${escHtml(reg.id)}" data-reg-trk="${idx}" style="position:absolute;top:4px;bottom:4px;left:${rx.toFixed(1)}px;width:${rw.toFixed(1)}px;background:${isRegSel ? 'rgba(242,236,139,0.16)' : 'rgba(10,14,61,0.9)'};border:1.5px solid ${isRegSel ? '#F2EC8B' : '#E6ECFF'};box-sizing:border-box;overflow:hidden;cursor:pointer;">
            <canvas class="rec-region-canvas" data-canvas-reg="${escHtml(reg.id)}" data-canvas-trk="${idx}" style="display:block;width:100%;height:100%;"></canvas>
            <div style="position:absolute;top:2px;left:4px;right:4px;display:flex;justify-content:space-between;gap:4px;pointer-events:none;font-size:8.5px;font-family:ui-monospace,monospace;text-shadow:0 1px 2px #04061B;">
              <span style="color:${isRegSel ? '#F2EC8B' : '#E6ECFF'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(reg.name || 'CLIP')}</span>
              <span style="color:rgba(230,236,255,0.72);flex:0 0 auto;">${Number(reg.durationSec || 0).toFixed(2)}s</span>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="rec-timeline" data-lane-drop="${idx}" style="position:relative;height:${LANE_HEIGHT_PX}px;width:${timelineWidth}px;background:${isSelTrk ? 'rgba(242,236,139,0.035)' : '#04061B'};border-bottom:1px solid rgba(230,236,255,0.12);box-sizing:border-box;cursor:crosshair;">
          ${rec.loopEnabled ? `<div class="rec-loop-brace" data-loop-brace style="position:absolute;top:0;bottom:0;left:${loopLeft.toFixed(1)}px;width:${loopWidth.toFixed(1)}px;background:rgba(242,236,139,0.06);border-left:1px dashed rgba(242,236,139,0.45);border-right:1px dashed rgba(242,236,139,0.45);pointer-events:none;"></div>` : ''}
          ${regionsHtml}
          <div class="rec-playhead" data-playhead style="position:absolute;top:0;bottom:0;left:0;width:1.5px;background:#F2EC8B;box-shadow:0 0 6px rgba(242,236,139,0.75);transform:translateX(${playheadPx.toFixed(1)}px);pointer-events:none;z-index:3;"></div>
        </div>
      `;
    }).join('');

    const hasSelRegion = Boolean(selRegion);
    const hasClip = Boolean(rec.clipboard);

    this.rootEl.innerHTML = `
      <div class="rec-layout" style="display:flex;flex-direction:column;gap:6px;width:100%;height:100%;min-height:0;overflow-y:auto;overflow-x:hidden;padding:8px;box-sizing:border-box;">
        <!-- Transport & Bounce Bar -->
        <div class="panel rec-toolbar" style="flex:0 0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;background:#080B32;border:1px solid rgba(230,236,255,0.18);">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;">
            <span class="bp-badge" style="color:#F2EC8B;border-color:rgba(242,236,139,0.52);font-weight:700;">${escHtml(tr('rec.title', 'RECORDER'))}</span>
            <button type="button" class="bp-btn bp-btn-sm bp-btn-danger ${rec.isRecording ? 'bp-btn-active is-recording' : ''}" data-action="rec-toggle" style="${rec.isRecording ? 'background:#E84855;color:#060824;border-color:#E84855;' : 'border-color:rgba(232,72,85,0.65);color:#E84855;'}">● ${escHtml(tr('rec.rec', 'REC'))}</button>
            <button type="button" class="bp-btn bp-btn-sm ${rec.isPlaying ? 'bp-btn-accent bp-btn-active' : ''}" data-action="rec-play">▶ ${escHtml(tr('rec.play', 'PLAY'))}</button>
            <button type="button" class="bp-btn bp-btn-sm" data-action="rec-stop">■ ${escHtml(tr('rec.stop', 'STOP'))}</button>
            <button type="button" class="bp-btn bp-btn-sm ${rec.loopEnabled ? 'bp-btn-accent bp-btn-active' : ''}" data-action="rec-loop">↻ ${escHtml(tr('rec.loop', 'LOOP'))}</button>

            <span style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;background:#04061B;border:1px solid rgba(230,236,255,0.22);font-size:12px;font-weight:700;font-family:ui-monospace,monospace;color:#F2EC8B;min-width:90px;justify-content:center;" data-playhead-readout>${formatTime(rec.playheadSec)}</span>
            <span class="bp-badge" data-rec-status style="color:${statusColor};border-color:${statusBorder};">${escHtml(statusText)}</span>
          </div>

          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
            <div style="display:flex;align-items:center;gap:4px;">
              <span style="font-size:9px;color:rgba(230,236,255,0.58);">BARS</span>
              <select class="bp-select" data-action="bounce-bars" style="width:48px;font-size:10px;padding:2px 3px;">
                ${bounceOpts}
              </select>
              <button type="button" class="bp-btn bp-btn-accent bp-btn-sm" data-action="rec-bounce" ${this._isBouncing ? 'disabled' : ''}>
                ${escHtml(tr('rec.bounce', 'BOUNCE'))}
              </button>
            </div>
            <label style="display:flex;align-items:center;gap:5px;font-size:9px;color:rgba(230,236,255,0.58);">
              <span>ZOOM</span>
              <input type="range" class="bp-slider" data-action="rec-zoom" min="20" max="260" step="5" value="${zoom}" style="width:76px;" />
              <span data-zoom-val style="min-width:42px;text-align:right;color:#E6ECFF;font-family:ui-monospace,monospace;">${zoom} px/s</span>
            </label>
          </div>
        </div>

        <!-- Region Edit Toolbar -->
        <div class="panel" style="flex:0 0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:5px;padding:5px 8px;background:#080B32;border:1px solid rgba(230,236,255,0.18);">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:3px;">
            <button type="button" class="bp-btn bp-btn-sm" data-edit="trimInMinus" ${!hasSelRegion ? 'disabled' : ''}>TRIM IN −</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="trimInPlus" ${!hasSelRegion ? 'disabled' : ''}>TRIM IN +</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="trimOutMinus" ${!hasSelRegion ? 'disabled' : ''}>TRIM OUT −</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="trimOutPlus" ${!hasSelRegion ? 'disabled' : ''}>TRIM OUT +</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="split" ${!hasSelRegion ? 'disabled' : ''}>✂ SPLIT</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="copy" ${!hasSelRegion ? 'disabled' : ''}>COPY</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="paste" ${!hasClip ? 'disabled' : ''}>PASTE</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="duplicate" ${!hasSelRegion ? 'disabled' : ''}>DUP</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="delete" ${!hasSelRegion ? 'disabled' : ''} style="border-color:rgba(230,236,255,0.42);">DEL</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="normalize" ${!hasSelRegion ? 'disabled' : ''}>NORM</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="fadeIn" ${!hasSelRegion ? 'disabled' : ''}>FADE IN${selRegion ? ` <span>${Number(selRegion.fadeInSec || 0).toFixed(2)}s</span>` : ''}</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="fadeOut" ${!hasSelRegion ? 'disabled' : ''}>FADE OUT${selRegion ? ` <span>${Number(selRegion.fadeOutSec || 0).toFixed(2)}s</span>` : ''}</button>
            <button type="button" class="bp-btn bp-btn-sm" data-edit="clearTrack" style="border-color:rgba(230,236,255,0.42);">CLEAR TRK</button>
          </div>
          <div style="font-size:9.5px;font-family:ui-monospace,monospace;color:${hasSelRegion ? '#F2EC8B' : 'rgba(230,236,255,0.45)'};">
            ${hasSelRegion
              ? `TRK ${selTrackIdx + 1} · ${escHtml(selRegion.name)} (${Number(selRegion.durationSec || 0).toFixed(2)}s)`
              : 'No clip selected'}
          </div>
        </div>

        <!-- Export Deck -->
        <div class="panel rec-export-bar" style="flex:0 0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;background:#080B32;border:1px solid rgba(230,236,255,0.18);">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
            <span style="font-size:9px;color:rgba(230,236,255,0.58);letter-spacing:0.06em;">FORMAT</span>
            <select class="bp-select" data-action="export-profile" style="min-width:210px;font-size:10px;">
              ${profileOpts}
            </select>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px;">
            <button type="button" class="bp-btn bp-btn-accent bp-btn-sm" data-export="master">↓ Export Master WAV</button>
            <button type="button" class="bp-btn bp-btn-sm" data-export="stem">↓ Export Stem WAV</button>
            <button type="button" class="bp-btn bp-btn-sm" data-export="allStems">↓ Export All Stems</button>
            <button type="button" class="bp-btn bp-btn-sm" data-export="midi">↓ Export MIDI</button>
          </div>
        </div>

        <!-- 10 Horizontal Track Lanes -->
        <div class="panel rec-lanes" style="padding:0;flex:1 0 auto;min-height:0;overflow:hidden;display:grid;grid-template-columns:224px minmax(0, 1fr);background:#080B32;border:1px solid rgba(230,236,255,0.22);">
          <div style="display:flex;flex-direction:column;border-right:1px solid rgba(230,236,255,0.3);">
            <div style="height:24px;display:flex;align-items:center;justify-content:space-between;padding:0 7px;background:#04061B;border-bottom:1px solid rgba(230,236,255,0.28);font-size:9.5px;font-weight:700;color:rgba(230,236,255,0.72);letter-spacing:0.08em;box-sizing:border-box;">
              <span>10-TRACK AUDIO</span>
              <span style="color:rgba(230,236,255,0.45);font-family:ui-monospace,monospace;">1–10</span>
            </div>
            ${headersHtml}
          </div>

          <div data-timeline-scroll style="overflow-x:auto;overflow-y:hidden;position:relative;background:#04061B;">
            <div data-timeline-inner style="width:${timelineWidth}px;position:relative;">
              <div class="rec-ruler" data-ruler style="position:relative;height:24px;width:${timelineWidth}px;background:#04061B;border-bottom:1px solid rgba(230,236,255,0.28);cursor:pointer;box-sizing:border-box;">
                <canvas class="rec-ruler-canvas" style="display:block;width:100%;height:100%;"></canvas>
                ${rec.loopEnabled ? `<div data-loop-brace style="position:absolute;top:0;height:3px;left:${loopLeft.toFixed(1)}px;width:${loopWidth.toFixed(1)}px;background:#F2EC8B;pointer-events:none;"></div>` : ''}
                <div class="rec-playhead" data-playhead style="position:absolute;top:0;bottom:0;left:0;width:1.5px;background:#F2EC8B;transform:translateX(${playheadPx.toFixed(1)}px);pointer-events:none;z-index:3;"></div>
              </div>
              ${lanesHtml}
            </div>
          </div>
        </div>
      </div>
    `;

    this._playheadEls = Array.from(this.rootEl.querySelectorAll('[data-playhead]'));
    this._playheadReadout = this.rootEl.querySelector('[data-playhead-readout]');
    this._lanesWrap = this.rootEl.querySelector('[data-timeline-scroll]');

    if (this._lanesWrap && savedScrollLeft > 0) {
      this._lanesWrap.scrollLeft = savedScrollLeft;
    }
    const newWrap = this.rootEl.querySelector('.rec-layout');
    if (newWrap && savedScrollTop > 0) {
      newWrap.scrollTop = savedScrollTop;
    }

    this._drawRuler(totalSec, zoom, timelineWidth);
    this._drawAllRegionWaveforms();
    this._bindEvents();
  }

  _drawRuler(totalSec, zoom, widthPx) {
    const canvas = this.rootEl?.querySelector('.rec-ruler-canvas');
    if (!canvas) return;
    const h = 23;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(widthPx * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${widthPx}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, widthPx, h);

    const bpm = Math.max(40, Math.min(240, Number(this.state.transport?.bpm) || 108));
    const beatSec = 60 / bpm;
    ctx.strokeStyle = 'rgba(230,236,255,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let tSec = 0; tSec <= totalSec; tSec += beatSec) {
      const x = Math.floor(tSec * zoom) + 0.5;
      ctx.moveTo(x, h - 5);
      ctx.lineTo(x, h);
    }
    ctx.stroke();

    const stepSec = zoom < 40 ? 2 : 1;
    ctx.strokeStyle = 'rgba(230,236,255,0.45)';
    ctx.fillStyle = 'rgba(230,236,255,0.82)';
    ctx.font = '10px ui-monospace, monospace';
    ctx.beginPath();
    for (let s = 0; s <= totalSec; s += stepSec) {
      const x = Math.floor(s * zoom) + 0.5;
      ctx.moveTo(x, h - 11);
      ctx.lineTo(x, h);
      const mm = Math.floor(s / 60);
      const ss = String(s % 60).padStart(2, '0');
      ctx.fillText(`${mm}:${ss}`, x + 3, 10);
    }
    ctx.stroke();
  }

  _drawAllRegionWaveforms() {
    const rec = this.state.recorder;
    const zoom = Math.max(20, Number(rec.zoomPxPerSec) || 80);
    const canvases = this.rootEl?.querySelectorAll('.rec-region-canvas');
    if (!canvases) return;

    canvases.forEach((canvas) => {
      const trkIdx = Number(canvas.getAttribute('data-canvas-trk'));
      const regId = canvas.getAttribute('data-canvas-reg');
      const trk = rec.tracks?.[trkIdx];
      const reg = trk?.regions?.find((r) => r.id === regId);
      if (!reg) return;

      const w = Math.max(6, Math.round((Number(reg.durationSec) || 0.1) * zoom) - 3);
      const h = WAVE_HEIGHT_PX;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const isSel = trkIdx === Number(rec.selectedTrackIndex) && reg.id === rec.selectedRegionId;
      const color = isSel ? '#F2EC8B' : '#E6ECFF';

      ctx.strokeStyle = 'rgba(230,236,255,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.floor(h / 2) + 0.5);
      ctx.lineTo(w, Math.floor(h / 2) + 0.5);
      ctx.stroke();

      const peaks = reg.peaks;
      const midY = h * 0.54;
      if (peaks && peaks.length > 0) {
        const len = peaks.length;
        ctx.fillStyle = color;
        ctx.globalAlpha = isSel ? 0.9 : 0.78;
        const step = Math.max(1, w / len);
        for (let i = 0; i < len; i++) {
          const amp = Math.max(0.02, Math.min(1, Number(peaks[i]) || 0));
          const x = (i / len) * w;
          const bh = amp * (h * 0.74);
          ctx.fillRect(x, midY - bh * 0.5, Math.max(1, step - 0.5), bh);
        }
        ctx.globalAlpha = 1;
      }

      const dur = Math.max(0.01, Number(reg.durationSec) || 0.01);
      const fiFrac = Math.max(0, Math.min(0.5, (Number(reg.fadeInSec) || 0) / dur));
      const foFrac = Math.max(0, Math.min(0.5, (Number(reg.fadeOutSec) || 0) / dur));
      if (fiFrac > 0.005) {
        const fx = fiFrac * w;
        ctx.strokeStyle = '#E6ECFF';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(fx, 4);
        ctx.stroke();
        ctx.fillStyle = 'rgba(4,6,27,0.55)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(fx, 0);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();
      }
      if (foFrac > 0.005) {
        const fx = w - foFrac * w;
        ctx.strokeStyle = '#E6ECFF';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(fx, 4);
        ctx.lineTo(w, h);
        ctx.stroke();
        ctx.fillStyle = 'rgba(4,6,27,0.55)';
        ctx.beginPath();
        ctx.moveTo(fx, 0);
        ctx.lineTo(w, 0);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
    });
  }

  _bindEvents() {
    const rec = this.state.recorder;

    const recBtn = this.rootEl.querySelector('[data-action="rec-toggle"]');
    if (recBtn) {
      recBtn.addEventListener('click', async () => {
        try {
          if (rec.isRecording) {
            this.recorder?.stopRecording?.();
          } else {
            await this.recorder?.startRecording?.();
          }
        } catch (err) {
          console.error('[FaceRegistratore] Recording toggle error:', err);
          this.onToast?.(`REC error: ${err.message || err}`);
        }
        this._updateTransportUiOnly();
      });
    }

    const playBtn = this.rootEl.querySelector('[data-action="rec-play"]');
    if (playBtn) {
      playBtn.addEventListener('click', async () => {
        try {
          if (rec.isPlaying) {
            this.recorder?.stopPlayback?.();
          } else {
            await this.recorder?.startPlayback?.();
          }
        } catch (err) {
          console.error('[FaceRegistratore] Playback toggle error:', err);
          this.onToast?.(`Play error: ${err.message || err}`);
        }
        this._updateTransportUiOnly();
      });
    }

    const stopBtn = this.rootEl.querySelector('[data-action="rec-stop"]');
    if (stopBtn) {
      stopBtn.addEventListener('click', () => {
        if (rec.isRecording) this.recorder?.stopRecording?.();
        if (rec.isPlaying) this.recorder?.stopPlayback?.();
        rec.playheadSec = 0;
        this._updateTransportUiOnly();
      });
    }

    const loopBtn = this.rootEl.querySelector('[data-action="rec-loop"]');
    if (loopBtn) {
      loopBtn.addEventListener('click', () => {
        rec.loopEnabled = !rec.loopEnabled;
        this.onStateChange?.();
        this.render();
      });
    }

    const bounceSel = this.rootEl.querySelector('[data-action="bounce-bars"]');
    if (bounceSel) {
      bounceSel.addEventListener('change', () => {
        rec.bounceBars = Number(bounceSel.value) || 4;
        this.onStateChange?.();
      });
    }

    const bounceBtn = this.rootEl.querySelector('[data-action="rec-bounce"]');
    if (bounceBtn) {
      bounceBtn.addEventListener('click', async () => {
        if (this._isBouncing) return;
        const bars = Number(rec.bounceBars) || 4;
        this._isBouncing = true;
        this._bounceProgress = 0;
        bounceBtn.disabled = true;
        this._updateTransportUiOnly();
        try {
          await this.recorder?.quickBounce?.(bars, (pct) => {
            this._bounceProgress = Number(pct) || 0;
            this._updateTransportUiOnly();
          });
          this.onToast?.(`Bounce complete (${bars} bars)`);
        } catch (err) {
          console.error('[FaceRegistratore] Bounce failed:', err);
          this.onToast?.(`Bounce error: ${err.message || err}`);
        } finally {
          this._isBouncing = false;
          this._bounceProgress = null;
          this.render();
        }
      });
    }

    const zoomSlider = this.rootEl.querySelector('[data-action="rec-zoom"]');
    if (zoomSlider) {
      zoomSlider.addEventListener('input', () => {
        rec.zoomPxPerSec = Math.max(20, Math.min(260, Number(zoomSlider.value) || 80));
        this._applyZoomInPlace();
        this.onStateChange?.();
      });
    }

    const profileSel = this.rootEl.querySelector('[data-action="export-profile"]');
    if (profileSel) {
      profileSel.addEventListener('change', () => {
        rec.exportProfile = profileSel.value;
        this.onStateChange?.();
      });
    }

    this.rootEl.querySelectorAll('[data-export]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const kind = btn.getAttribute('data-export');
        const profileId = rec.exportProfile || 'studio24_48';
        const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
        try {
          if (kind === 'master') {
            await this.recorder?.exportMasterWav?.(profileId, `synth-aleph-master-${profileId}-${stamp}.wav`);
            this.onToast?.(`Exported Master WAV (${profileId})`);
          } else if (kind === 'stem') {
            const idx = Math.max(0, Math.min(9, Number(rec.selectedTrackIndex) || 0));
            await this.recorder?.exportTrackStemWav?.(idx, profileId, `synth-aleph-trk${idx + 1}-${profileId}-${stamp}.wav`);
            this.onToast?.(`Exported Track ${idx + 1} Stem WAV`);
          } else if (kind === 'allStems') {
            await this.recorder?.exportAllActiveStems?.(profileId);
            this.onToast?.(`Exported all active stems (${profileId})`);
          } else if (kind === 'midi') {
            const bars = Number(rec.bounceBars) || 4;
            const bytes = buildMidiFile({
              state: this.state,
              bars,
              bpm: Number(this.state.transport?.bpm) || 108,
            });
            downloadMidi(bytes, `synth-aleph-${bars}bars-${stamp}.mid`);
            this.onToast?.(`Exported MIDI (${bars} bars)`);
          }
        } catch (err) {
          console.error('[FaceRegistratore] Export error:', err);
          this.onToast?.(`Export error: ${err.message || err}`);
        }
      });
    });

    this.rootEl.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-edit');
        const { trackIndex, region } = this._getSelectedRegion();
        if (action === 'clearTrack') {
          this.recorder?.clearTrack?.(trackIndex);
          rec.selectedRegionId = null;
          this.render();
          return;
        }
        if (action === 'paste') {
          this.recorder?.pasteRegion?.(trackIndex, Number(rec.playheadSec) || 0);
          this.render();
          return;
        }
        if (!region) return;
        const step = 0.1;
        const curOff = Number(region.offsetSec) || 0;
        const curDur = Number(region.durationSec) || 0.2;
        if (action === 'trimInMinus') {
          const nextOff = Math.max(0, curOff - step);
          const delta = curOff - nextOff;
          this.recorder?.trimRegion?.(trackIndex, region.id, nextOff, curDur + delta);
        } else if (action === 'trimInPlus') {
          if (curDur > 0.15) {
            this.recorder?.trimRegion?.(trackIndex, region.id, curOff + step, Math.max(0.05, curDur - step));
          }
        } else if (action === 'trimOutMinus') {
          this.recorder?.trimRegion?.(trackIndex, region.id, curOff, Math.max(0.05, curDur - step));
        } else if (action === 'trimOutPlus') {
          this.recorder?.trimRegion?.(trackIndex, region.id, curOff, curDur + step);
        } else if (action === 'split') {
          const res = this.recorder?.splitRegion?.(trackIndex, region.id, Number(rec.playheadSec) || 0);
          if (!res) {
            this.onToast?.('Place playhead inside the selected clip to split.');
          }
        } else if (action === 'copy') {
          this.recorder?.copyRegion?.(trackIndex, region.id);
          this.onToast?.(`Copied: ${region.name}`);
        } else if (action === 'duplicate') {
          this.recorder?.duplicateRegion?.(trackIndex, region.id);
        } else if (action === 'delete') {
          this.recorder?.deleteRegion?.(trackIndex, region.id);
          rec.selectedRegionId = null;
        } else if (action === 'normalize') {
          this.recorder?.normalizeRegion?.(trackIndex, region.id, 0.95);
        } else if (action === 'fadeIn') {
          const cur = Number(region.fadeInSec) || 0;
          const next = cur < 0.01 ? 0.1 : cur < 0.2 ? 0.25 : cur < 0.45 ? 0.5 : 0;
          this.recorder?.setRegionFades?.(trackIndex, region.id, next, Number(region.fadeOutSec) || 0);
        } else if (action === 'fadeOut') {
          const cur = Number(region.fadeOutSec) || 0;
          const next = cur < 0.01 ? 0.1 : cur < 0.2 ? 0.25 : cur < 0.45 ? 0.5 : 0;
          this.recorder?.setRegionFades?.(trackIndex, region.id, Number(region.fadeInSec) || 0, next);
        }
        this.onStateChange?.();
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-select-rec-trk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        rec.selectedTrackIndex = Number(btn.getAttribute('data-select-rec-trk'));
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-rec-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-rec-trk'));
        const field = btn.getAttribute('data-rec-toggle');
        const trk = rec.tracks?.[idx];
        if (!trk) return;
        const nextVal = !trk[field];
        if (field === 'armed') {
          if (typeof this.recorder?.setTrackArmed === 'function') {
            this.recorder.setTrackArmed(idx, nextVal);
          } else {
            trk.armed = nextVal;
            rec.armedTracks = rec.tracks.filter((t2) => t2.armed).map((t2) => t2.index);
          }
          if (idx < 8 && this.state.tracks?.[idx]) {
            this.state.tracks[idx].recArm = Boolean(nextVal);
          }
        } else {
          trk[field] = nextVal;
          this.recorder?.syncPlaybackMix?.();
        }
        this.onStateChange?.();
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-rec-param]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.getAttribute('data-rec-trk'));
        const param = inp.getAttribute('data-rec-param');
        const trk = rec.tracks?.[idx];
        if (!trk) return;
        trk[param] = Number(inp.value);
        this.recorder?.syncPlaybackMix?.();
        this.onStateChange?.();
      });
    });

    const handleImport = async (idx, file) => {
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        await this.recorder?.importAudioToTrack?.(idx, buf, file.name);
        rec.selectedTrackIndex = idx;
        this.onToast?.(`Imported ${file.name} → TRK ${idx + 1}`);
        this.render();
      } catch (err) {
        console.error('[FaceRegistratore] Import failed:', err);
        this.onToast?.(`Import failed: ${err.message || err}`);
      }
    };

    this.rootEl.querySelectorAll('[data-rec-upload]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-rec-upload'));
        const fileInp = this.rootEl.querySelector(`[data-rec-file="${idx}"]`);
        fileInp?.click();
      });
    });
    this.rootEl.querySelectorAll('[data-rec-file]').forEach((fileInp) => {
      fileInp.addEventListener('change', () => {
        const idx = Number(fileInp.getAttribute('data-rec-file'));
        const file = fileInp.files?.[0];
        if (file) handleImport(idx, file);
        fileInp.value = '';
      });
    });

    const ruler = this.rootEl.querySelector('[data-ruler]');
    if (ruler) {
      ruler.addEventListener('click', (e) => {
        const rect = ruler.getBoundingClientRect();
        const x = Math.max(0, e.clientX - rect.left);
        const zoom = Math.max(20, Number(rec.zoomPxPerSec) || 80);
        const sec = x / zoom;
        rec.playheadSec = sec;
        this._updatePlayheadOnly(sec);
      });
    }

    this.rootEl.querySelectorAll('[data-lane-drop]').forEach((lane) => {
      const idx = Number(lane.getAttribute('data-lane-drop'));
      lane.addEventListener('click', (e) => {
        const rect = lane.getBoundingClientRect();
        const x = Math.max(0, e.clientX - rect.left);
        const zoom = Math.max(20, Number(rec.zoomPxPerSec) || 80);
        const sec = x / zoom;
        rec.playheadSec = sec;

        const regEl = e.target.closest('[data-reg-id]');
        if (regEl) {
          rec.selectedTrackIndex = Number(regEl.getAttribute('data-reg-trk'));
          rec.selectedRegionId = regEl.getAttribute('data-reg-id');
          this.render();
        } else {
          rec.selectedTrackIndex = idx;
          rec.selectedRegionId = null;
          this._updatePlayheadOnly(sec);
          this.render();
        }
      });

      lane.addEventListener('dragover', (e) => {
        e.preventDefault();
        lane.style.outline = '1.5px dashed #F2EC8B';
        lane.style.background = 'rgba(242,236,139,0.1)';
      });
      lane.addEventListener('dragleave', () => {
        lane.style.outline = 'none';
        lane.style.background = idx === Number(rec.selectedTrackIndex) ? 'rgba(242,236,139,0.035)' : '#04061B';
      });
      lane.addEventListener('drop', (e) => {
        e.preventDefault();
        lane.style.outline = 'none';
        lane.style.background = idx === Number(rec.selectedTrackIndex) ? 'rgba(242,236,139,0.035)' : '#04061B';
        const file = e.dataTransfer?.files?.[0];
        if (file) handleImport(idx, file);
      });
    });
  }

  updateLang() {
    this.render();
  }

  onShow() {
    this._visible = true;
    this.render();
  }

  onHide() {
    this._visible = false;
  }

  resize() {
    if (!this._visible || this._destroyed || !this.rootEl) return;
    const rec = this.state.recorder;
    const zoom = Math.max(20, Math.min(260, Number(rec.zoomPxPerSec) || 80));
    const totalSec = this._getTimelineDurationSec();
    this._drawRuler(totalSec, zoom, Math.max(640, Math.round(totalSec * zoom)));
    this._drawAllRegionWaveforms();
  }

  destroy() {
    this._destroyed = true;
    this._visible = false;
    for (const off of this._unsubs) {
      try {
        off();
      } catch (_err) {
        // ignore
      }
    }
    this._unsubs = [];
  }
}
