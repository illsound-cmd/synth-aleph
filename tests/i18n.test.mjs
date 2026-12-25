import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LANG_META,
  TRANSLATIONS,
  getLanguageMeta,
  isRTL,
  t,
} from '../src/i18n.js';
import {
  CAMERA_MODES,
  ENGINE_TYPES,
  FILTER_ROUTINGS,
  FILTER_TYPES,
  GRANULAR_EXCITERS,
  INSERT_FX_TYPES,
  LANGUAGES,
  LFO_SHAPES,
  MOD_SOURCES,
  MOD_TARGETS,
  OSC_B_WAVES,
  POLY_MODES,
  RESONATOR_MODES,
  SCALES,
  SYNTH_PRESETS,
  WAVETABLE_NAMES,
} from '../src/contracts.js';
import {
  TutorialController,
  setHideTutorialOnLaunch,
  shouldAutoOpenTutorial,
} from '../src/tutorial.js';

function collectKeys(obj, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      collectKeys(value, full, out);
    } else {
      out.set(full, value);
    }
  }
  return out;
}

test('LANG_META is English-only and matches LANGUAGES contract', () => {
  assert.deepEqual(Object.keys(LANG_META), ['en']);
  assert.deepEqual(Object.keys(TRANSLATIONS), ['en']);
  assert.deepEqual(LANGUAGES, ['en']);
  assert.equal(LANG_META.en.code, 'en');
  assert.equal(LANG_META.en.label, 'EN');
  assert.equal(LANG_META.en.name, 'English');
  assert.equal(LANG_META.en.dir, 'ltr');
});

test('isRTL always returns false and getLanguageMeta always returns English metadata', () => {
  assert.equal(isRTL(), false);
  assert.equal(isRTL('en'), false);
  assert.equal(isRTL('he'), false);
  assert.equal(isRTL('yid'), false);
  assert.equal(isRTL('it'), false);
  assert.equal(isRTL('unknown'), false);

  assert.equal(getLanguageMeta(), LANG_META.en);
  assert.equal(getLanguageMeta('en'), LANG_META.en);
  assert.equal(getLanguageMeta('he'), LANG_META.en);
  assert.equal(getLanguageMeta('xx'), LANG_META.en);
});

test('TRANSLATIONS.en has rich non-empty string entries covering all contracts', () => {
  const enMap = collectKeys(TRANSLATIONS.en);
  assert.ok(enMap.size >= 180, `Expected rich dictionary, got ${enMap.size} keys`);

  for (const [key, value] of enMap.entries()) {
    assert.equal(typeof value, 'string', `en.${key} must be a string`);
    assert.ok(value.trim().length > 0, `en.${key} must not be empty`);
  }

  for (const scaleId of Object.keys(SCALES)) {
    assert.notEqual(t(`scales.${scaleId}`), `scales.${scaleId}`);
  }
  for (const mode of POLY_MODES) {
    assert.notEqual(t(`poly.${mode}`), `poly.${mode}`);
  }
  for (const eng of ENGINE_TYPES) {
    assert.notEqual(t(`engine.${eng}`), `engine.${eng}`);
  }
  for (const fx of INSERT_FX_TYPES) {
    assert.notEqual(t(`fx.${fx}`), `fx.${fx}`);
  }
  for (const cam of CAMERA_MODES) {
    assert.notEqual(t(`cam.${cam}`), `cam.${cam}`);
  }
  for (const preset of Object.keys(SYNTH_PRESETS)) {
    assert.notEqual(t(`synth.presets.${preset}`), `synth.presets.${preset}`);
  }
  for (const wt of WAVETABLE_NAMES) {
    assert.notEqual(t(`synth.wavetables.${wt}`), `synth.wavetables.${wt}`);
  }
  for (const wave of OSC_B_WAVES) {
    assert.notEqual(t(`synth.oscBWaves.${wave}`), `synth.oscBWaves.${wave}`);
  }
  for (const shape of LFO_SHAPES) {
    assert.notEqual(t(`synth.lfoShapes.${shape}`), `synth.lfoShapes.${shape}`);
  }
  for (const fType of FILTER_TYPES) {
    assert.notEqual(t(`synth.filterTypes.${fType}`), `synth.filterTypes.${fType}`);
  }
  for (const rType of FILTER_ROUTINGS) {
    assert.notEqual(t(`synth.filterRoutings.${rType}`), `synth.filterRoutings.${rType}`);
  }
  for (const src of MOD_SOURCES) {
    assert.notEqual(t(`synth.modSources.${src}`), `synth.modSources.${src}`);
  }
  for (const dst of MOD_TARGETS) {
    assert.notEqual(t(`synth.modTargets.${dst}`), `synth.modTargets.${dst}`);
  }
  for (const exc of GRANULAR_EXCITERS) {
    assert.notEqual(t(`synth.exciters.${exc}`), `synth.exciters.${exc}`);
  }
  for (const res of RESONATOR_MODES) {
    assert.notEqual(t(`synth.resonators.${res}`), `synth.resonators.${res}`);
  }
});

test('All 6 v2 face labels match required headers', () => {
  assert.equal(t('nav.faces.genome'), 'GENOME');
  assert.equal(t('nav.faces.sequenze'), 'SEQUENCES');
  assert.equal(t('nav.faces.synthlab'), 'SYNTH LAB');
  assert.equal(t('nav.faces.dna3d'), 'DNA 3D');
  assert.equal(t('nav.faces.mixer'), 'MIXER');
  assert.equal(t('nav.faces.registratore'), 'RECORDER');

  // Verify two-arg legacy signature matches
  assert.equal(t('en', 'nav.faces.genome'), 'GENOME');
  assert.equal(t('en', 'nav.faces.sequenze'), 'SEQUENCES');
  assert.equal(t('en', 'nav.faces.synthlab'), 'SYNTH LAB');
  assert.equal(t('en', 'nav.faces.dna3d'), 'DNA 3D');
  assert.equal(t('en', 'nav.faces.mixer'), 'MIXER');
  assert.equal(t('en', 'nav.faces.registratore'), 'RECORDER');
  assert.equal(t('en', 'seq.harmonicSpace'), 'HARMONIC SPACE');
});

test('t() supports both (lang, key, vars) and (key, vars) signatures with safe fallbacks', () => {
  assert.equal(t('en', 'tutorial.stepOf', { current: 2, total: 5 }), 'Step 2 of 5');
  assert.equal(t('tutorial.stepOf', { current: 4, total: 5 }), 'Step 4 of 5');

  // Numeric zero interpolation
  assert.equal(t('genome.assignTrack', { track: 0 }), 'Assign to TRK 0');
  assert.equal(t('en', 'status.loaded', { count: 8, name: 'Homo sapiens' }), 'Loaded 8 genes from Homo sapiens');

  // Missing variable stays intact as token
  assert.equal(t('tutorial.stepOf', { current: 2 }), 'Step 2 of {total}');

  // Unknown language prefix still resolves English
  assert.equal(t('xx', 'nav.faces.synthlab'), 'SYNTH LAB');

  // Missing key returns the key itself
  assert.equal(t('nonexistent.deep.key'), 'nonexistent.deep.key');
  assert.equal(t('en', 'nonexistent.deep.key'), 'nonexistent.deep.key');
});

test('shouldAutoOpenTutorial, setHideTutorialOnLaunch, and English 3-color TutorialController work cleanly', () => {
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  const bannedRainbow = ['#68E1FD', '#7CF29C', '#FF8E72', '#C9A6FF', '#FFB86C'];

  try {
    assert.equal(shouldAutoOpenTutorial(), true);
    setHideTutorialOnLaunch(true);
    assert.equal(shouldAutoOpenTutorial(), false);
    assert.equal(store.get('synth_aleph_hide_tutorial'), '1');
    setHideTutorialOnLaunch(false);
    assert.equal(shouldAutoOpenTutorial(), true);

    const mockRoot = {
      innerHTML: '',
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    const state = { lang: 'en', tutorialOpen: false, tutorialStep: 0 };
    let closedCount = 0;
    const ctrl = new TutorialController({
      rootEl: mockRoot,
      state,
      onClose: () => { closedCount += 1; },
    });

    assert.equal(ctrl.isOpen(), false);

    // Inspect all 5 rendered steps
    for (let step = 0; step < 5; step += 1) {
      ctrl.open(step);
      assert.equal(ctrl.isOpen(), true);
      assert.equal(state.tutorialOpen, true);
      assert.equal(state.tutorialStep, step);
      assert.ok(mockRoot.innerHTML.includes('dir="ltr"'));
      assert.ok(!mockRoot.innerHTML.includes('data-tut-lang'), 'Tutorial must not contain language toggle buttons');
      for (const hex of bannedRainbow) {
        assert.ok(
          !mockRoot.innerHTML.toUpperCase().includes(hex),
          `Step ${step + 1} must not contain rainbow color ${hex}`,
        );
      }
    }

    // Step 1 mentions all 6 v2 faces
    ctrl.open(0);
    for (const label of ['GENOME', 'SEQUENCES', 'SYNTH LAB', 'DNA 3D', 'MIXER', 'RECORDER']) {
      assert.ok(mockRoot.innerHTML.includes(label), `Step 1 missing ${label}`);
    }

    // Step 2 DNA diagram
    ctrl.open(1);
    assert.ok(mockRoot.innerHTML.includes('ATG = 032₄ = 14₁₀'));
    assert.ok(mockRoot.innerHTML.includes('49₁₀'));

    // Step 5 clamped + shortcuts grid
    ctrl.open(99);
    assert.equal(state.tutorialStep, 4);
    assert.ok(mockRoot.innerHTML.includes('sa-tut-shortcuts-grid'));
    assert.ok(mockRoot.innerHTML.includes('0 / Tab'));
    assert.ok(mockRoot.innerHTML.includes('▶ PLAY DEMO'));

    ctrl.close();
    assert.equal(ctrl.isOpen(), false);
    assert.equal(state.tutorialOpen, false);
    assert.equal(mockRoot.innerHTML, '');
    assert.equal(closedCount, 1);

    ctrl.open(2);
    ctrl.destroy();
    assert.equal(ctrl.isOpen(), false);
    assert.equal(mockRoot.innerHTML, '');
  } finally {
    if (prevStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = prevStorage;
    }
  }
});
