// Face 4: DNA 3D — Full-bleed interactive Midnight Blueprint double-helix viewport & HUD
import { CAMERA_MODES, bus } from '../contracts.js';
import { t } from '../i18n.js';
import { DnaHelix3D } from '../visualizers3d.js';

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

const CAM_FALLBACKS = {
  molecule: 'MOLECULE',
  wave: 'WAVE',
  voices: 'VOICES',
  harmony: 'HARMONY',
  space: 'SPACE',
};

export class FaceDna3d {
  constructor({ rootEl, state, audioEngine, onStateChange }) {
    this.rootEl = rootEl;
    this.state = state;
    this.audioEngine = audioEngine;
    this.onStateChange = onStateChange;

    this.helix = null;
    this.canvas = null;
    this._visible = false;
    this._rafId = null;
    this._lastFrameMs = 0;
    this._waveBuf = new Float32Array(256);
    this._voiceFlash = new Float32Array(8);
    this._legendEls = [];
    this._unsubs = [];
    this._onResizeBound = () => this.resize();
    this._destroyed = false;

    this._bindBus();
  }

  _bindBus() {
    const offNote = bus.on('note:trigger', (ev) => {
      if (!ev || this._destroyed) return;
      const tid = Number(ev.trackId);
      if (tid >= 0 && tid < 8) {
        this._voiceFlash[tid] = 1.0;
      }
      if (this._visible && this.helix && typeof this.helix.triggerNote === 'function') {
        this.helix.triggerNote(ev);
      }
    });
    this._unsubs.push(offNote);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResizeBound);
    }
  }

  _ensureDna3dState() {
    if (!this.state.dna3d) {
      this.state.dna3d = {
        cameraMode: 'molecule',
        showCallouts: true,
        autoRotate: true,
        particleDensity: 1.0,
      };
    }
    return this.state.dna3d;
  }

  render() {
    if (!this.rootEl || this._destroyed) return;
    if (this.helix) {
      try {
        this.helix.destroy();
      } catch (_err) {
        // ignore teardown error
      }
      this.helix = null;
    }

    const d3 = this._ensureDna3dState();
    const density = Math.max(0.4, Math.min(1.4, Number(d3.particleDensity) || 1.0));
    d3.particleDensity = density;

    const camButtonsHtml = CAMERA_MODES.map((mode) => {
      const active = d3.cameraMode === mode;
      const label = tr(`cam.${mode}`, CAM_FALLBACKS[mode] || mode.toUpperCase());
      return `<button type="button" class="bp-btn bp-btn-sm ${active ? 'bp-btn-accent bp-btn-active' : ''}" data-cam-mode="${mode}">${escHtml(label)}</button>`;
    }).join('');

    const legendItemsHtml = (this.state.tracks || []).slice(0, 8).map((trk, idx) => {
      const dim = !trk.enabled || trk.mute;
      return `
        <div class="voice-legend-item ${dim ? 'is-dim' : ''}" data-voice-idx="${idx}" style="display:flex;align-items:center;gap:5px;padding:3px 6px;border:1px solid rgba(230,236,255,0.22);background:rgba(8,11,50,0.82);font-size:10px;letter-spacing:0.04em;transition:border-color 90ms ease, background 90ms ease, opacity 120ms ease;opacity:${dim ? '0.4' : '0.95'};">
          <span class="voice-dot" data-voice-dot="${idx}" style="width:6px;height:6px;border-radius:50%;background:#E6ECFF;box-shadow:0 0 4px rgba(230,236,255,0.55);flex:0 0 auto;"></span>
          <span style="color:rgba(230,236,255,0.55);font-weight:700;font-family:ui-monospace,monospace;">${idx + 1}</span>
          <span style="color:#E6ECFF;max-width:76px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(trk.gene || `GENE_${idx + 1}`)}</span>
        </div>
      `;
    }).join('');

    this.rootEl.innerHTML = `
      <div class="dna3d-layout panel" style="position:relative;width:100%;height:100%;min-height:0;flex:1 1 auto;overflow:hidden;padding:0;margin:0;display:flex;flex-direction:column;background:radial-gradient(circle at 50% 46%, #0D1246 0%, #080B32 58%, #04061B 100%);border:none;">
        <canvas class="dna3d-canvas" style="display:block;width:100%;height:100%;min-height:0;flex:1 1 auto;cursor:grab;touch-action:none;"></canvas>

        <div class="dna3d-hud" style="position:absolute;top:10px;bottom:auto;left:10px;right:10px;display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;pointer-events:none;z-index:4;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;pointer-events:auto;background:rgba(4,6,27,0.84);border:1px solid rgba(230,236,255,0.44);padding:5px 7px;backdrop-filter:blur(4px);">
            <span class="bp-badge" style="color:#F2EC8B;border-color:rgba(242,236,139,0.52);margin-right:2px;">${escHtml(tr('dna3d.title', 'DNA 3D'))}</span>
            <div style="display:flex;flex-wrap:wrap;gap:3px;" role="group" aria-label="Camera modes">
              ${camButtonsHtml}
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;pointer-events:auto;background:rgba(4,6,27,0.84);border:1px solid rgba(230,236,255,0.22);padding:5px 8px;backdrop-filter:blur(4px);">
            <button type="button" class="bp-btn bp-btn-sm ${d3.showCallouts ? 'bp-btn-active' : ''}" data-action="toggle-callouts">
              ${escHtml(tr('dna3d.callouts', 'CALLOUTS'))}
            </button>
            <button type="button" class="bp-btn bp-btn-sm ${d3.autoRotate ? 'bp-btn-active' : ''}" data-action="toggle-orbit">
              ${escHtml(tr('dna3d.autoRotate', 'AUTO-ORBIT'))}
            </button>
            <label style="display:flex;align-items:center;gap:5px;font-size:10px;color:rgba(230,236,255,0.62);">
              <span>${escHtml(tr('dna3d.density', 'DENSITY'))}</span>
              <input type="range" class="bp-slider" data-action="density" min="0.4" max="1.4" step="0.05" value="${density.toFixed(2)}" style="width:78px;" />
              <span data-density-val style="min-width:34px;text-align:right;color:#F2EC8B;font-family:ui-monospace,monospace;">${density.toFixed(2)}×</span>
            </label>
          </div>
        </div>

        <div class="dna3d-footer-hud" style="position:absolute;bottom:10px;left:10px;right:10px;display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:6px;pointer-events:none;z-index:4;">
          <div class="voice-legend" style="display:flex;flex-wrap:wrap;align-items:center;gap:4px;pointer-events:auto;background:rgba(4,6,27,0.82);border:1px solid rgba(230,236,255,0.22);padding:5px 7px;backdrop-filter:blur(4px);">
            <span style="font-size:9px;text-transform:uppercase;letter-spacing:0.08em;color:rgba(230,236,255,0.45);margin-right:3px;">${escHtml(tr('dna3d.voiceLegend', 'VOICES'))}</span>
            ${legendItemsHtml}
          </div>
          <div style="font-size:10px;color:rgba(230,236,255,0.58);background:rgba(4,6,27,0.78);border:1px solid rgba(230,236,255,0.18);padding:4px 7px;font-family:ui-monospace,monospace;">
            ${escHtml(tr('dna3d.orbitHint', 'Drag to orbit helix · Wheel/mode to inspect'))}
          </div>
        </div>
      </div>
    `;

    this.canvas = this.rootEl.querySelector('.dna3d-canvas');
    this._legendEls = Array.from(this.rootEl.querySelectorAll('[data-voice-idx]')).map((item) => ({
      item,
      dot: item.querySelector('.voice-dot'),
    }));

    this._bindControls();
    this._mountHelix();
  }

  _bindControls() {
    this.rootEl.querySelectorAll('[data-cam-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-cam-mode');
        if (!CAMERA_MODES.includes(mode)) return;
        const d3 = this._ensureDna3dState();
        d3.cameraMode = mode;
        this.rootEl.querySelectorAll('[data-cam-mode]').forEach((b) => {
          const isActive = b.getAttribute('data-cam-mode') === mode;
          b.classList.toggle('bp-btn-accent', isActive);
          b.classList.toggle('bp-btn-active', isActive);
        });
        if (this.helix && typeof this.helix.setCameraMode === 'function') {
          this.helix.setCameraMode(mode);
        }
        this.onStateChange?.();
      });
    });

    const calloutsBtn = this.rootEl.querySelector('[data-action="toggle-callouts"]');
    if (calloutsBtn) {
      calloutsBtn.addEventListener('click', () => {
        const d3 = this._ensureDna3dState();
        d3.showCallouts = !d3.showCallouts;
        calloutsBtn.classList.toggle('bp-btn-active', Boolean(d3.showCallouts));
        this.onStateChange?.();
      });
    }

    const orbitBtn = this.rootEl.querySelector('[data-action="toggle-orbit"]');
    if (orbitBtn) {
      orbitBtn.addEventListener('click', () => {
        const d3 = this._ensureDna3dState();
        d3.autoRotate = !d3.autoRotate;
        orbitBtn.classList.toggle('bp-btn-active', Boolean(d3.autoRotate));
        this.onStateChange?.();
      });
    }

    const densitySlider = this.rootEl.querySelector('[data-action="density"]');
    const densityVal = this.rootEl.querySelector('[data-density-val]');
    if (densitySlider) {
      densitySlider.addEventListener('input', () => {
        const val = Math.max(0.4, Math.min(1.4, Number(densitySlider.value) || 1.0));
        this._ensureDna3dState().particleDensity = val;
        if (densityVal) densityVal.textContent = `${val.toFixed(2)}×`;
        this.onStateChange?.();
      });
    }

    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', () => {
        this.canvas.style.cursor = 'grabbing';
      });
      this.canvas.addEventListener('pointerup', () => {
        this.canvas.style.cursor = 'grab';
      });
      this.canvas.addEventListener('pointercancel', () => {
        this.canvas.style.cursor = 'grab';
      });
    }
  }

  _mountHelix() {
    if (!this.canvas) return;
    try {
      this.helix = new DnaHelix3D({ canvas: this.canvas, state: this.state });
      const d3 = this._ensureDna3dState();
      if (typeof this.helix.setCameraMode === 'function') {
        this.helix.setCameraMode(d3.cameraMode || 'molecule');
      }
      if (this._visible) {
        this.helix.resize?.();
        this.helix.start?.();
        this._startEnergyLoop();
      }
    } catch (err) {
      console.error('[FaceDna3d] Failed to initialize DnaHelix3D:', err);
    }
  }

  _startEnergyLoop() {
    if (this._rafId != null || this._destroyed || !this._visible) return;
    this._lastFrameMs = performance.now();
    const tick = (now) => {
      if (this._destroyed || !this._visible) {
        this._rafId = null;
        return;
      }
      const dt = Math.min(0.1, Math.max(0.001, (now - this._lastFrameMs) / 1000));
      this._lastFrameMs = now;

      let rms = 0;
      let wave = null;
      if (this.audioEngine) {
        try {
          if (typeof this.audioEngine.getMeterData === 'function') {
            const m = this.audioEngine.getMeterData();
            rms = Number(m?.masterRms) || 0;
          }
          if (typeof this.audioEngine.getWaveformData === 'function') {
            wave = this.audioEngine.getWaveformData(this._waveBuf) || this._waveBuf;
          }
        } catch (_err) {
          // ignore if audio context is idle
        }
      }
      if (this.helix && typeof this.helix.setAudioEnergy === 'function') {
        this.helix.setAudioEnergy(rms, wave);
      }

      // Monochrome ice-white dots flashing pale phosphor yellow (#F2EC8B) on trigger
      for (let i = 0; i < 8; i++) {
        const ref = this._legendEls[i];
        const trk = this.state.tracks?.[i];
        const f = this._voiceFlash[i];
        if (f > 0.005) {
          this._voiceFlash[i] = Math.max(0, f - dt * 2.8);
          if (ref?.item) {
            const alpha = (0.08 + f * 0.24).toFixed(3);
            ref.item.style.borderColor = '#F2EC8B';
            ref.item.style.boxShadow = `0 0 ${Math.round(3 + f * 10)}px rgba(242,236,139,${(f * 0.65).toFixed(2)})`;
            ref.item.style.background = `rgba(242,236,139,${alpha})`;
            ref.item.style.opacity = '1';
          }
          if (ref?.dot) {
            ref.dot.style.background = '#F2EC8B';
            ref.dot.style.boxShadow = `0 0 ${Math.round(4 + f * 8)}px #F2EC8B`;
          }
        } else if (this._voiceFlash[i] !== 0) {
          this._voiceFlash[i] = 0;
          if (ref?.item) {
            const dim = !trk?.enabled || trk?.mute;
            ref.item.style.borderColor = 'rgba(230,236,255,0.22)';
            ref.item.style.boxShadow = 'none';
            ref.item.style.background = 'rgba(8,11,50,0.82)';
            ref.item.style.opacity = dim ? '0.4' : '0.95';
          }
          if (ref?.dot) {
            ref.dot.style.background = '#E6ECFF';
            ref.dot.style.boxShadow = '0 0 4px rgba(230,236,255,0.55)';
          }
        }
      }

      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _stopEnergyLoop() {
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
    if (!this.helix && this.canvas) {
      this._mountHelix();
    } else if (this.helix) {
      this.helix.resize?.();
      this.helix.start?.();
    }
    this._startEnergyLoop();
  }

  onHide() {
    this._visible = false;
    this._stopEnergyLoop();
    this.helix?.stop?.();
  }

  resize() {
    if (this._visible && this.helix && typeof this.helix.resize === 'function') {
      this.helix.resize();
    }
  }

  destroy() {
    this._destroyed = true;
    this._visible = false;
    this._stopEnergyLoop();
    for (const off of this._unsubs) {
      try {
        off();
      } catch (_err) {
        // ignore
      }
    }
    this._unsubs = [];
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResizeBound);
    }
    if (this.helix) {
      try {
        this.helix.destroy();
      } catch (_err) {
        // ignore
      }
      this.helix = null;
    }
  }
}
