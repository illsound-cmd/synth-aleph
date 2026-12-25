// Real 6-face interactive CSS 3D cube controller + synchronized 3D blueprint space & mini-cube canvases
// Zero external dependencies / pure ES module / strict 3-color Midnight Blueprint palette

import { FACE_IDS, PALETTE } from './contracts.js';

const BG_VOID = PALETTE.bgVoid;     // #060824
const BG_PANEL = PALETTE.bgPanel;   // #080B32
const BG_RECESS = PALETTE.bgRecess; // #04061B
const ICE_WHITE = PALETTE.ice;      // #E6ECFF
const ACCENT_YELLOW = PALETTE.yellow; // #F2EC8B

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const DEFAULT_FACE_LABELS = {
  genome: 'GENOME',
  sequenze: 'SEQUENCES',
  synthlab: 'SYNTH LAB',
  dna3d: 'DNA 3D',
  mixer: 'MIXER',
  registratore: 'RECORDER',
};

// Exact CSS 3D right-handed orientation definitions (+X right, +Y down, +Z toward viewer).
// Rig transform order: translateZ(zOffset) rotateX(rx) rotateY(ry).
// Each face's local transform places its center on the cube surface and its normal pointing outward;
// applying the matching camera (rx, ry) rotates normal -> (0,0,1), right -> (1,0,0), down -> (0,1,0).
export const FACE_ORIENTATIONS = {
  genome: {
    id: 'genome',
    index: '01',
    cssRot: 'rotateY(0deg)',
    faceRx: 0,
    faceRy: 0,
    normal: [0, 0, 1],
    right: [1, 0, 0],
    down: [0, 1, 0],
    rx: 0,
    ry: 0,
    trackIds: [0, 1],
  },
  sequenze: {
    id: 'sequenze',
    index: '02',
    cssRot: 'rotateY(90deg)',
    faceRx: 0,
    faceRy: 90,
    normal: [1, 0, 0],
    right: [0, 0, -1],
    down: [0, 1, 0],
    rx: 0,
    ry: -90,
    trackIds: [1, 2],
  },
  synthlab: {
    id: 'synthlab',
    index: '03',
    cssRot: 'rotateY(180deg)',
    faceRx: 0,
    faceRy: 180,
    normal: [0, 0, -1],
    right: [-1, 0, 0],
    down: [0, 1, 0],
    rx: 0,
    ry: -180,
    trackIds: [2, 3],
  },
  dna3d: {
    id: 'dna3d',
    index: '04',
    cssRot: 'rotateY(-90deg)',
    faceRx: 0,
    faceRy: -90,
    normal: [-1, 0, 0],
    right: [0, 0, 1],
    down: [0, 1, 0],
    rx: 0,
    ry: 90,
    trackIds: [3, 4],
  },
  mixer: {
    id: 'mixer',
    index: '05',
    cssRot: 'rotateX(90deg)',
    faceRx: 90,
    faceRy: 0,
    normal: [0, -1, 0],
    right: [1, 0, 0],
    down: [0, 0, 1],
    rx: -90,
    ry: 0,
    trackIds: [4, 5, 6],
  },
  registratore: {
    id: 'registratore',
    index: '06',
    cssRot: 'rotateX(-90deg)',
    faceRx: -90,
    faceRy: 0,
    normal: [0, 1, 0],
    right: [1, 0, 0],
    down: [0, 0, -1],
    rx: 90,
    ry: 0,
    trackIds: [6, 7],
  },
};

const HORIZONTAL_RING = ['genome', 'sequenze', 'synthlab', 'dna3d'];

const CUBE_UNIT_VERTS = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];

const CUBE_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

// Face corner vertex indices (unit cube coords) ordered CCW/CW consistently around face perimeter
const FACE_QUAD_VERTS = {
  genome: [4, 5, 6, 7],       // +Z
  sequenze: [5, 1, 2, 6],     // +X
  synthlab: [1, 0, 3, 2],     // -Z
  dna3d: [0, 4, 7, 3],        // -X
  mixer: [0, 1, 5, 4],        // -Y (visual top in CSS +Y-down space)
  registratore: [7, 6, 2, 3], // +Y (visual bottom in CSS +Y-down space)
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function shortestAngleDiffDeg(fromDeg, toDeg) {
  let diff = (toDeg - fromDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

function normalizeDeg180(deg) {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function hexToRgba(hex, alpha) {
  if (typeof hex !== 'string' || !hex.startsWith('#')) {
    return `rgba(230, 236, 255, ${clamp(alpha, 0, 1).toFixed(3)})`;
  }
  const clean = hex.slice(1);
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, 'F').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 230;
  const g = parseInt(full.slice(2, 4), 16) || 236;
  const b = parseInt(full.slice(4, 6), 16) || 255;
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

// Exact CSS 3D transform math:
// translateZ(zOffset) rotateX(rxDeg) rotateY(ryDeg)
export function transformCss3DPoint(x, y, z, rxDeg, ryDeg, zOffset = 0, out = null) {
  const ry = ryDeg * DEG_TO_RAD;
  const rx = rxDeg * DEG_TO_RAD;
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);

  // rotateY(ry) first
  const x1 = x * cy + z * sy;
  const y1 = y;
  const z1 = -x * sy + z * cy;

  // rotateX(rx) second
  const x2 = x1;
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;

  // translateZ(zOffset) last
  const z3 = z2 + zOffset;

  if (out) {
    out.x = x2;
    out.y = y2;
    out.z = z3;
    return out;
  }
  return { x: x2, y: y2, z: z3 };
}

function projectCss3D(x, y, z, rxDeg, ryDeg, zOffset, cx, cy, perspective, out) {
  const t = transformCss3DPoint(x, y, z, rxDeg, ryDeg, zOffset, out);
  const denom = Math.max(40, perspective - t.z);
  const scale = perspective / denom;
  t.sx = cx + t.x * scale;
  t.sy = cy + t.y * scale;
  t.scale = scale;
  return t;
}

function pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].sx;
    const yi = pts[i].sy;
    const xj = pts[j].sx;
    const yj = pts[j].sy;
    const intersect = (yi > py) !== (yj > py) &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function nowPerfMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export class RealCube3DController {
  constructor({
    viewportEl = null,
    cubeRigEl = null,
    spaceCanvas = null,
    miniCanvas = null,
    faceEls = null,
    onSelectFace = null,
    onOrbitChange = null,
    getFaceLabels = null,
  } = {}) {
    this.viewportEl = viewportEl;
    this.cubeRigEl = cubeRigEl;
    this.spaceCanvas = spaceCanvas;
    this.miniCanvas = miniCanvas;
    this.faceEls = faceEls && typeof faceEls === 'object' ? faceEls : {};
    this.onSelectFace = typeof onSelectFace === 'function' ? onSelectFace : null;
    this.onOrbitChange = typeof onOrbitChange === 'function' ? onOrbitChange : null;
    this.getFaceLabels = typeof getFaceLabels === 'function' ? getFaceLabels : null;

    this._spaceCtx = spaceCanvas && typeof spaceCanvas.getContext === 'function'
      ? spaceCanvas.getContext('2d')
      : null;
    this._miniCtx = miniCanvas && typeof miniCanvas.getContext === 'function'
      ? miniCanvas.getContext('2d')
      : null;

    this._vw = 0;
    this._vh = 0;
    this._cubeSize = 580;
    this._cubeHalf = 290;
    this._perspective = 1400;
    this._spaceSize = { w: 0, h: 0, dpr: 1 };
    this._miniSize = { w: 0, h: 0, dpr: 1 };

    this._activeFace = 'genome';
    this._lastRingFace = 'genome';
    this._orbitMode = false;
    this._wideMode = false;
    this._hoveredFace = null;

    // Live camera state applied directly to cubeRigEl & mirrored to canvases
    this._rx = 0;
    this._ry = 0;
    this._zOffset = -290;

    // Orbit state (zoom & inertia)
    this._orbitZoom = 1.0;
    this._orbitZoomTarget = 1.0;
    this._velRx = 0;
    this._velRy = 0;
    this._projectedFaces = [];

    // Smooth camera / face transition state
    this._anim = {
      active: false,
      mode: 'face', // 'face' | 'orbitEnter' | 'orbitPull'
      startMs: 0,
      durationMs: 580,
      fromRx: 0,
      fromRy: 0,
      toRx: 0,
      toRy: 0,
      fromZ: -290,
      toZ: -290,
      pullback: 0,
      targetFace: 'genome',
    };

    // Pointer interaction state
    this._pointerDown = false;
    this._pointerId = null;
    this._dragging = false;
    this._pendingVoidOrbit = false;
    this._suppressClickUntilMs = 0;
    this._downX = 0;
    this._downY = 0;
    this._lastX = 0;
    this._lastY = 0;
    this._dragMoved = 0;
    this._downTarget = null;
    this._ptrX = -9999;
    this._ptrY = -9999;

    // Activity sparks & face pulses (strictly pale phosphor yellow #F2EC8B)
    this._sparks = [];
    this._faceEnergy = Object.fromEntries(FACE_IDS.map((id) => [id, 0]));
    this._edgeEnergy = new Float32Array(12);

    // Deterministic background star/blueprint dust coordinates
    this._bgDust = Array.from({ length: 46 }, (_, i) => {
      const s1 = Math.sin((i + 1) * 12.9898) * 43758.5453;
      const s2 = Math.sin((i + 1) * 78.233) * 19532.17;
      const s3 = Math.sin((i + 1) * 39.425) * 28411.71;
      const f1 = s1 - Math.floor(s1);
      const f2 = s2 - Math.floor(s2);
      const f3 = s3 - Math.floor(s3);
      return {
        x: (f1 - 0.5) * 2,
        y: (f2 - 0.5) * 2,
        z: -0.25 - f3 * 1.4,
        r: 0.65 + f3 * 1.15,
        alpha: 0.08 + f1 * 0.18,
        twinkle: f2 * Math.PI * 2,
        isYellow: i % 7 === 0,
      };
    });

    this._destroyed = false;
    this._rafId = null;
    this._lastFrameMs = 0;
    this._tmpPt = { x: 0, y: 0, z: 0, sx: 0, sy: 0, scale: 1 };
    this._tmpPt2 = { x: 0, y: 0, z: 0, sx: 0, sy: 0, scale: 1 };

    // Bind handlers
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onClickCapture = this._handleClickCapture.bind(this);
    this._onResize = () => this.resize();
    this._tick = this._renderFrame.bind(this);

    if (this.viewportEl) {
      this.viewportEl.addEventListener('pointerdown', this._onPointerDown);
      this.viewportEl.addEventListener('pointerleave', this._onPointerLeave);
      this.viewportEl.addEventListener('wheel', this._onWheel, { passive: false });
      this.viewportEl.addEventListener('click', this._onClickCapture, true);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', this._onPointerMove);
      window.addEventListener('pointerup', this._onPointerUp);
      window.addEventListener('pointercancel', this._onPointerUp);
      window.addEventListener('resize', this._onResize);
    }

    this.resize();
    this._applyFaceClasses();
    this._settleClasses();
    this._applyRigTransform();
    this._renderAll(nowPerfMs());
  }

  getActiveFace() {
    return this._activeFace;
  }

  isOrbitMode() {
    return this._orbitMode;
  }

  isWideMode() {
    return this._wideMode;
  }

  getMetrics() {
    return {
      size: this._cubeSize,
      half: this._cubeHalf,
      perspective: this._perspective,
      rx: this._rx,
      ry: this._ry,
      zOffset: this._zOffset,
      orbitZoom: this._orbitZoom,
    };
  }

  _resolveLabels() {
    if (this.getFaceLabels) {
      try {
        const provided = this.getFaceLabels();
        if (provided && typeof provided === 'object') {
          return { ...DEFAULT_FACE_LABELS, ...provided };
        }
      } catch {
        // Ignore callback failure
      }
    }
    return DEFAULT_FACE_LABELS;
  }

  _computeOrbitZOffset(zoom = this._orbitZoom) {
    const baseDist = this._perspective + this._cubeHalf + this._cubeSize * 0.78;
    const z = this._perspective - baseDist / clamp(zoom, 0.62, 1.45);
    return Math.min(this._perspective - Math.max(360, this._cubeSize * 0.9), z);
  }

  _measureCanvas(canvas, ctx, targetKey) {
    if (!canvas || !ctx || typeof canvas.getBoundingClientRect !== 'function') {
      this[targetKey] = { w: 0, h: 0, dpr: 1 };
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(0, Math.floor(rect.width || 0));
    const h = Math.max(0, Math.floor(rect.height || 0));
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const prev = this[targetKey];

    if (w === 0 || h === 0) {
      this[targetKey] = { w: 0, h: 0, dpr };
      return;
    }
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    if (canvas.width !== tw || canvas.height !== th || prev.dpr !== dpr) {
      canvas.width = tw;
      canvas.height = th;
    }
    this[targetKey] = { w, h, dpr };
  }

  _isFlatSettled() {
    return !this._orbitMode && !this._anim.active;
  }

  _applyFaceTransforms() {
    const half = this._cubeHalf;
    const flat = this._isFlatSettled();
    for (const id of FACE_IDS) {
      const el = this.faceEls[id];
      const meta = FACE_ORIENTATIONS[id];
      if (!el || !meta) continue;
      if (flat) {
        el.style.transform = 'none';
      } else {
        el.style.transform = `${meta.cssRot} translateZ(${half}px)`;
      }
    }
  }

  _applyFaceClasses() {
    for (const id of FACE_IDS) {
      const el = this.faceEls[id];
      if (!el || !el.classList) continue;
      el.classList.toggle('is-active', id === this._activeFace);
      el.classList.toggle('is-hovered', this._orbitMode && id === this._hoveredFace);
    }
  }

  _settleClasses() {
    if (!this.viewportEl || !this.viewportEl.classList) return;
    const isTurning = this._anim.active && this._anim.mode === 'face';
    const isSettled = !this._orbitMode && !this._anim.active;
    this.viewportEl.classList.toggle('orbit-mode', this._orbitMode);
    this.viewportEl.classList.toggle('wide-mode', this._wideMode);
    this.viewportEl.classList.toggle('is-turning', isTurning || (this._anim.active && !this._orbitMode));
    this.viewportEl.classList.toggle('is-settled', isSettled);
  }

  _applyRigTransform() {
    if (!this.cubeRigEl || !this.cubeRigEl.style) return;
    if (this._isFlatSettled()) {
      this.cubeRigEl.style.transform = 'none';
      return;
    }
    const z = this._zOffset.toFixed(2);
    const rx = this._rx.toFixed(3);
    const ry = this._ry.toFixed(3);
    this.cubeRigEl.style.transform = `translateZ(${z}px) rotateX(${rx}deg) rotateY(${ry}deg)`;
  }

  resize() {
    if (this._destroyed) return;

    let vw = 0;
    let vh = 0;
    if (this.viewportEl && typeof this.viewportEl.getBoundingClientRect === 'function') {
      const rect = this.viewportEl.getBoundingClientRect();
      vw = Math.max(0, Math.floor(rect.width || 0));
      vh = Math.max(0, Math.floor(rect.height || 0));
    } else if (typeof window !== 'undefined') {
      vw = Math.max(0, Math.floor(window.innerWidth || 0));
      vh = Math.max(0, Math.floor(window.innerHeight || 0));
    }

    this._vw = vw;
    this._vh = vh;

    const S = Math.round(Math.max(460, Math.min(vw - 88, vh - 76, 900)));
    const half = S / 2;
    const perspective = Math.round(Math.max(1320, S * 2.35));

    this._cubeSize = S;
    this._cubeHalf = half;
    this._perspective = perspective;

    if (this.viewportEl && this.viewportEl.style) {
      this.viewportEl.style.setProperty('--cube-size', `${S}px`);
      this.viewportEl.style.setProperty('--cube-half', `${half}px`);
      this.viewportEl.style.setProperty('--cube-perspective', `${perspective}px`);
    }

    this._applyFaceTransforms();

    if (!this._anim.active) {
      this._zOffset = this._orbitMode ? this._computeOrbitZOffset(this._orbitZoom) : -half;
    }

    this._measureCanvas(this.spaceCanvas, this._spaceCtx, '_spaceSize');
    this._measureCanvas(this.miniCanvas, this._miniCtx, '_miniSize');

    this._applyRigTransform();
    this._renderAll(nowPerfMs());
  }

  setWideMode(wide) {
    if (this._destroyed) return;
    const next = Boolean(wide);
    if (next && this._orbitMode) {
      this._orbitMode = false;
      this._hoveredFace = null;
      this._velRx = 0;
      this._velRy = 0;
      if (this.viewportEl) {
        this.viewportEl.classList?.remove('is-dragging', 'has-face-hover');
        if (this.viewportEl.style) this.viewportEl.style.cursor = '';
      }
      if (this.onOrbitChange) this.onOrbitChange(false);
    }
    this._wideMode = next;
    if (next) {
      this._anim.active = false;
      const meta = FACE_ORIENTATIONS[this._activeFace] || FACE_ORIENTATIONS.genome;
      this._rx = meta.rx;
      this._ry = meta.ry;
      this._zOffset = -this._cubeHalf;
    } else {
      this._zOffset = this._orbitMode ? this._computeOrbitZOffset(this._orbitZoom) : -this._cubeHalf;
    }
    this._applyFaceTransforms();
    this._applyFaceClasses();
    this._settleClasses();
    this._applyRigTransform();
    this._renderAll(nowPerfMs());
  }

  setOrbitMode(open, opts = {}) {
    if (this._destroyed) return;
    const next = Boolean(open);
    const preserveAngle = Boolean(opts.preserveAngle);
    const changed = next !== this._orbitMode;

    if (next) {
      if (this._wideMode) {
        this._wideMode = false;
      }
      this._orbitMode = true;
      this._orbitZoomTarget = 1.0;
      if (!preserveAngle) {
        this._velRx = 0;
        this._velRy = 0;
      }

      const toZ = this._computeOrbitZOffset(1.0);
      this._anim.active = true;
      this._anim.mode = preserveAngle ? 'orbitPull' : 'orbitEnter';
      this._anim.startMs = nowPerfMs();
      this._anim.durationMs = preserveAngle ? 360 : 520;
      this._anim.fromRx = this._rx;
      this._anim.fromRy = this._ry;
      this._anim.toRx = -22;
      this._anim.toRy = this._ry + shortestAngleDiffDeg(this._ry, -38);
      this._anim.fromZ = this._zOffset;
      this._anim.toZ = toZ;
      this._anim.pullback = 0;
      this._anim.targetFace = this._activeFace;

      this._applyFaceClasses();
      this._settleClasses();
      this._applyFaceTransforms();
      this._applyRigTransform();
      if (changed && this.onOrbitChange) this.onOrbitChange(true);
      this._ensureLoop();
    } else {
      const wasOrbit = this._orbitMode;
      this._orbitMode = false;
      this._hoveredFace = null;
      this._velRx = 0;
      this._velRy = 0;
      if (this.viewportEl) {
        this.viewportEl.classList?.remove('is-dragging', 'has-face-hover');
        if (this.viewportEl.style) this.viewportEl.style.cursor = '';
      }
      this._applyFaceClasses();
      if (changed && this.onOrbitChange) this.onOrbitChange(false);
      this.setActiveFace(this._activeFace, true, { fromOrbit: wasOrbit });
    }
  }

  setActiveFace(faceId, animate = true, opts = {}) {
    if (this._destroyed) return;
    const nextId = FACE_ORIENTATIONS[faceId] ? faceId : 'genome';
    const meta = FACE_ORIENTATIONS[nextId];
    const wasOrbit = this._orbitMode || Boolean(opts.fromOrbit);

    this._activeFace = nextId;
    if (HORIZONTAL_RING.includes(nextId)) {
      this._lastRingFace = nextId;
    }

    // Exit orbit mode cleanly when flying to a face
    if (this._orbitMode) {
      this._orbitMode = false;
      this._hoveredFace = null;
      this._velRx = 0;
      this._velRy = 0;
      if (this.viewportEl) {
        this.viewportEl.classList?.remove('is-dragging', 'has-face-hover');
        if (this.viewportEl.style) this.viewportEl.style.cursor = '';
      }
      if (this.onOrbitChange) this.onOrbitChange(false);
    }

    // Keep Wide Mode sticky across face tab switches when not coming from Orbit
    if (this._wideMode && !wasOrbit) {
      this._rx = meta.rx;
      this._ry = meta.ry;
      this._zOffset = -this._cubeHalf;
      this._anim.active = false;
      this._applyFaceClasses();
      this._settleClasses();
      this._applyFaceTransforms();
      this._applyRigTransform();
      this._renderAll(nowPerfMs());
      return;
    }

    // Mild arrival glow on target face
    this._faceEnergy[nextId] = Math.max(this._faceEnergy[nextId] || 0, 0.78);

    const curRxNorm = normalizeDeg180(this._rx);
    const curRyNorm = normalizeDeg180(this._ry);
    const dx = shortestAngleDiffDeg(curRxNorm, meta.rx);
    const dy = shortestAngleDiffDeg(curRyNorm, meta.ry);

    if (!animate || (!wasOrbit && Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05 && Math.abs(this._zOffset + this._cubeHalf) < 0.5)) {
      this._anim.active = false;
      this._rx = meta.rx;
      this._ry = meta.ry;
      this._zOffset = -this._cubeHalf;
      this._applyFaceClasses();
      this._settleClasses();
      this._applyFaceTransforms();
      this._applyRigTransform();
      this._renderAll(nowPerfMs());
      return;
    }

    // Start from normalized angles so shortest angular delta never winds up >180deg
    this._rx = curRxNorm;
    this._ry = curRyNorm;
    const zDiff = Math.abs(this._zOffset + this._cubeHalf);

    this._anim.active = true;
    this._anim.mode = 'face';
    this._anim.startMs = nowPerfMs();
    this._anim.durationMs = wasOrbit ? 480 : 540;
    this._anim.fromRx = curRxNorm;
    this._anim.fromRy = curRyNorm;
    this._anim.toRx = curRxNorm + dx;
    this._anim.toRy = curRyNorm + dy;
    this._anim.fromZ = this._zOffset;
    this._anim.toZ = -this._cubeHalf;
    this._anim.pullback = wasOrbit || zDiff > 4 ? 0 : Math.min(320, this._cubeSize * 0.45);
    this._anim.targetFace = nextId;

    this._applyFaceClasses();
    this._settleClasses();
    this._applyFaceTransforms();
    this._applyRigTransform();
    this._ensureLoop();
  }

  stepDirection(dir) {
    if (this._destroyed) return this._activeFace;
    const cur = this._activeFace;
    let next = cur;

    if (HORIZONTAL_RING.includes(cur)) {
      const idx = HORIZONTAL_RING.indexOf(cur);
      if (dir === 'right') {
        next = HORIZONTAL_RING[(idx + 1) % 4];
      } else if (dir === 'left') {
        next = HORIZONTAL_RING[(idx + 3) % 4];
      } else if (dir === 'up') {
        next = 'mixer';
      } else if (dir === 'down') {
        next = 'registratore';
      }
    } else if (cur === 'mixer') {
      if (dir === 'down') next = this._lastRingFace || 'genome';
      else if (dir === 'up') next = 'synthlab';
      else if (dir === 'left') next = 'dna3d';
      else if (dir === 'right') next = 'sequenze';
    } else if (cur === 'registratore') {
      if (dir === 'up') next = this._lastRingFace || 'genome';
      else if (dir === 'down') next = 'synthlab';
      else if (dir === 'left') next = 'dna3d';
      else if (dir === 'right') next = 'sequenze';
    }

    if (next !== cur || this._orbitMode) {
      this.setActiveFace(next, true);
      if (this.onSelectFace) this.onSelectFace(next);
    }
    return next;
  }

  pulseActivity(trackId = 0) {
    if (this._destroyed) return;
    const idx = ((Math.floor(Number(trackId) || 0) % 8) + 8) % 8;

    // Spark matching cube faces subtly in pale phosphor yellow
    for (let i = 0; i < FACE_IDS.length; i++) {
      const id = FACE_IDS[i];
      const meta = FACE_ORIENTATIONS[id];
      if (meta.trackIds.includes(idx) || id === this._activeFace) {
        this._faceEnergy[id] = Math.max(this._faceEnergy[id], meta.trackIds.includes(idx) ? 0.92 : 0.42);
      }
    }

    // Spawn 1-2 pale-yellow sparks zipping along outer wireframe edges
    const edgeIdx = (idx * 5 + Math.floor(nowPerfMs() * 0.03)) % CUBE_EDGES.length;
    this._edgeEnergy[edgeIdx] = 1.0;
    this._sparks.push({
      edgeIdx,
      t: idx % 2 === 0 ? 0 : 1,
      dir: idx % 2 === 0 ? 1 : -1,
      speed: 1.45 + (idx % 4) * 0.25,
      life: 1.0,
    });
    if (this._sparks.length > 22) this._sparks.shift();

    this._ensureLoop();
  }

  _isVoidBackgroundTarget(target) {
    if (!target) return false;
    if (target === this.viewportEl || target === this.spaceCanvas) return true;
    if (typeof target.classList !== 'undefined' && target.classList.contains('cube-stage-void')) {
      return true;
    }
    return false;
  }

  _findFaceFromDomTarget(target) {
    if (!target || typeof target.closest !== 'function') return null;
    const section = target.closest('.cube-face');
    if (!section) return null;
    for (const id of FACE_IDS) {
      if (this.faceEls[id] === section) return id;
    }
    const attr = section.getAttribute && section.getAttribute('data-face');
    if (attr && FACE_ORIENTATIONS[attr]) return attr;
    return null;
  }

  _pickFaceAt(clientX, clientY) {
    if (!this.viewportEl || typeof this.viewportEl.getBoundingClientRect !== 'function') return null;
    const rect = this.viewportEl.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    // _projectedFaces is sorted back-to-front, so iterate reverse to hit nearest front face first
    for (let i = this._projectedFaces.length - 1; i >= 0; i--) {
      const pf = this._projectedFaces[i];
      if (!pf.frontFacing) continue;
      if (pointInPolygon(px, py, pf.pts)) return pf.id;
    }
    for (let i = this._projectedFaces.length - 1; i >= 0; i--) {
      const pf = this._projectedFaces[i];
      if (pointInPolygon(px, py, pf.pts)) return pf.id;
    }
    return null;
  }

  _handlePointerDown(e) {
    if (this._destroyed || e.button !== 0 || !this._orbitMode) return;
    if (e.target && typeof e.target.closest === 'function' && e.target.closest('.cube-orbit-hud, .cube-edge-nav')) {
      return;
    }

    this._pointerDown = true;
    this._pointerId = e.pointerId;
    this._dragging = false;
    this._pendingVoidOrbit = false;
    this._downX = e.clientX;
    this._downY = e.clientY;
    this._lastX = e.clientX;
    this._lastY = e.clientY;
    this._dragMoved = 0;
    this._downTarget = e.target;
    this._velRx = 0;
    this._velRy = 0;
    if (this._anim.active && this._anim.mode === 'orbitEnter') {
      // Cancel angle tween on user grab, keep smooth pullback
      this._anim.mode = 'orbitPull';
    }
    if (this.viewportEl && this.viewportEl.classList) {
      this.viewportEl.classList.add('is-dragging');
    }
  }

  _handlePointerMove(e) {
    if (this._destroyed || !this._orbitMode) return;

    if (this.viewportEl && typeof this.viewportEl.getBoundingClientRect === 'function') {
      const rect = this.viewportEl.getBoundingClientRect();
      this._ptrX = e.clientX - rect.left;
      this._ptrY = e.clientY - rect.top;
    }

    if (!this._pointerDown || (this._pointerId !== null && e.pointerId !== this._pointerId)) {
      const nextHover = this._findFaceFromDomTarget(e.target) || this._pickFaceAt(e.clientX, e.clientY);
      if (nextHover !== this._hoveredFace) {
        this._hoveredFace = nextHover;
        this._applyFaceClasses();
        this.viewportEl?.classList?.toggle('has-face-hover', Boolean(nextHover));
        this._ensureLoop();
      }
      return;
    }

    const dx = e.clientX - this._lastX;
    const dy = e.clientY - this._lastY;
    this._lastX = e.clientX;
    this._lastY = e.clientY;
    this._dragMoved += Math.hypot(dx, dy);

    if (this._dragMoved >= 4) {
      this._dragging = true;
      e.preventDefault();
      if (this._anim.active && this._anim.mode === 'orbitEnter') {
        this._anim.mode = 'orbitPull';
      }
      const sens = 0.34;
      const cosRx = Math.cos(this._rx * DEG_TO_RAD);
      const yawSign = cosRx < 0 ? -1 : 1;
      const dRy = dx * sens * yawSign;
      const dRx = -dy * sens;
      this._ry += dRy;
      this._rx += dRx;
      this._velRy = dRy;
      this._velRx = dRx;
      this._applyRigTransform();
      this._ensureLoop();
    }
  }

  _handlePointerUp(e) {
    if (!this._pointerDown || (this._pointerId !== null && e.pointerId !== this._pointerId)) return;

    const wasOrbit = this._orbitMode;
    const moved = this._dragMoved;
    const downTarget = this._downTarget;

    this._pointerDown = false;
    this._pointerId = null;
    this._dragging = false;
    this._pendingVoidOrbit = false;
    this._downTarget = null;

    if (this.viewportEl && this.viewportEl.classList) {
      this.viewportEl.classList.remove('is-dragging');
    }

    if (moved >= 6) {
      this._suppressClickUntilMs = nowPerfMs() + 260;
      if (wasOrbit) this._ensureLoop();
      return;
    }

    // Short click in orbit mode enters clicked face smoothly
    if (wasOrbit) {
      const hit = this._findFaceFromDomTarget(downTarget) || this._pickFaceAt(e.clientX, e.clientY);
      if (hit && FACE_ORIENTATIONS[hit]) {
        this._suppressClickUntilMs = nowPerfMs() + 260;
        if (this.onSelectFace) {
          this.onSelectFace(hit);
        }
        // Guarantee smooth fly-in even if caller did not call setActiveFace itself
        if (this._orbitMode || this._activeFace !== hit) {
          this.setActiveFace(hit, true);
        }
      }
    }
  }

  _handlePointerLeave() {
    this._ptrX = -9999;
    this._ptrY = -9999;
    this.viewportEl?.classList?.remove('has-face-hover');
    if (!this._dragging && this._hoveredFace !== null) {
      this._hoveredFace = null;
      this._applyFaceClasses();
      this._ensureLoop();
    }
  }

  _handleClickCapture(e) {
    if (e.target && typeof e.target.closest === 'function' && e.target.closest('.cube-orbit-hud, .cube-edge-nav')) {
      return;
    }
    if (this._orbitMode || nowPerfMs() < this._suppressClickUntilMs) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  _handleWheel(e) {
    if (!this._orbitMode || this._destroyed) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.09 : 0.918;
    this._orbitZoomTarget = clamp(this._orbitZoomTarget * factor, 0.62, 1.45);
    this._ensureLoop();
  }

  _ensureLoop() {
    if (this._destroyed || this._rafId !== null || typeof requestAnimationFrame === 'undefined') {
      return;
    }
    this._lastFrameMs = nowPerfMs();
    this._rafId = requestAnimationFrame(this._tick);
  }

  _renderFrame(nowMs) {
    this._rafId = null;
    if (this._destroyed) return;

    const dt = clamp((nowMs - this._lastFrameMs) / 1000, 0.001, 0.064);
    this._lastFrameMs = nowMs;

    let animating = false;

    // 1. Update camera/rig transitions
    if (this._anim.active) {
      animating = true;
      const elapsed = nowMs - this._anim.startMs;
      const tRaw = clamp(elapsed / this._anim.durationMs, 0, 1);

      if (this._anim.mode === 'face') {
        const e = easeInOutCubic(tRaw);
        this._rx = lerp(this._anim.fromRx, this._anim.toRx, e);
        this._ry = lerp(this._anim.fromRy, this._anim.toRy, e);
        if (this._anim.pullback > 0) {
          // Pull cube back smoothly along Z mid-turn and land flush at -half
          this._zOffset = -this._cubeHalf - this._anim.pullback * Math.sin(Math.PI * tRaw);
        } else {
          this._zOffset = lerp(this._anim.fromZ, this._anim.toZ, e);
        }
        if (tRaw >= 1) {
          const meta = FACE_ORIENTATIONS[this._anim.targetFace] || FACE_ORIENTATIONS.genome;
          this._rx = meta.rx;
          this._ry = meta.ry;
          this._zOffset = -this._cubeHalf;
          this._anim.active = false;
          this._applyFaceTransforms();
          this._settleClasses();
        }
      } else if (this._anim.mode === 'orbitEnter') {
        const e = easeOutCubic(tRaw);
        this._rx = lerp(this._anim.fromRx, this._anim.toRx, e);
        this._ry = lerp(this._anim.fromRy, this._anim.toRy, e);
        this._zOffset = lerp(this._anim.fromZ, this._computeOrbitZOffset(this._orbitZoom), e);
        if (tRaw >= 1) {
          this._anim.active = false;
          this._settleClasses();
        }
      } else if (this._anim.mode === 'orbitPull') {
        const e = easeOutCubic(tRaw);
        this._zOffset = lerp(this._anim.fromZ, this._computeOrbitZOffset(this._orbitZoom), e);
        if (tRaw >= 1) {
          this._anim.active = false;
          this._settleClasses();
        }
      }
      this._applyRigTransform();
    } else if (this._orbitMode) {
      // Smooth orbit zoom & inertia
      const zoomDiff = this._orbitZoomTarget - this._orbitZoom;
      if (Math.abs(zoomDiff) > 0.001) {
        this._orbitZoom += zoomDiff * (1 - Math.exp(-dt * 12));
        animating = true;
      } else {
        this._orbitZoom = this._orbitZoomTarget;
      }

      const targetZ = this._computeOrbitZOffset(this._orbitZoom);
      if (Math.abs(this._zOffset - targetZ) > 0.25) {
        this._zOffset = lerp(this._zOffset, targetZ, 1 - Math.exp(-dt * 11));
        animating = true;
      } else {
        this._zOffset = targetZ;
      }

      if (!this._dragging && (Math.abs(this._velRx) > 0.015 || Math.abs(this._velRy) > 0.015)) {
        const step = dt * 60;
        const damp = Math.pow(0.915, step);
        this._rx += this._velRx * step;
        this._ry += this._velRy * step;
        this._velRx *= damp;
        this._velRy *= damp;
        animating = true;
      } else if (!this._dragging) {
        this._velRx = 0;
        this._velRy = 0;
      }

      this._applyRigTransform();
    }

    // 2. Update sparks & face/edge energy decay
    let hasSparks = false;
    const fDecay = Math.exp(-dt * 3.4);
    for (let i = 0; i < FACE_IDS.length; i++) {
      const id = FACE_IDS[i];
      this._faceEnergy[id] *= fDecay;
      if (this._faceEnergy[id] > 0.015) hasSparks = true;
      else this._faceEnergy[id] = 0;
    }
    for (let i = 0; i < 12; i++) {
      this._edgeEnergy[i] *= fDecay;
      if (this._edgeEnergy[i] > 0.015) hasSparks = true;
      else this._edgeEnergy[i] = 0;
    }
    for (let i = this._sparks.length - 1; i >= 0; i--) {
      const sp = this._sparks[i];
      sp.t += sp.dir * sp.speed * dt;
      sp.life -= dt * 1.35;
      if (sp.life <= 0 || sp.t < -0.1 || sp.t > 1.1) {
        this._sparks.splice(i, 1);
      } else {
        hasSparks = true;
      }
    }

    this._renderAll(nowMs);

    if (!this._destroyed && (animating || this._orbitMode || hasSparks) && typeof requestAnimationFrame !== 'undefined') {
      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  _renderAll(nowMs) {
    const timeSec = nowMs * 0.001;
    this._renderSpaceCanvas(timeSec);
    this._renderMiniCanvas(timeSec);
  }

  _renderSpaceCanvas(timeSec) {
    const ctx = this._spaceCtx;
    const { w, h, dpr } = this._spaceSize;
    if (!ctx || w <= 0 || h <= 0) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxDim = Math.max(w, h);
    const minDim = Math.min(w, h);
    const P = this._perspective;
    const S = this._cubeSize;

    // Deep midnight blueprint void backdrop (strict 3-color navy family)
    const grad = ctx.createRadialGradient(cx, cy, S * 0.14, cx, cy, maxDim * 0.72);
    grad.addColorStop(0, BG_PANEL);
    grad.addColorStop(0.55, BG_VOID);
    grad.addColorStop(1, BG_RECESS);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle 3D perspective architectural depth grid behind cube
    this._drawPerspectiveDepthGrid(ctx, w, h, cx, cy, P, S);

    // Subtle ambient dust points drifting in void
    ctx.save();
    for (let i = 0; i < this._bgDust.length; i++) {
      const d = this._bgDust[i];
      const parX = -this._ry * 0.6;
      const parY = this._rx * 0.5;
      const px = cx + d.x * w * 0.52 + parX * (1 + d.z * 0.4);
      const py = cy + d.y * h * 0.52 + parY * (1 + d.z * 0.4);
      const tw = 0.65 + 0.35 * Math.sin(timeSec * 1.4 + d.twinkle);
      ctx.fillStyle = hexToRgba(d.isYellow ? ACCENT_YELLOW : ICE_WHITE, d.alpha * tw * (this._orbitMode ? 1.25 : 0.72));
      ctx.beginPath();
      ctx.arc(px, py, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Subtle orbital compass ring when in orbit mode
    if (this._orbitMode) {
      const ringR = Math.min(minDim * 0.44, S * 0.66 * clamp(this._orbitZoom, 0.78, 1.15));
      ctx.save();
      ctx.strokeStyle = hexToRgba(ICE_WHITE, 0.11);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, 0.24);
      ctx.beginPath();
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const inner = i % 3 === 0 ? ringR - 8 : ringR - 3;
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * (ringR + 2), cy + Math.sin(a) * (ringR + 2));
      }
      ctx.stroke();
      ctx.restore();
    }

    // Exact 3D synchronized outer wireframe cube cage (1.04 * S) — hidden behind full-width panel in Wide Mode
    const cageHalf = S * 0.52;
    const isMoving = this._anim.active || this._orbitMode;
    const verts = CUBE_UNIT_VERTS.map((v) =>
      projectCss3D(
        v[0] * cageHalf,
        v[1] * cageHalf,
        v[2] * cageHalf,
        this._rx,
        this._ry,
        this._zOffset,
        cx,
        cy,
        P,
        { x: 0, y: 0, z: 0, sx: 0, sy: 0, scale: 1 }
      )
    );

    if (this._wideMode && !this._orbitMode) {
      this._projectedFaces = [];
      this._drawViewportCorners(ctx, w, h, 18, 8);
      return;
    }

    // Subtle coordinate axes extending through cube center
    if (isMoving) {
      const axisLen = cageHalf * 1.24;
      const axes = [
        [[-axisLen, 0, 0], [axisLen, 0, 0], 'X'],
        [[0, -axisLen, 0], [0, axisLen, 0], 'Y'],
        [[0, 0, -axisLen], [0, 0, axisLen], 'Z'],
      ];
      ctx.save();
      ctx.strokeStyle = hexToRgba(ICE_WHITE, 0.16);
      ctx.lineWidth = 0.9;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      for (let i = 0; i < axes.length; i++) {
        const pa = projectCss3D(axes[i][0][0], axes[i][0][1], axes[i][0][2], this._rx, this._ry, this._zOffset, cx, cy, P, this._tmpPt);
        const pb = projectCss3D(axes[i][1][0], axes[i][1][1], axes[i][1][2], this._rx, this._ry, this._zOffset, cx, cy, P, this._tmpPt2);
        ctx.moveTo(pa.sx, pa.sy);
        ctx.lineTo(pb.sx, pb.sy);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Tiny pale-yellow axis tip markers
      ctx.fillStyle = hexToRgba(ACCENT_YELLOW, 0.52);
      for (let i = 0; i < axes.length; i++) {
        const pb = projectCss3D(axes[i][1][0], axes[i][1][1], axes[i][1][2], this._rx, this._ry, this._zOffset, cx, cy, P, this._tmpPt);
        ctx.beginPath();
        ctx.arc(pb.sx, pb.sy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Build projected face quads sorted back-to-front for hit-testing & highlights
    const projectedFaces = FACE_IDS.map((id) => {
      const meta = FACE_ORIENTATIONS[id];
      const qIdx = FACE_QUAD_VERTS[id];
      const pts = qIdx.map((vi) => verts[vi]);
      const avgZ = (pts[0].z + pts[1].z + pts[2].z + pts[3].z) * 0.25;
      const nRot = transformCss3DPoint(meta.normal[0], meta.normal[1], meta.normal[2], this._rx, this._ry, 0, { x: 0, y: 0, z: 0 });
      const center = projectCss3D(
        meta.normal[0] * cageHalf * 1.03,
        meta.normal[1] * cageHalf * 1.03,
        meta.normal[2] * cageHalf * 1.03,
        this._rx,
        this._ry,
        this._zOffset,
        cx,
        cy,
        P,
        { x: 0, y: 0, z: 0, sx: 0, sy: 0, scale: 1 }
      );
      return {
        id,
        meta,
        pts,
        avgZ,
        normZ: nRot.z,
        frontFacing: nRot.z > 0.04,
        center,
      };
    }).sort((a, b) => a.avgZ - b.avgZ);

    this._projectedFaces = projectedFaces;

    // Highlight active/hovered face outer cage frame (strictly #F2EC8B accent)
    if (this._orbitMode || this._anim.active) {
      for (const pf of projectedFaces) {
        const isHovered = this._orbitMode && pf.id === this._hoveredFace;
        const isActive = pf.id === this._activeFace;
        const energy = this._faceEnergy[pf.id] || 0;
        if (!isHovered && !isActive && energy < 0.08) continue;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pf.pts[0].sx, pf.pts[0].sy);
        ctx.lineTo(pf.pts[1].sx, pf.pts[1].sy);
        ctx.lineTo(pf.pts[2].sx, pf.pts[2].sy);
        ctx.lineTo(pf.pts[3].sx, pf.pts[3].sy);
        ctx.closePath();

        if (isHovered) {
          ctx.fillStyle = hexToRgba(ACCENT_YELLOW, 0.06);
          ctx.fill();
          ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, 0.96);
          ctx.lineWidth = 2.0;
          ctx.shadowColor = ACCENT_YELLOW;
          ctx.shadowBlur = 14;
          ctx.stroke();
        } else if (isActive) {
          ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, this._orbitMode ? 0.65 : 0.45);
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else {
          ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, energy * 0.42);
          ctx.lineWidth = 1.0;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Main 12-edge outer wireframe cube cage
    const baseEdgeAlpha = this._orbitMode ? 0.62 : this._anim.active ? 0.72 : 0.34;
    for (let i = 0; i < CUBE_EDGES.length; i++) {
      const [aIdx, bIdx] = CUBE_EDGES[i];
      const va = verts[aIdx];
      const vb = verts[bIdx];
      const avgZ = (va.z + vb.z) * 0.5;
      const depthBoost = clamp(0.45 + ((avgZ - this._zOffset) / cageHalf) * 0.45, 0.25, 1.0);
      const ee = this._edgeEnergy[i];

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(va.sx, va.sy);
      ctx.lineTo(vb.sx, vb.sy);
      if (ee > 0.14) {
        ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, clamp(0.32 + ee * 0.65, 0, 1));
        ctx.lineWidth = 1.15 + ee * 1.1;
        ctx.shadowColor = ACCENT_YELLOW;
        ctx.shadowBlur = 8 * ee;
      } else {
        ctx.strokeStyle = hexToRgba(ICE_WHITE, baseEdgeAlpha * depthBoost);
        ctx.lineWidth = isMoving ? 1.15 : 0.95;
      }
      ctx.stroke();
      ctx.restore();
    }

    // Vertex '+' drafting crosshairs on all 8 outer cube corners
    ctx.save();
    const tick = this._orbitMode ? 7 : 6;
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      const isFront = v.z >= this._zOffset - 1;
      const alpha = isFront ? (isMoving ? 0.75 : 0.52) : (isMoving ? 0.25 : 0.08);
      ctx.strokeStyle = hexToRgba(isFront && (this._orbitMode || this._anim.active) ? ACCENT_YELLOW : ICE_WHITE, alpha);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(v.sx - tick, v.sy);
      ctx.lineTo(v.sx + tick, v.sy);
      ctx.moveTo(v.sx, v.sy - tick);
      ctx.lineTo(v.sx, v.sy + tick);
      ctx.stroke();
    }
    ctx.restore();

    // Pale-yellow activity sparks zipping along outer wireframe edges
    if (this._sparks.length > 0) {
      ctx.save();
      for (let i = 0; i < this._sparks.length; i++) {
        const sp = this._sparks[i];
        const [aIdx, bIdx] = CUBE_EDGES[sp.edgeIdx];
        const va = verts[aIdx];
        const vb = verts[bIdx];
        const sx = lerp(va.sx, vb.sx, clamp(sp.t, 0, 1));
        const sy = lerp(va.sy, vb.sy, clamp(sp.t, 0, 1));
        const a = clamp(sp.life, 0, 1);

        ctx.fillStyle = hexToRgba(ACCENT_YELLOW, a * 0.28);
        ctx.beginPath();
        ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = hexToRgba(ACCENT_YELLOW, a * 0.98);
        ctx.beginPath();
        ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Subtle viewport corner drafting crosshairs
    this._drawViewportCorners(ctx, w, h, 18, 8);

    // Floating face label pills in orbit mode (positioned above/near face center, strictly LTR)
    if (this._orbitMode) {
      const labels = this._resolveLabels();
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const pf of projectedFaces) {
        if (!pf.frontFacing || pf.normZ < 0.22) continue;
        const isHovered = pf.id === this._hoveredFace;
        const isActive = pf.id === this._activeFace;
        const label = String(labels[pf.id] || DEFAULT_FACE_LABELS[pf.id]).toUpperCase();
        const tag = `[${pf.meta.index}] ${label}`;
        const alpha = clamp((pf.normZ - 0.14) * 1.25, 0.35, 1.0);

        ctx.font = `${isHovered || isActive ? '700' : '600'} 10.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
        const tw = ctx.measureText(tag).width;
        const bx = pf.center.sx;
        const by = pf.center.sy;
        const bw = tw + 14;
        const bh = 20;

        ctx.fillStyle = hexToRgba(BG_VOID, alpha * 0.86);
        ctx.fillRect(bx - bw * 0.5, by - bh * 0.5, bw, bh);
        ctx.strokeStyle = hexToRgba(isHovered || isActive ? ACCENT_YELLOW : ICE_WHITE, alpha * (isHovered ? 0.95 : 0.42));
        ctx.lineWidth = isHovered ? 1.2 : 0.8;
        ctx.strokeRect(bx - bw * 0.5, by - bh * 0.5, bw, bh);

        ctx.fillStyle = hexToRgba(isHovered || isActive ? ACCENT_YELLOW : ICE_WHITE, alpha);
        ctx.fillText(tag, bx, by + 0.5);
      }

      // Bottom-left AZ/EL/ZOOM telemetry readout
      const az = ((this._ry % 360) + 360) % 360;
      const el = normalizeDeg180(this._rx);
      ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = hexToRgba(ICE_WHITE, 0.54);
      ctx.fillText(
        `AZ ${az.toFixed(0).padStart(3, '0')}°  EL ${el >= 0 ? '+' : ''}${el.toFixed(0)}°  ZOOM ${this._orbitZoom.toFixed(2)}×`,
        20,
        h - 14
      );

      if (this._hoveredFace && FACE_ORIENTATIONS[this._hoveredFace]) {
        const meta = FACE_ORIENTATIONS[this._hoveredFace];
        const lbl = String(labels[this._hoveredFace] || DEFAULT_FACE_LABELS[this._hoveredFace]).toUpperCase();
        ctx.textAlign = 'right';
        ctx.fillStyle = hexToRgba(ACCENT_YELLOW, 0.95);
        ctx.fillText(`ENTER [${meta.index}] ${lbl}`, w - 20, h - 14);
      }
      ctx.restore();
    }
  }

  _drawPerspectiveDepthGrid(ctx, w, h, cx, cy, P, S) {
    // Architectural receding blueprint floor/ceiling perspective lines + rear grid plane
    const gridZ = -S * 1.45;
    const parRx = this._rx * 0.08;
    const parRy = this._ry * 0.08;
    const span = Math.max(w, h) * 1.15;
    const step = Math.max(72, Math.round(S * 0.16));

    ctx.save();
    ctx.strokeStyle = hexToRgba(ICE_WHITE, this._orbitMode ? 0.075 : 0.042);
    ctx.lineWidth = 0.85;
    ctx.beginPath();

    // Vertical & horizontal lines on rear architectural plane
    for (let x = -span; x <= span; x += step) {
      const p0 = projectCss3D(x, -span * 0.72, gridZ, parRx, parRy, 0, cx, cy, P, this._tmpPt);
      const p1 = projectCss3D(x, span * 0.72, gridZ, parRx, parRy, 0, cx, cy, P, this._tmpPt2);
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
    }
    for (let y = -span * 0.72; y <= span * 0.72; y += step) {
      const p0 = projectCss3D(-span, y, gridZ, parRx, parRy, 0, cx, cy, P, this._tmpPt);
      const p1 = projectCss3D(span, y, gridZ, parRx, parRy, 0, cx, cy, P, this._tmpPt2);
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
    }
    ctx.stroke();

    // Four subtle receding perspective rays from viewport corners toward center depth plane
    ctx.strokeStyle = hexToRgba(ICE_WHITE, this._orbitMode ? 0.08 : 0.045);
    ctx.beginPath();
    const cornerSigns = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < cornerSigns.length; i++) {
      const sx = cornerSigns[i][0];
      const sy = cornerSigns[i][1];
      const inner = projectCss3D(sx * S * 0.7, sy * S * 0.7, gridZ, parRx, parRy, 0, cx, cy, P, this._tmpPt);
      ctx.moveTo(sx < 0 ? 0 : w, sy < 0 ? 0 : h);
      ctx.lineTo(inner.sx, inner.sy);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawViewportCorners(ctx, w, h, pad, arm) {
    ctx.save();
    ctx.strokeStyle = hexToRgba(this._orbitMode ? ACCENT_YELLOW : ICE_WHITE, this._orbitMode ? 0.36 : 0.22);
    ctx.lineWidth = 1;
    const pts = [
      [pad, pad],
      [w - pad, pad],
      [pad, h - pad],
      [w - pad, h - pad],
    ];
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [px, py] = pts[i];
      ctx.moveTo(px - arm, py);
      ctx.lineTo(px + arm, py);
      ctx.moveTo(px, py - arm);
      ctx.lineTo(px, py + arm);
    }
    ctx.stroke();
    ctx.restore();
  }

  _renderMiniCanvas(timeSec) {
    const ctx = this._miniCtx;
    const { w, h, dpr } = this._miniSize;
    if (!ctx || w <= 0 || h <= 0) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const minDim = Math.min(w, h);
    const half = minDim * 0.27;
    const P = minDim * 3.1;

    // Slight iso bias when settled so the 34x34 orientation cube always reads unmistakably 3D
    const isoMix = this._orbitMode || this._anim.active ? 0.35 : 1.0;
    const rx = this._rx - 18 * isoMix + Math.sin(timeSec * 0.7) * 2.5 * isoMix;
    const ry = this._ry - 24 * isoMix + Math.cos(timeSec * 0.6) * 3.0 * isoMix;

    const verts = CUBE_UNIT_VERTS.map((v) =>
      projectCss3D(v[0] * half, v[1] * half, v[2] * half, rx, ry, 0, cx, cy, P, { x: 0, y: 0, z: 0, sx: 0, sy: 0, scale: 1 })
    );

    // Shade active face in pale phosphor yellow (#F2EC8B)
    const activeQuad = FACE_QUAD_VERTS[this._activeFace];
    if (activeQuad) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(verts[activeQuad[0]].sx, verts[activeQuad[0]].sy);
      for (let i = 1; i < 4; i++) {
        ctx.lineTo(verts[activeQuad[i]].sx, verts[activeQuad[i]].sy);
      }
      ctx.closePath();
      ctx.fillStyle = hexToRgba(ACCENT_YELLOW, 0.3);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, 0.96);
      ctx.lineWidth = 1.15;
      ctx.stroke();
      ctx.restore();
    }

    // Crisp outer wireframe edges
    ctx.save();
    for (let i = 0; i < CUBE_EDGES.length; i++) {
      const [aIdx, bIdx] = CUBE_EDGES[i];
      const va = verts[aIdx];
      const vb = verts[bIdx];
      const front = (va.z + vb.z) * 0.5 >= 0;
      ctx.strokeStyle = hexToRgba(ICE_WHITE, front ? 0.88 : 0.34);
      ctx.lineWidth = front ? 1.0 : 0.75;
      ctx.beginPath();
      ctx.moveTo(va.sx, va.sy);
      ctx.lineTo(vb.sx, vb.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  destroy() {
    this._destroyed = true;
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this.viewportEl) {
      this.viewportEl.removeEventListener('pointerdown', this._onPointerDown);
      this.viewportEl.removeEventListener('pointerleave', this._onPointerLeave);
      this.viewportEl.removeEventListener('wheel', this._onWheel);
      this.viewportEl.removeEventListener('click', this._onClickCapture, true);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this._onPointerMove);
      window.removeEventListener('pointerup', this._onPointerUp);
      window.removeEventListener('pointercancel', this._onPointerUp);
      window.removeEventListener('resize', this._onResize);
    }
  }
}
