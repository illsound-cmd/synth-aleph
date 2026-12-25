// SYNTHא v2 — Real 3D Blueprint Cube Workstation Bootstrap

import {
  FACE_IDS,
  NOTE_NAMES,
  SCALES,
  bus,
  createInitialState,
} from './contracts.js';
import { BUNDLED_GENOMES, applyGenomeToState } from './genomics.js';
import { evaluateEventWindow, mutateSequence } from './phonosomic.js';
import { AudioEngine } from './dsp.js';
import { MidiBridge } from './webmidi.js';
import { GenomaScheduler } from './scheduler.js';
import { MultitrackRecorder } from './recorder.js';
import { t } from './i18n.js';
import { TutorialController, shouldAutoOpenTutorial } from './tutorial.js';
import { RealCube3DController } from './cube3d.js';
import { FaceGenome } from './faces/faceGenome.js';
import { FaceSequenze } from './faces/faceSequenze.js';
import { FaceSynthLab } from './faces/faceSynthLab.js';
import { FaceDna3d } from './faces/faceDna3d.js';
import { FaceMixer } from './faces/faceMixer.js';
import { FaceRegistratore } from './faces/faceRegistratore.js';

function createToastManager(container) {
  return function showToast(message, type = 'info', durationMs = 2800) {
    if (!container || !message) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'opacity 180ms ease, transform 180ms ease';
      setTimeout(() => el.remove(), 220);
    }, durationMs);
  };
}

function initSynthAleph() {
  const state = createInitialState();
  applyGenomeToState(state, BUNDLED_GENOMES.homo_sapiens);

  const showToast = createToastManager(document.getElementById('toast-container'));

  const audioEngine = new AudioEngine();
  const midiBridge = new MidiBridge();
  midiBridge.init().catch(() => {});

  const scheduler = new GenomaScheduler({
    state,
    audioEngine,
    midiBridge,
    evaluateEventWindowFn: evaluateEventWindow,
    mutateSequenceFn: mutateSequence,
  });

  const recorder = new MultitrackRecorder({
    state,
    audioEngine,
    scheduler,
    onTransportStart: () => startPlayback(),
    onTransportStop: () => stopPlayback(),
  });

  // DOM refs
  const viewportEl = document.getElementById('cube-viewport');
  const cubeRigEl = document.getElementById('cube-rig');
  const spaceCanvas = document.getElementById('cube-space-canvas');
  const miniCanvas = document.getElementById('mini-cube-canvas');
  const btnCubeOrbit = document.getElementById('btn-cube-orbit');
  const btnExitOrbit = document.getElementById('btn-exit-orbit');
  const btnWideMode = document.getElementById('btn-wide-mode');
  const faceTabsEl = document.getElementById('face-tabs');
  const btnPlay = document.getElementById('btn-play');
  const btnPhaseReset = document.getElementById('btn-phase-reset');
  const btnRecTop = document.getElementById('btn-rec-top');
  const inputBpm = document.getElementById('input-bpm');
  const selectRoot = document.getElementById('select-root');
  const selectScale = document.getElementById('select-scale');
  const btnTutorial = document.getElementById('btn-tutorial');
  const vuBarL = document.getElementById('master-vu-bar-l');
  const vuBarR = document.getElementById('master-vu-bar-r');
  const navLeft = document.getElementById('cube-nav-left');
  const navRight = document.getElementById('cube-nav-right');
  const navUp = document.getElementById('cube-nav-up');
  const navDown = document.getElementById('cube-nav-down');
  const orbitHud = document.getElementById('cube-orbit-hud');
  const orbitFooter = document.getElementById('cube-orbit-footer');

  const faceEls = {};
  for (const id of FACE_IDS) {
    faceEls[id] = document.getElementById(`face-${id}`);
  }

  let activeFaceObj = null;
  let cubeCtrl = null;
  let tutorial = null;

  function handleStateChange(change) {
    if (change?.type === 'genomeLoaded' || change?.type === 'genome') {
      audioEngine.updateAllMixes(state);
      bus.emit('genome:loaded', { genomeId: state.genomeId, genes: state.loadedGenes });
      syncTransportUI();
    } else if (change?.type === 'mix' || change?.type === 'track') {
      audioEngine.updateAllMixes(state);
      audioEngine.updateMasterMix(state.mixer, state.transport.bpm);
    } else if (change?.type === 'transport') {
      audioEngine.updateMasterMix(state.mixer, state.transport.bpm);
      syncTransportUI();
    } else {
      audioEngine.updateAllMixes(state);
    }
  }

  function selectTrack(trackId) {
    state.selectedTrackId = trackId;
    bus.emit('track:selected', { trackId });
  }

  function openSynthLab(trackId) {
    if (typeof trackId === 'number') {
      selectTrack(trackId);
    }
    setOrbitMode(false);
    switchFace('synthlab', true);
  }

  const faces = {
    genome: new FaceGenome({
      rootEl: faceEls.genome,
      state,
      audioEngine,
      onStateChange: handleStateChange,
      onToast: showToast,
    }),
    sequenze: new FaceSequenze({
      rootEl: faceEls.sequenze,
      state,
      scheduler,
      onSelectTrack: selectTrack,
      onStateChange: handleStateChange,
    }),
    synthlab: new FaceSynthLab({
      rootEl: faceEls.synthlab,
      state,
      audioEngine,
      midiBridge,
      onSelectTrack: selectTrack,
      onStateChange: handleStateChange,
      onToast: showToast,
    }),
    dna3d: new FaceDna3d({
      rootEl: faceEls.dna3d,
      state,
      audioEngine,
      onStateChange: handleStateChange,
    }),
    mixer: new FaceMixer({
      rootEl: faceEls.mixer,
      state,
      audioEngine,
      midiBridge,
      onSelectTrack: selectTrack,
      onOpenSynthLab: openSynthLab,
      onStateChange: handleStateChange,
      onToast: showToast,
    }),
    registratore: new FaceRegistratore({
      rootEl: faceEls.registratore,
      state,
      recorder,
      onStateChange: handleStateChange,
      onToast: showToast,
    }),
  };

  // Real 6-Face 3D Cube Controller
  cubeCtrl = new RealCube3DController({
    viewportEl,
    cubeRigEl,
    spaceCanvas,
    miniCanvas,
    faceEls,
    onSelectFace: (faceId) => {
      switchFace(faceId, true);
    },
    onOrbitChange: (open) => {
      state.cubeOrbit = open;
      state.cubeOverview = open;
      syncOrbitUI(open);
      if (open) {
        // Keep live faces animating while turning in 3D Orbit
        for (const id of FACE_IDS) {
          faces[id].onShow?.();
          faces[id].resize?.();
        }
      } else {
        for (const id of FACE_IDS) {
          if (id === state.activeFace) {
            faces[id].onShow?.();
            faces[id].resize?.();
          } else {
            faces[id].onHide?.();
          }
        }
      }
    },
    getFaceLabels: () => {
      const map = {};
      for (const id of FACE_IDS) {
        map[id] = t('en', `nav.faces.${id}`);
      }
      return map;
    },
  });

  function populateRootSelect() {
    selectRoot.innerHTML = '';
    for (let midi = 36; midi <= 72; midi++) {
      const opt = document.createElement('option');
      opt.value = String(midi);
      const oct = Math.floor(midi / 12) - 1;
      opt.textContent = `${NOTE_NAMES[midi % 12]}${oct}`;
      if (midi === state.transport.rootMidi) opt.selected = true;
      selectRoot.appendChild(opt);
    }
  }

  function populateScaleSelect() {
    selectScale.innerHTML = '';
    for (const scaleId of Object.keys(SCALES)) {
      const opt = document.createElement('option');
      opt.value = scaleId;
      opt.textContent = t('en', `scales.${scaleId}`);
      if (scaleId === state.transport.scaleId) opt.selected = true;
      selectScale.appendChild(opt);
    }
  }

  function renderFaceTabs() {
    faceTabsEl.innerHTML = '';
    FACE_IDS.forEach((faceId, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `face-tab${state.activeFace === faceId ? ' active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', state.activeFace === faceId ? 'true' : 'false');
      btn.dataset.face = faceId;
      btn.innerHTML = `<span class="face-tab-num">[${idx + 1}]</span><span>${t('en', `nav.faces.${faceId}`)}</span>`;
      btn.addEventListener('click', () => {
        if (state.cubeOrbit) setOrbitMode(false);
        switchFace(faceId, true);
      });
      faceTabsEl.appendChild(btn);
    });
  }

  function syncTransportUI() {
    inputBpm.value = String(state.transport.bpm);
    selectRoot.value = String(state.transport.rootMidi);
    selectScale.value = state.transport.scaleId;
    if (state.transport.playing) {
      btnPlay.textContent = '■ STOP';
      btnPlay.classList.add('bp-btn-active');
    } else {
      btnPlay.textContent = '▶ PLAY';
      btnPlay.classList.remove('bp-btn-active');
    }
    if (state.recorder.isRecording) {
      btnRecTop.textContent = '● REC...';
      btnRecTop.classList.add('bp-btn-danger');
    } else {
      btnRecTop.textContent = '● REC';
      btnRecTop.classList.remove('bp-btn-danger');
    }
  }

  function syncOrbitUI(open) {
    btnCubeOrbit.classList.toggle('active', open);
    orbitHud?.setAttribute('aria-hidden', open ? 'false' : 'true');
    orbitFooter?.setAttribute('aria-hidden', open ? 'false' : 'true');
    syncWideUI(Boolean(cubeCtrl?.isWideMode?.()));
  }

  function syncWideUI(wide) {
    state.wideMode = Boolean(wide);
    btnWideMode.classList.toggle('active', state.wideMode);
    btnWideMode.setAttribute('aria-pressed', state.wideMode ? 'true' : 'false');
    btnWideMode.textContent = state.wideMode ? '⤡ CUBE' : '⤢ WIDE';
  }

  function switchFace(faceId, animate = true) {
    if (!FACE_IDS.includes(faceId)) return;
    const prevId = state.activeFace;
    state.activeFace = faceId;

    // Tab active state
    faceTabsEl.querySelectorAll('.face-tab').forEach((b) => {
      const isAct = b.dataset.face === faceId;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });

    // Mark active face element
    for (const id of FACE_IDS) {
      const el = faceEls[id];
      const active = id === faceId;
      el.classList.toggle('active', active);
      el.classList.toggle('is-active', active);
    }

    // Activate incoming face before turn so both faces render live during rotation
    if (activeFaceObj && prevId !== faceId && !state.cubeOrbit) {
      const nextFace = faces[faceId];
      nextFace.onShow?.();
      nextFace.resize?.();
      const prevObj = activeFaceObj;
      setTimeout(() => {
        if (state.activeFace !== prevId && !state.cubeOrbit) {
          prevObj.onHide?.();
        }
      }, 640);
    } else if (!activeFaceObj) {
      faces[faceId].onShow?.();
    }

    activeFaceObj = faces[faceId];
    cubeCtrl?.setActiveFace(faceId, animate && prevId !== faceId);
    requestAnimationFrame(() => activeFaceObj?.resize?.());
  }

  function setOrbitMode(open) {
    const target = Boolean(open);
    if (target && state.wideMode) {
      cubeCtrl?.setWideMode(false);
      syncWideUI(false);
    }
    cubeCtrl?.setOrbitMode(target);
  }

  function toggleWideMode() {
    if (state.cubeOrbit) {
      setOrbitMode(false);
    }
    const next = !cubeCtrl?.isWideMode?.();
    cubeCtrl?.setWideMode(next);
    syncWideUI(next);
    requestAnimationFrame(() => {
      cubeCtrl?.resize();
      activeFaceObj?.resize?.();
    });
    setTimeout(() => {
      cubeCtrl?.resize();
      activeFaceObj?.resize?.();
    }, 120);
  }

  async function startPlayback() {
    try {
      await audioEngine.ensureRunning();
      audioEngine.updateAllMixes(state);
      audioEngine.updateMasterMix(state.mixer, state.transport.bpm);
      scheduler.start();
      state.transport.playing = true;
      syncTransportUI();
    } catch (err) {
      showToast(t('en', 'status.noAudio'), 'error');
      console.error(err);
    }
  }

  function stopPlayback() {
    scheduler.stop();
    audioEngine.stopAllVoices();
    midiBridge.panic();
    state.transport.playing = false;
    syncTransportUI();
  }

  async function togglePlayback() {
    if (state.transport.playing) {
      stopPlayback();
    } else {
      await startPlayback();
    }
  }

  async function toggleRecording() {
    try {
      await audioEngine.ensureRunning();
      if (state.recorder.isRecording) {
        recorder.stopRecording();
      } else {
        await recorder.startRecording();
        if (!state.transport.playing) {
          await startPlayback();
        }
      }
      syncTransportUI();
    } catch (err) {
      showToast(String(err?.message || err), 'error');
    }
  }

  // Controls
  btnCubeOrbit.addEventListener('click', () => setOrbitMode(!state.cubeOrbit));
  btnExitOrbit?.addEventListener('click', () => setOrbitMode(false));
  btnWideMode.addEventListener('click', toggleWideMode);
  btnPlay.addEventListener('click', togglePlayback);
  btnPhaseReset.addEventListener('click', () => {
    scheduler.resetPhase();
    showToast('Phase reset', 'info', 1400);
  });
  btnRecTop.addEventListener('click', toggleRecording);

  // Cube Edge Chevrons
  navLeft?.addEventListener('click', () => cubeCtrl?.stepDirection('left'));
  navRight?.addEventListener('click', () => cubeCtrl?.stepDirection('right'));
  navUp?.addEventListener('click', () => cubeCtrl?.stepDirection('up'));
  navDown?.addEventListener('click', () => cubeCtrl?.stepDirection('down'));

  inputBpm.addEventListener('change', () => {
    const val = Math.max(40, Math.min(240, Math.round(Number(inputBpm.value) || 108)));
    state.transport.bpm = val;
    inputBpm.value = String(val);
    audioEngine.updateMasterMix(state.mixer, val);
  });
  selectRoot.addEventListener('change', () => {
    state.transport.rootMidi = Number(selectRoot.value) || 50;
    bus.emit('transport:scaleChanged', { rootMidi: state.transport.rootMidi, scaleId: state.transport.scaleId });
  });
  selectScale.addEventListener('change', () => {
    state.transport.scaleId = selectScale.value;
    bus.emit('transport:scaleChanged', { rootMidi: state.transport.rootMidi, scaleId: state.transport.scaleId });
  });

  // Tutorial Controller (English-only, 3-color Midnight Blueprint)
  tutorial = new TutorialController({
    rootEl: document.getElementById('tutorial-root'),
    state,
    onStartDemo: async () => {
      await startPlayback();
      switchFace('sequenze', false);
    },
    onClose: () => {
      state.tutorialOpen = false;
    },
  });
  btnTutorial.addEventListener('click', () => tutorial.open(0));

  // Pipe note activity into 3D wireframe cube edge sparks
  bus.on('note:trigger', (ev) => {
    cubeCtrl?.pulseActivity(ev.trackId);
  });
  bus.on('recorder:update', () => syncTransportUI());

  // Master VU mini meter loop (uses cached dB values — zero double-decay!)
  function tickVu() {
    const meters = audioEngine.getMeterData();
    const l = Math.max(0, Math.min(1, meters.masterPeakL ?? meters.masterPeak ?? 0));
    const r = Math.max(0, Math.min(1, meters.masterPeakR ?? meters.masterRms ?? 0));
    if (vuBarL) vuBarL.style.transform = `scaleX(${l.toFixed(3)})`;
    if (vuBarR) vuBarR.style.transform = `scaleX(${r.toFixed(3)})`;
    requestAnimationFrame(tickVu);
  }
  requestAnimationFrame(tickVu);

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    const tag = (e.target?.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
    if (e.key === 'Escape') {
      if (tutorial.isOpen()) {
        tutorial.close();
        return;
      }
      if (state.cubeOrbit) {
        setOrbitMode(false);
        return;
      }
      if (state.wideMode) {
        toggleWideMode();
        return;
      }
    }
    if (isTyping || tutorial.isOpen()) return;

    if (e.code === 'Space') {
      e.preventDefault();
      togglePlayback();
    } else if (e.key === '0' || e.key === 'Tab') {
      e.preventDefault();
      setOrbitMode(!state.cubeOrbit);
    } else if (e.key === 'w' || e.key === 'W') {
      toggleWideMode();
    } else if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
      const idx = Number(e.key) - 1;
      if (state.cubeOrbit) setOrbitMode(false);
      switchFace(FACE_IDS[idx], true);
    } else if (e.key === 'r' || e.key === 'R') {
      toggleRecording();
    } else if (e.key === 'm' || e.key === 'M') {
      const trk = state.tracks[state.selectedTrackId];
      if (trk && trk.sequence) {
        const res = mutateSequence(trk.sequence, 'snp', { wildType: trk.wildTypeSequence });
        trk.sequence = res.sequence;
        bus.emit('mutation:event', { trackId: trk.id, gene: trk.gene, op: 'snp', ...res, timestamp: Date.now() });
        showToast(`Mutated ${trk.gene}: ${res.fromCodon || res.fromBase} → ${res.toCodon || res.toBase}`, 'info', 2000);
      }
    }
  });

  window.addEventListener('resize', () => {
    cubeCtrl?.resize();
    for (const id of FACE_IDS) {
      if (id === state.activeFace || state.cubeOrbit) {
        faces[id].resize?.();
      }
    }
  });

  // Initial render of all 6 live faces onto the real 3D cube
  populateRootSelect();
  populateScaleSelect();
  renderFaceTabs();
  syncTransportUI();
  for (const id of FACE_IDS) {
    faces[id].render();
  }
  switchFace('sequenze', false);

  // Auto-open tutorial on first launch
  if (shouldAutoOpenTutorial()) {
    tutorial.open(0);
  }

  window.__SYNTH_ALEPH__ = {
    state,
    switchFace,
    setOrbitMode,
    toggleWideMode,
    openSynthLab,
    startPlayback,
    stopPlayback,
    tutorial,
    audioEngine,
    scheduler,
    recorder,
    cubeCtrl,
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSynthAleph, { once: true });
} else {
  initSynthAleph();
}
