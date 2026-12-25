// Pure Canvas 2D 3D mathematical visualizers for SYNTHא (zero external dependencies)
// Exports: SpazioArmonico3D (Face 2 SEQUENCES) and DnaHelix3D (Face 4 DNA 3D)
// Strict 3-color Midnight Blueprint palette: Navy (#060824/#080B32/#04061B), Ice-White (#E6ECFF gradations), Pale Phosphor Yellow (#F2EC8B)

import { BASE_COLORS, CAMERA_MODES, NOTE_NAMES, PALETTE, TRACK_COLORS } from './contracts.js';

const BG_VOID = PALETTE.bgVoid;       // #060824
const BG_PANEL = PALETTE.bgPanel;     // #080B32
const BG_RECESS = PALETTE.bgRecess;   // #04061B
const ICE_WHITE = PALETTE.ice;        // #E6ECFF
const ACCENT_YELLOW = PALETTE.yellow; // #F2EC8B

const FIFTHS_ORDER = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
const CHROMATIC_ORDER = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const BASE_KEYS = ['A', 'C', 'G', 'T'];
const DEFAULT_BASE_MAP = { A: 0, C: 1, G: 2, T: 3 };

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function nowPerfMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function shortestAngleDiff(from, to) {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  if (typeof hex !== 'string' || !hex.startsWith('#')) {
    return [230, 236, 255];
  }
  const clean = hex.slice(1);
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, 'F').slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16) || 230,
    parseInt(full.slice(2, 4), 16) || 236,
    parseInt(full.slice(4, 6), 16) || 255,
  ];
}

function hexToRgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function rotateYX(x, y, z, ry, rx, out) {
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);

  const x1 = x * cy + z * sy;
  const y1 = y;
  const z1 = -x * sy + z * cy;

  out.x = x1;
  out.y = y1 * cx - z1 * sx;
  out.z = y1 * sx + z1 * cx;
  return out;
}

function rotateYXTilt(x, y, z, ry, rx, rz, out) {
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);

  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const y2 = y * cx - z1 * sx;
  const z2 = y * sx + z1 * cx;

  out.x = x1 * cz - y2 * sz;
  out.y = x1 * sz + y2 * cz;
  out.z = z2;
  return out;
}

function project3D(rot, cx, cy, fovScale, camDist, out) {
  const denom = Math.max(0.35, camDist - rot.z);
  const scale = fovScale / denom;
  out.x = cx + rot.x * scale;
  out.y = cy - rot.y * scale;
  out.z = rot.z;
  out.scale = scale;
  return out;
}

function drawDraftingCorners(ctx, w, h, pad = 12, arm = 8, color = 'rgba(230,236,255,0.26)') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad - arm, pad);
  ctx.lineTo(pad + arm, pad);
  ctx.moveTo(pad, pad - arm);
  ctx.lineTo(pad, pad + arm);

  ctx.moveTo(w - pad - arm, pad);
  ctx.lineTo(w - pad + arm, pad);
  ctx.moveTo(w - pad, pad - arm);
  ctx.lineTo(w - pad, pad + arm);

  ctx.moveTo(pad - arm, h - pad);
  ctx.lineTo(pad + arm, h - pad);
  ctx.moveTo(pad, h - pad - arm);
  ctx.lineTo(pad, h - pad + arm);

  ctx.moveTo(w - pad - arm, h - pad);
  ctx.lineTo(w - pad + arm, h - pad);
  ctx.moveTo(w - pad, h - pad - arm);
  ctx.lineTo(w - pad, h - pad + arm);
  ctx.stroke();
  ctx.restore();
}

function codonBase4String(codon, baseMap) {
  const map = baseMap && typeof baseMap === 'object' ? baseMap : DEFAULT_BASE_MAP;
  const clean = typeof codon === 'string' && codon.length === 3 ? codon.toUpperCase() : 'ATG';
  const d0 = map[clean[0]] ?? 0;
  const d1 = map[clean[1]] ?? 0;
  const d2 = map[clean[2]] ?? 0;
  return {
    codon: clean,
    digits: `${d0}${d1}${d2}`,
    dec: d0 * 16 + d1 * 4 + d2,
  };
}

// ============================================================================
// 1. SpazioArmonico3D — Face 2 (SEQUENCES)
// True 3D wireframe sphere + equatorial 12-pitch-class ring + Bézier chord arcs
// ============================================================================

export class SpazioArmonico3D {
  constructor({ canvas = null, getMode = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    this.getMode = typeof getMode === 'function' ? getMode : null;

    this._width = 0;
    this._height = 0;
    this._dpr = 1;

    this._mode = this._resolveInitialMode();
    this._pcAngles = Array.from({ length: 12 }, (_, pc) => this._targetAngleForPitchClass(pc, this._mode));
    this._pcEnergy = new Float32Array(12);
    this._pcComplement = new Float32Array(12);

    this._activeNotes = [];
    this._arcs = [];
    this._decaySec = 1.4;
    this._noteSeq = 0;

    this._yaw = -0.35;
    this._pitch = 0.48;
    this._velYaw = 0;
    this._velPitch = 0;
    this._dragging = false;
    this._lastPtrX = 0;
    this._lastPtrY = 0;
    this._lastInteractMs = 0;

    this._running = false;
    this._destroyed = false;
    this._rafId = null;
    this._lastFrameMs = 0;

    this._tmpRot = { x: 0, y: 0, z: 0 };
    this._tmpProj = { x: 0, y: 0, z: 0, scale: 1 };
    this._tmpProj2 = { x: 0, y: 0, z: 0, scale: 1 };
    this._tmpProj3 = { x: 0, y: 0, z: 0, scale: 1 };

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onResize = () => this.resize();
    this._tick = this._frame.bind(this);

    if (this.canvas) {
      this.canvas.style.touchAction = 'none';
      this.canvas.style.cursor = 'grab';
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerup', this._onPointerUp);
      this.canvas.addEventListener('pointercancel', this._onPointerUp);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize);
    }

    this.resize();
  }

  _resolveInitialMode() {
    if (this.getMode) {
      try {
        const m = this.getMode();
        if (m === 'chromatic' || m === 'fifths') return m;
      } catch {
        // Ignore callback failure
      }
    }
    return 'fifths';
  }

  _targetAngleForPitchClass(pc, mode) {
    const order = mode === 'chromatic' ? CHROMATIC_ORDER : FIFTHS_ORDER;
    const idx = order.indexOf(((pc % 12) + 12) % 12);
    const slot = idx >= 0 ? idx : 0;
    return (slot / 12) * Math.PI * 2 - Math.PI / 2;
  }

  setMode(mode) {
    this._mode = mode === 'chromatic' ? 'chromatic' : 'fifths';
  }

  resize() {
    if (this._destroyed || !this.canvas || !this.ctx || typeof this.canvas.getBoundingClientRect !== 'function') return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(0, Math.floor(rect.width || 0));
    const h = Math.max(0, Math.floor(rect.height || 0));
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    this._width = w;
    this._height = h;
    this._dpr = dpr;
    if (w === 0 || h === 0) return;
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    if (this.canvas.width !== tw || this.canvas.height !== th) {
      this.canvas.width = tw;
      this.canvas.height = th;
    }
  }

  _nowSec() {
    return nowPerfMs() * 0.001;
  }

  _pruneExpired(nowSec) {
    const cutoff = nowSec - this._decaySec;
    while (this._activeNotes.length > 0 && this._activeNotes[0].bornSec < cutoff) {
      this._activeNotes.shift();
    }
    while (this._arcs.length > 0 && this._arcs[0].bornSec < cutoff) {
      this._arcs.shift();
    }
  }

  triggerNote({ trackId = 0, pitchClass, midi = 60, noteName, velocity = 90, isComplement = false } = {}) {
    if (this._destroyed) return;
    const nowSec = this._nowSec();
    this._pruneExpired(nowSec);

    const safeMidi = Number.isFinite(Number(midi)) ? Number(midi) : 60;
    const rawPc = Number.isFinite(Number(pitchClass)) ? Number(pitchClass) : Math.round(safeMidi);
    const pc = ((Math.round(rawPc) % 12) + 12) % 12;
    const vel = clamp((Number(velocity) || 85) / 127, 0.18, 1.0);

    // Strict 3-color palette: triggered nodes & arcs ignite in pale phosphor yellow #F2EC8B
    this._pcEnergy[pc] = Math.max(this._pcEnergy[pc], clamp(0.65 + vel * 0.45, 0, 1.1));
    if (isComplement) {
      this._pcComplement[pc] = 1.0;
    }

    const yNorm = clamp((safeMidi - 60) / 30, -0.74, 0.74);
    const ringRadius = Math.sqrt(Math.max(0.28, 1 - yNorm * yNorm * 0.65));

    const newNote = {
      id: ++this._noteSeq,
      trackId: Number(trackId) || 0,
      pc,
      midi: safeMidi,
      noteName: noteName || NOTE_NAMES[pc],
      vel,
      isComplement: Boolean(isComplement),
      y: yNorm,
      radius: ringRadius,
      bornSec: nowSec,
    };

    const connectCount = Math.min(this._activeNotes.length, 4);
    for (let i = this._activeNotes.length - 1; i >= this._activeNotes.length - connectCount; i--) {
      const prev = this._activeNotes[i];
      if (!prev || (prev.pc === newNote.pc && Math.abs(prev.y - newNote.y) < 0.08)) continue;
      if (nowSec - prev.bornSec > 1.15) continue;
      this._arcs.push({
        fromPc: prev.pc,
        fromY: prev.y,
        fromR: prev.radius,
        toPc: newNote.pc,
        toY: newNote.y,
        toR: newNote.radius,
        bornSec: nowSec,
        bow: 0.28 + vel * 0.24 + (i % 2 === 0 ? 0.14 : -0.1),
        isComplement: Boolean(isComplement || prev.isComplement),
      });
    }

    this._activeNotes.push(newNote);
    if (this._activeNotes.length > 20) this._activeNotes.shift();
    if (this._arcs.length > 32) this._arcs.splice(0, this._arcs.length - 32);
  }

  getActivePitchNames() {
    this._pruneExpired(this._nowSec());
    const seen = new Set();
    const out = [];
    for (let i = this._activeNotes.length - 1; i >= 0; i--) {
      const pc = this._activeNotes[i].pc;
      if (!seen.has(pc)) {
        seen.add(pc);
        out.push(NOTE_NAMES[pc]);
      }
    }
    return out;
  }

  _handlePointerDown(e) {
    this._dragging = true;
    this._lastPtrX = e.clientX;
    this._lastPtrY = e.clientY;
    this._velYaw = 0;
    this._velPitch = 0;
    this._lastInteractMs = nowPerfMs();
    if (this.canvas) this.canvas.style.cursor = 'grabbing';
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failure
    }
  }

  _handlePointerMove(e) {
    if (!this._dragging) return;
    const dx = e.clientX - this._lastPtrX;
    const dy = e.clientY - this._lastPtrY;
    this._lastPtrX = e.clientX;
    this._lastPtrY = e.clientY;

    const s = 0.007;
    this._yaw += dx * s;
    this._pitch = clamp(this._pitch + dy * s, -1.25, 1.25);
    this._velYaw = dx * s;
    this._velPitch = dy * s;
    this._lastInteractMs = nowPerfMs();
  }

  _handlePointerUp(e) {
    this._dragging = false;
    if (this.canvas) this.canvas.style.cursor = 'grab';
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release failure
    }
  }

  start() {
    if (this._destroyed || this._running || typeof requestAnimationFrame === 'undefined') return;
    this._running = true;
    this.resize();
    this._lastFrameMs = nowPerfMs();
    this._render(this._lastFrameMs * 0.001);
    this._rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    this._running = false;
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _frame(nowMs) {
    this._rafId = null;
    if (this._destroyed || !this._running) return;

    const dt = clamp((nowMs - this._lastFrameMs) / 1000, 0.001, 0.08);
    this._lastFrameMs = nowMs;

    if (this.getMode) {
      try {
        const externalMode = this.getMode();
        if (externalMode === 'chromatic' || externalMode === 'fifths') {
          this._mode = externalMode;
        }
      } catch {
        // Ignore
      }
    }

    const angleK = 1 - Math.exp(-dt * 10);
    for (let pc = 0; pc < 12; pc++) {
      const target = this._targetAngleForPitchClass(pc, this._mode);
      this._pcAngles[pc] += shortestAngleDiff(this._pcAngles[pc], target) * angleK;
      this._pcEnergy[pc] *= Math.exp(-dt * 2.1);
      if (this._pcEnergy[pc] < 0.01) this._pcEnergy[pc] = 0;
      this._pcComplement[pc] *= Math.exp(-dt * 1.9);
      if (this._pcComplement[pc] < 0.01) this._pcComplement[pc] = 0;
    }

    if (!this._dragging) {
      const damp = Math.pow(0.92, dt * 60);
      this._yaw += this._velYaw * (dt * 60);
      this._pitch = clamp(this._pitch + this._velPitch * (dt * 60), -1.25, 1.25);
      this._velYaw *= damp;
      this._velPitch *= damp;
      if (nowMs - this._lastInteractMs > 1800) {
        this._yaw += dt * 0.14;
      }
    }

    this._render(nowMs * 0.001);

    if (this._running && !this._destroyed && typeof requestAnimationFrame !== 'undefined') {
      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  _pcWorld(pc, radius, y) {
    const a = this._pcAngles[pc];
    return {
      x: Math.cos(a) * radius,
      y,
      z: Math.sin(a) * radius,
    };
  }

  _render(nowSec) {
    const ctx = this.ctx;
    const w = this._width;
    const h = this._height;
    if (!ctx || w <= 0 || h <= 0) return;

    this._pruneExpired(nowSec);

    ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.51;
    const minDim = Math.min(w, h);
    // Balanced scale so outer labels stay crisp inside compact cube strips (~200px tall), squares (~580x580), and wide mode
    const fovScale = minDim * 1.26;
    const camDist = 3.75;

    // Deep midnight-navy blueprint backdrop
    const bgGrad = ctx.createRadialGradient(cx, cy, minDim * 0.05, cx, cy, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, BG_PANEL);
    bgGrad.addColorStop(0.62, BG_VOID);
    bgGrad.addColorStop(1, BG_RECESS);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    drawDraftingCorners(ctx, w, h, 10, 7, hexToRgba(ICE_WHITE, 0.24));

    // Faint horizon & vertical crosshair axes
    ctx.save();
    ctx.strokeStyle = hexToRgba(ICE_WHITE, 0.09);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(14, cy);
    ctx.lineTo(w - 14, cy);
    ctx.moveTo(cx, 14);
    ctx.lineTo(cx, h - 14);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const proj = (x, y, z, out) => {
      rotateYX(x, y, z, this._yaw, this._pitch, this._tmpRot);
      return project3D(this._tmpRot, cx, cy, fovScale, camDist, out);
    };

    // Wireframe latitude rings
    const latitudes = [-0.65, -0.35, 0.35, 0.65];
    ctx.save();
    for (let li = 0; li < latitudes.length; li++) {
      const y = latitudes[li];
      const r = Math.sqrt(Math.max(0.05, 1 - y * y));
      const segs = 48;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const p = proj(Math.cos(a) * r, y, Math.sin(a) * r, this._tmpProj);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = hexToRgba(ICE_WHITE, Math.abs(y) > 0.5 ? 0.09 : 0.14);
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }

    // 6 meridian great circles
    for (let m = 0; m < 6; m++) {
      const az = (m / 6) * Math.PI;
      const cosA = Math.cos(az);
      const sinA = Math.sin(az);
      const segs = 44;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const phi = (i / segs) * Math.PI * 2;
        const rad = Math.cos(phi);
        const y = Math.sin(phi);
        const p = proj(rad * cosA, y, rad * sinA, this._tmpProj);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = hexToRgba(ICE_WHITE, 0.11);
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }

    // Vertical octave axis with tick markers
    const axisTop = proj(0, 1.15, 0, { x: 0, y: 0, z: 0, scale: 1 });
    const axisBot = proj(0, -1.15, 0, { x: 0, y: 0, z: 0, scale: 1 });
    ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, 0.34);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(axisBot.x, axisBot.y);
    ctx.lineTo(axisTop.x, axisTop.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const octTicks = [-0.72, -0.36, 0, 0.36, 0.72];
    for (let i = 0; i < octTicks.length; i++) {
      const ty = octTicks[i];
      const pL = proj(-0.06, ty, 0, this._tmpProj);
      const pR = proj(0.06, ty, 0, this._tmpProj2);
      ctx.strokeStyle = i === 2 ? hexToRgba(ACCENT_YELLOW, 0.58) : hexToRgba(ICE_WHITE, 0.28);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pL.x, pL.y);
      ctx.lineTo(pR.x, pR.y);
      ctx.stroke();
    }

    // Equatorial 12-pitch-class ring
    const eqSegs = 72;
    ctx.beginPath();
    for (let i = 0; i <= eqSegs; i++) {
      const a = (i / eqSegs) * Math.PI * 2;
      const p = proj(Math.cos(a), 0, Math.sin(a), this._tmpProj);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = hexToRgba(ICE_WHITE, 0.56);
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // 36 fine radial subdivision ticks around equator
    ctx.strokeStyle = hexToRgba(ICE_WHITE, 0.24);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const innerR = i % 3 === 0 ? 0.91 : 0.96;
      const outerR = i % 3 === 0 ? 1.07 : 1.02;
      const p0 = proj(Math.cos(a) * innerR, 0, Math.sin(a) * innerR, this._tmpProj);
      const p1 = proj(Math.cos(a) * outerR, 0, Math.sin(a) * outerR, this._tmpProj2);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
    }
    ctx.stroke();
    ctx.restore();

    // Active harmonic polygon connecting energized pitch classes
    const activeSet = [];
    for (let pc = 0; pc < 12; pc++) {
      if (this._pcEnergy[pc] > 0.12) activeSet.push(pc);
    }
    if (activeSet.length >= 2) {
      activeSet.sort((a, b) => this._pcAngles[a] - this._pcAngles[b]);
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < activeSet.length; i++) {
        const wp = this._pcWorld(activeSet[i], 1.0, 0);
        const sp = proj(wp.x, wp.y, wp.z, this._tmpProj);
        if (i === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      if (activeSet.length >= 3) ctx.closePath();
      ctx.fillStyle = hexToRgba(ACCENT_YELLOW, 0.08);
      ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, 0.46);
      ctx.lineWidth = 1.1;
      if (activeSet.length >= 3) ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Glowing curved 3D quadratic Bézier orbital arcs (pale phosphor yellow; dashed for complements)
    ctx.save();
    for (let i = 0; i < this._arcs.length; i++) {
      const arc = this._arcs[i];
      const age = nowSec - arc.bornSec;
      const life = clamp(1 - age / this._decaySec, 0, 1);
      if (life <= 0) continue;

      const wA = this._pcWorld(arc.fromPc, arc.fromR, arc.fromY);
      const wB = this._pcWorld(arc.toPc, arc.toR, arc.toY);

      const mx = (wA.x + wB.x) * 0.5;
      const my = (wA.y + wB.y) * 0.5;
      const mz = (wA.z + wB.z) * 0.5;
      const mLen = Math.hypot(mx, my, mz) || 0.2;
      const cx3 = (mx / mLen) * (mLen + arc.bow);
      const cy3 = my + arc.bow * 0.42;
      const cz3 = (mz / mLen) * (mLen + arc.bow);

      const pA = proj(wA.x, wA.y, wA.z, this._tmpProj);
      const pC = proj(cx3, cy3, cz3, this._tmpProj2);
      const pB = proj(wB.x, wB.y, wB.z, this._tmpProj3);

      const alpha = life * life * (arc.isComplement ? 0.72 : 0.88);
      ctx.strokeStyle = hexToRgba(arc.isComplement ? ICE_WHITE : ACCENT_YELLOW, alpha);
      ctx.lineWidth = 1.05 + life * 1.45;
      ctx.shadowColor = ACCENT_YELLOW;
      ctx.shadowBlur = 7 * life;
      ctx.setLineDash(arc.isComplement ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.quadraticCurveTo(pC.x, pC.y, pB.x, pB.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    ctx.restore();

    // Active 3D note nodes with vertical drop lines to equatorial ring
    for (let i = 0; i < this._activeNotes.length; i++) {
      const n = this._activeNotes[i];
      const life = clamp(1 - (nowSec - n.bornSec) / this._decaySec, 0, 1);
      if (life <= 0) continue;

      const wNode = this._pcWorld(n.pc, n.radius, n.y);
      const wEq = this._pcWorld(n.pc, 1.0, 0);
      const pNode = proj(wNode.x, wNode.y, wNode.z, this._tmpProj);
      const pEq = proj(wEq.x, wEq.y, wEq.z, this._tmpProj2);

      ctx.strokeStyle = hexToRgba(ICE_WHITE, life * 0.34);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(pEq.x, pEq.y);
      ctx.lineTo(pNode.x, pNode.y);
      ctx.stroke();

      const rCore = 2.4 + n.vel * 2.8 * life;
      ctx.fillStyle = hexToRgba(ACCENT_YELLOW, life * 0.24);
      ctx.beginPath();
      ctx.arc(pNode.x, pNode.y, rCore * 2.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = hexToRgba(n.isComplement ? ICE_WHITE : ACCENT_YELLOW, clamp(life * 1.1, 0, 1));
      ctx.beginPath();
      ctx.arc(pNode.x, pNode.y, rCore, 0, Math.PI * 2);
      ctx.fill();

      if (n.isComplement) {
        ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, clamp(life, 0, 1));
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pNode.x, pNode.y, rCore + 2.2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 12 Pitch-Class equatorial nodes & labels sorted back-to-front
    const nodes = [];
    for (let pc = 0; pc < 12; pc++) {
      const wp = this._pcWorld(pc, 1.0, 0);
      const sp = proj(wp.x, wp.y, wp.z, { x: 0, y: 0, z: 0, scale: 1 });
      const lp = proj(wp.x * 1.16, 0, wp.z * 1.16, { x: 0, y: 0, z: 0, scale: 1 });
      nodes.push({ pc, sp, lp, energy: this._pcEnergy[pc], comp: this._pcComplement[pc] });
    }
    nodes.sort((a, b) => a.sp.z - b.sp.z);

    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      const depthAlpha = clamp(0.42 + (nd.sp.z + 1) * 0.3, 0.32, 0.96);
      const e = clamp(nd.energy, 0, 1);
      const r = (minDim < 240 ? 2.6 : 3.2) + e * 3.4;

      if (e > 0.04) {
        const haloR = r + (1 - e) * 13 + 4;
        ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, e * 0.56);
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.arc(nd.sp.x, nd.sp.y, haloR, 0, Math.PI * 2);
        ctx.stroke();

        if (nd.comp > 0.08) {
          ctx.strokeStyle = hexToRgba(ICE_WHITE, nd.comp * 0.62);
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.arc(nd.sp.x, nd.sp.y, haloR + 4.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      ctx.fillStyle = e > 0.15 ? hexToRgba(ACCENT_YELLOW, 0.98) : hexToRgba(ICE_WHITE, depthAlpha);
      ctx.beginPath();
      ctx.arc(nd.sp.x, nd.sp.y, r, 0, Math.PI * 2);
      ctx.fill();

      const baseFont = minDim < 240 ? 8.8 : 10.2;
      const fontSize = Math.round(clamp(baseFont + (nd.sp.z + 1) * 1.15, 8.5, 12.5));
      ctx.font = `${e > 0.2 ? '700' : '500'} ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = e > 0.2 ? hexToRgba(ACCENT_YELLOW, 0.98) : hexToRgba(ICE_WHITE, clamp(depthAlpha * 0.88, 0.36, 0.94));
      ctx.direction = 'ltr';
      ctx.fillText(NOTE_NAMES[nd.pc], nd.lp.x, nd.lp.y);
    }
  }

  destroy() {
    this._destroyed = true;
    this.stop();
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointercancel', this._onPointerUp);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
    }
  }
}

// ============================================================================
// 2. DnaHelix3D — Face 4 (DNA 3D)
// High-density monochrome blueprint point-cloud double-helix with 5 camera
// flight modes, live audio modulation, phosphor-yellow pulses & 45° callouts
// ============================================================================

export class DnaHelix3D {
  constructor({ canvas = null, state = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    this.state = state || {};

    this._width = 0;
    this._height = 0;
    this._dpr = 1;

    this._cameraMode = CAMERA_MODES.includes(state?.dna3d?.cameraMode) ? state.dna3d.cameraMode : 'molecule';
    this._modeWeights = Object.fromEntries(CAMERA_MODES.map((m) => [m, m === this._cameraMode ? 1 : 0]));

    this._orbitYaw = 0.28;
    this._orbitPitch = 0.24;
    this._velYaw = 0;
    this._velPitch = 0;
    this._dragging = false;
    this._lastPtrX = 0;
    this._lastPtrY = 0;
    this._lastInteractMs = 0;

    this._audioRms = 0;
    this._waveform = new Float32Array(64);

    this._numRungs = 42;
    this._helixHeight = 3.15;
    this._helixRadius = 0.56;
    this._twists = 3.2;
    this._buildPointCloud();

    this._rungEnergy = new Float32Array(this._numRungs);
    this._trackEnergy = new Float32Array(8);
    this._pulses = [];
    this._callouts = [];
    this._calloutSeq = 0;

    this._running = false;
    this._destroyed = false;
    this._rafId = null;
    this._lastFrameMs = 0;

    this._tmpRot = { x: 0, y: 0, z: 0 };
    this._tmpProj = { x: 0, y: 0, z: 0, scale: 1 };

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onResize = () => this.resize();
    this._tick = this._frame.bind(this);

    if (this.canvas) {
      this.canvas.style.touchAction = 'none';
      this.canvas.style.cursor = 'grab';
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerup', this._onPointerUp);
      this.canvas.addEventListener('pointercancel', this._onPointerUp);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize);
    }

    this.resize();
  }

  _buildPointCloud() {
    const rng = mulberry32(0x51a7a1ef);
    this._particles = [];

    // 1. Backbone sugar-phosphate ribbon clouds (2 strands x 240 particles = 480)
    for (let strand = 0; strand < 2; strand++) {
      for (let i = 0; i < 240; i++) {
        const u = i / 239;
        const spreadR = (rng() - 0.5) * 0.11;
        const spreadY = (rng() - 0.5) * 0.055;
        const spreadA = (rng() - 0.5) * 0.18;
        this._particles.push({
          kind: 'backbone',
          strand,
          u,
          spreadR,
          spreadY,
          spreadA,
          size: 0.9 + rng() * 1.4,
          alpha: 0.3 + rng() * 0.5,
          phase: rng() * Math.PI * 2,
          rank: rng(),
        });
      }
    }

    // 2. Hydrogen-bond base-pair rung particles (42 rungs x 6 particles = 252)
    for (let r = 0; r < this._numRungs; r++) {
      const u = r / Math.max(1, this._numRungs - 1);
      for (let k = 0; k < 6; k++) {
        const t = (k + 0.5) / 6;
        this._particles.push({
          kind: 'rung',
          rungIndex: r,
          u,
          t,
          size: 0.95 + rng() * 1.05,
          alpha: 0.36 + rng() * 0.4,
          phase: rng() * Math.PI * 2,
          rank: rng() * 0.85,
        });
      }
    }

    // 3. Ambient deep-space blueprint dust (260 particles)
    for (let i = 0; i < 260; i++) {
      const radius = 0.85 + rng() * 2.4;
      const angle = rng() * Math.PI * 2;
      const height = (rng() - 0.5) * 4.4;
      this._particles.push({
        kind: 'dust',
        radius,
        angle,
        height,
        speed: 0.05 + rng() * 0.16,
        size: 0.65 + rng() * 1.3,
        alpha: 0.08 + rng() * 0.3,
        phase: rng() * Math.PI * 2,
        tintYellow: rng() > 0.88,
        rank: rng(),
      });
    }

    this._defaultSeqBases = Array.from({ length: this._numRungs }, (_, i) => BASE_KEYS[(i * 7 + (i % 3) * 5) % 4]);
  }

  _getBaseForRung(rungIndex) {
    const tracks = this.state?.tracks;
    const selectedId = this.state?.selectedTrackId ?? 0;
    const track = Array.isArray(tracks) ? tracks[selectedId] || tracks.find((t) => t?.sequence?.length > 0) : null;
    const seq = track?.sequence;
    if (typeof seq === 'string' && seq.length > 0) {
      const pos = Math.floor((rungIndex / this._numRungs) * seq.length) % seq.length;
      const b = seq[pos];
      if (b === 'A' || b === 'C' || b === 'G' || b === 'T') return b;
    }
    return this._defaultSeqBases[rungIndex % this._defaultSeqBases.length];
  }

  _getActiveVoices() {
    const tracks = this.state?.tracks;
    if (!Array.isArray(tracks) || tracks.length === 0) {
      return [0, 1, 2, 3].map((id) => ({ id, shade: TRACK_COLORS[id], gene: `GENE_${id + 1}` }));
    }
    const enabled = tracks.filter((t) => t && t.enabled);
    const chosen = enabled.length > 0 ? enabled.slice(0, 8) : tracks.slice(0, 4);
    return chosen.map((t, i) => ({
      id: Number.isFinite(t.id) ? t.id : i,
      // Strict monochrome ice-white gradation per voice slot
      shade: TRACK_COLORS[i % TRACK_COLORS.length],
      gene: t.gene || `TRK ${i + 1}`,
    }));
  }

  setCameraMode(mode) {
    if (CAMERA_MODES.includes(mode)) {
      this._cameraMode = mode;
      if (this.state?.dna3d) {
        this.state.dna3d.cameraMode = mode;
      }
    }
  }

  setAudioEnergy(rms = 0, waveformArray = null) {
    const safeRms = Number.isFinite(Number(rms)) ? clamp(Number(rms), 0, 1.5) : 0;
    const alpha = safeRms > this._audioRms ? 0.45 : 0.14;
    this._audioRms = lerp(this._audioRms, safeRms, alpha);

    if (waveformArray && typeof waveformArray.length === 'number' && waveformArray.length > 0) {
      const srcLen = waveformArray.length;
      const dstLen = this._waveform.length;
      for (let i = 0; i < dstLen; i++) {
        const srcIdx = Math.floor((i / dstLen) * srcLen);
        const sample = Number(waveformArray[srcIdx]) || 0;
        this._waveform[i] = lerp(this._waveform[i], clamp(sample, -1, 1), 0.38);
      }
    }
  }

  triggerNote(ev = {}) {
    if (this._destroyed) return;
    const nowSec = this._nowSec();

    const trackId = ((Math.floor(Number(ev.trackId) || 0) % 8) + 8) % 8;
    const vel = clamp((Number(ev.velocity) || 90) / 127, 0.2, 1);

    const loopStart = Number(ev.loopStart) || 0;
    const loopEnd = Number(ev.loopEnd) || 0;
    const playhead = Number(ev.playheadBase) || 0;
    let rungIdx = 0;
    if (loopEnd > loopStart) {
      const norm = clamp((playhead - loopStart) / (loopEnd - loopStart), 0, 0.999);
      rungIdx = Math.floor(norm * this._numRungs);
    } else {
      rungIdx = ((Math.floor(playhead / 3) % this._numRungs) + this._numRungs) % this._numRungs;
    }

    // Ignite target rung + subtle bleed to adjacent codon triplet rungs in pale phosphor yellow
    this._rungEnergy[rungIdx] = 1.0;
    if (rungIdx > 0) {
      this._rungEnergy[rungIdx - 1] = Math.max(this._rungEnergy[rungIdx - 1], 0.45);
    }
    if (rungIdx < this._numRungs - 1) {
      this._rungEnergy[rungIdx + 1] = Math.max(this._rungEnergy[rungIdx + 1], 0.45);
    }

    this._trackEnergy[trackId] = Math.max(this._trackEnergy[trackId], 0.75 + vel * 0.35);

    this._pulses.push({
      rungIdx,
      trackId,
      bornSec: nowSec,
      durationSec: 1.05,
    });
    if (this._pulses.length > 14) this._pulses.shift();

    const { codon, digits, dec } = codonBase4String(ev.codon, this.state?.algo?.baseMap);
    const freqHz = Number.isFinite(Number(ev.freqHz)) ? Number(ev.freqHz) : 440;
    const midiCh = Number.isFinite(Number(ev.midiChannel)) ? Number(ev.midiChannel) : trackId + 1;
    const entry = {
      id: ++this._calloutSeq,
      trackId,
      rungIdx,
      gene: String(ev.gene || `TRK_${trackId + 1}`),
      codon,
      digits,
      dec: Number.isFinite(Number(ev.dec)) ? Number(ev.dec) : dec,
      aa: ev.aa ? String(ev.aa) : '',
      noteName: String(ev.noteName || '-'),
      freqHz,
      velocity: Math.round(Number(ev.velocity) || 0),
      midiChannel: midiCh,
      bornSec: nowSec,
      durationSec: 2.35,
    };

    const existingIdx = this._callouts.findIndex((c) => c.trackId === trackId);
    if (existingIdx >= 0) {
      this._callouts[existingIdx] = entry;
    } else {
      this._callouts.push(entry);
      if (this._callouts.length > 4) {
        this._callouts.shift();
      }
    }
  }

  _nowSec() {
    return nowPerfMs() * 0.001;
  }

  resize() {
    if (this._destroyed || !this.canvas || !this.ctx || typeof this.canvas.getBoundingClientRect !== 'function') return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(0, Math.floor(rect.width || 0));
    const h = Math.max(0, Math.floor(rect.height || 0));
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    this._width = w;
    this._height = h;
    this._dpr = dpr;
    if (w === 0 || h === 0) return;
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    if (this.canvas.width !== tw || this.canvas.height !== th) {
      this.canvas.width = tw;
      this.canvas.height = th;
    }
  }

  _handlePointerDown(e) {
    this._dragging = true;
    this._lastPtrX = e.clientX;
    this._lastPtrY = e.clientY;
    this._velYaw = 0;
    this._velPitch = 0;
    this._lastInteractMs = nowPerfMs();
    if (this.canvas) this.canvas.style.cursor = 'grabbing';
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  }

  _handlePointerMove(e) {
    if (!this._dragging) return;
    const dx = e.clientX - this._lastPtrX;
    const dy = e.clientY - this._lastPtrY;
    this._lastPtrX = e.clientX;
    this._lastPtrY = e.clientY;

    const s = 0.0068;
    this._orbitYaw += dx * s;
    this._orbitPitch = clamp(this._orbitPitch + dy * s, -1.25, 1.25);
    this._velYaw = dx * s;
    this._velPitch = dy * s;
    this._lastInteractMs = nowPerfMs();
  }

  _handlePointerUp(e) {
    this._dragging = false;
    if (this.canvas) this.canvas.style.cursor = 'grab';
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  }

  start() {
    if (this._destroyed || this._running || typeof requestAnimationFrame === 'undefined') return;
    this._running = true;
    this.resize();
    this._lastFrameMs = nowPerfMs();
    this._render(this._lastFrameMs * 0.001);
    this._rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    this._running = false;
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _frame(nowMs) {
    this._rafId = null;
    if (this._destroyed || !this._running) return;

    const dt = clamp((nowMs - this._lastFrameMs) / 1000, 0.001, 0.08);
    this._lastFrameMs = nowMs;

    const stateMode = this.state?.dna3d?.cameraMode;
    if (CAMERA_MODES.includes(stateMode)) {
      this._cameraMode = stateMode;
    }

    const mk = 1 - Math.exp(-dt * 4.5);
    for (let i = 0; i < CAMERA_MODES.length; i++) {
      const m = CAMERA_MODES[i];
      this._modeWeights[m] = lerp(this._modeWeights[m], m === this._cameraMode ? 1 : 0, mk);
    }

    const rungDecay = Math.exp(-dt * 2.2);
    for (let i = 0; i < this._numRungs; i++) {
      this._rungEnergy[i] *= rungDecay;
      if (this._rungEnergy[i] < 0.01) this._rungEnergy[i] = 0;
    }
    const trkDecay = Math.exp(-dt * 2.8);
    for (let i = 0; i < 8; i++) {
      this._trackEnergy[i] *= trkDecay;
      if (this._trackEnergy[i] < 0.01) this._trackEnergy[i] = 0;
    }

    this._audioRms *= Math.exp(-dt * 2.5);

    const autoRotate = this.state?.dna3d?.autoRotate !== false;
    if (!this._dragging) {
      const damp = Math.pow(0.92, dt * 60);
      this._orbitYaw += this._velYaw * (dt * 60);
      this._orbitPitch = clamp(this._orbitPitch + this._velPitch * (dt * 60), -1.25, 1.25);
      this._velYaw *= damp;
      this._velPitch *= damp;
      if (autoRotate && nowMs - this._lastInteractMs > 1600) {
        this._orbitYaw += dt * 0.22;
      }
    }

    this._render(nowMs * 0.001);

    if (this._running && !this._destroyed && typeof requestAnimationFrame !== 'undefined') {
      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  _waveDisplacement(u, timeSec) {
    const idx = clamp(Math.floor(u * (this._waveform.length - 1)), 0, this._waveform.length - 1);
    const waveSample = this._waveform[idx] || 0;
    return Math.sin(u * Math.PI * 3.5 - timeSec * 2.1) * (0.14 + this._audioRms * 0.36) + waveSample * 0.42;
  }

  _helixPoint(u, strand, radialOffset, timeSec, out) {
    const wm = this._modeWeights;
    const waveDisp = this._waveDisplacement(u, timeSec);
    const breathe = 1 + this._audioRms * 0.22 + Math.sin(timeSec * 1.4 + u * 5.0) * 0.03;

    const angle = u * Math.PI * 2 * this._twists + strand * Math.PI + timeSec * 0.32;
    const r = (this._helixRadius + radialOffset) * breathe;

    const molX = Math.cos(angle) * r;
    const molY = (u - 0.5) * this._helixHeight;
    const molZ = Math.sin(angle) * r;

    // Horizontal sinusoidal wave ribbon
    const aspect = this._height > 0 ? this._width / this._height : 1;
    const waveSpan = aspect < 1.15 ? 3.5 : 4.4;
    const waveX = (u - 0.5) * waveSpan;
    const waveY = Math.sin(angle) * r * 0.92 + waveDisp * 0.9;
    const waveZ = Math.cos(angle) * r * 0.7;

    // Axial Z tunnel (harmony mode)
    const tunR = r * (0.95 + (1 - u) * 0.85);
    const harmX = Math.cos(angle + timeSec * 0.12) * tunR;
    const harmY = Math.sin(angle + timeSec * 0.12) * tunR;
    const harmZ = (u - 0.5) * 4.2;

    const nonVoice = wm.molecule + wm.wave + wm.harmony + wm.space;
    const sInv = nonVoice > 0.001 ? 1 / nonVoice : 1;
    const wMol = (wm.molecule + wm.space * 0.95) * sInv;
    const wWave = wm.wave * sInv;
    const wHarm = wm.harmony * sInv;

    out.x = molX * wMol + waveX * wWave + harmX * wHarm;
    out.y = molY * wMol + waveY * wWave + harmY * wHarm;
    out.z = molZ * wMol + waveZ * wWave + harmZ * wHarm;
    return out;
  }

  _cameraParams(timeSec) {
    const wm = this._modeWeights;
    const aspect = this._height > 0 ? this._width / this._height : 1;
    const sqPull = aspect < 1.15 ? 0.5 : 0;

    const molYaw = this._orbitYaw;
    const molPitch = this._orbitPitch;
    const molRoll = -0.22;
    const molDist = 4.6 + sqPull * 0.2;

    const waveYaw = this._orbitYaw * 0.18;
    const wavePitch = this._orbitPitch * 0.22;
    const waveRoll = 0.0;
    const waveDist = 4.95 + sqPull * 0.95;

    const voicesYaw = this._orbitYaw * 0.25;
    const voicesPitch = 0.16 + this._orbitPitch * 0.25;
    const voicesRoll = 0.0;
    const voicesDist = 5.1 + sqPull * 0.65;

    const harmYaw = Math.sin(timeSec * 0.25) * 0.16 + this._orbitYaw * 0.12;
    const harmPitch = Math.cos(timeSec * 0.22) * 0.12 + this._orbitPitch * 0.12;
    const harmRoll = timeSec * 0.09;
    const harmDist = 3.6 + sqPull * 0.25;

    const spaceYaw = this._orbitYaw * 0.45 + Math.sin(timeSec * 0.28) * 0.62;
    const spacePitch = 0.34 + Math.cos(timeSec * 0.21) * 0.44 + this._orbitPitch * 0.3;
    const spaceRoll = Math.sin(timeSec * 0.17) * 0.35;
    const spaceDist = 3.05 + Math.sin(timeSec * 0.33) * 0.4 + sqPull * 0.25;

    const yaw = molYaw * wm.molecule + waveYaw * wm.wave + voicesYaw * wm.voices + harmYaw * wm.harmony + spaceYaw * wm.space;
    const pitch = molPitch * wm.molecule + wavePitch * wm.wave + voicesPitch * wm.voices + harmPitch * wm.harmony + spacePitch * wm.space;
    const roll = molRoll * wm.molecule + waveRoll * wm.wave + voicesRoll * wm.voices + harmRoll * wm.harmony + spaceRoll * wm.space;
    const dist = molDist * wm.molecule + waveDist * wm.wave + voicesDist * wm.voices + harmDist * wm.harmony + spaceDist * wm.space;

    const driftX = wm.space * Math.sin(timeSec * 0.41) * 0.24;
    const driftY = wm.space * Math.cos(timeSec * 0.35) * 0.18;

    return { yaw, pitch, roll, dist, driftX, driftY };
  }

  _render(timeSec) {
    const ctx = this.ctx;
    const w = this._width;
    const h = this._height;
    if (!ctx || w <= 0 || h <= 0) return;

    this._pulses = this._pulses.filter((p) => timeSec - p.bornSec < p.durationSec);
    this._callouts = this._callouts.filter((c) => timeSec - c.bornSec < c.durationSec);

    ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.51;
    const minDim = Math.min(w, h);
    const fovScale = minDim * 1.44;
    const cam = this._cameraParams(timeSec);
    const density = clamp(Number(this.state?.dna3d?.particleDensity) || 1.0, 0.4, 1.45);
    const rankCutoff = clamp((density - 0.15) / 1.15, 0.28, 1.0);

    // Midnight-navy blueprint radial gradient backdrop (strict 3-color navy family)
    const bgGrad = ctx.createRadialGradient(cx, cy, minDim * 0.05, cx, cy, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, BG_PANEL);
    bgGrad.addColorStop(0.56, BG_VOID);
    bgGrad.addColorStop(1, BG_RECESS);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    drawDraftingCorners(ctx, w, h, 16, 9, hexToRgba(ICE_WHITE, 0.28));

    const proj = (x, y, z, out) => {
      rotateYXTilt(x - cam.driftX, y - cam.driftY, z, cam.yaw, cam.pitch, cam.roll, this._tmpRot);
      return project3D(this._tmpRot, cx, cy, fovScale, cam.dist, out);
    };

    const wm = this._modeWeights;

    // Surrounding architectural coordinate rings (ice-white + subtle yellow accents in harmony mode)
    const ringCount = wm.harmony > 0.25 ? 7 : 4;
    ctx.save();
    for (let ri = 0; ri < ringCount; ri++) {
      const frac = ri / Math.max(1, ringCount - 1);
      const isHarm = wm.harmony > 0.35;
      const ringRadius = isHarm ? 0.92 + frac * 0.95 : 1.15 + Math.sin(frac * Math.PI) * 0.15;
      const ringY = isHarm ? 0 : (frac - 0.5) * 2.55;
      const ringZ = isHarm ? (frac - 0.5) * 3.8 : 0;

      ctx.beginPath();
      const segs = isHarm ? 48 : 56;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2 + (isHarm ? timeSec * 0.08 * (ri % 2 === 0 ? 1 : -1) : 0);
        const px = Math.cos(a) * ringRadius;
        const py = isHarm ? Math.sin(a) * ringRadius : ringY;
        const pz = isHarm ? ringZ : Math.sin(a) * ringRadius;
        const sp = proj(px, py, pz, this._tmpProj);
        if (s === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      const ringAlpha = isHarm ? 0.14 + (1 - frac) * 0.22 : 0.11;
      ctx.strokeStyle = isHarm && ri % 2 === 0
        ? hexToRgba(ACCENT_YELLOW, ringAlpha)
        : hexToRgba(ICE_WHITE, ringAlpha);
      ctx.lineWidth = isHarm ? 0.95 : 0.75;
      ctx.setLineDash(isHarm ? [6, 5] : [3, 6]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    const primaryAlpha = clamp(1 - wm.voices * 0.92, 0, 1);
    const rungScreenAnchors = new Array(this._numRungs);

    if (primaryAlpha > 0.03) {
      const ptA = { x: 0, y: 0, z: 0 };
      const ptB = { x: 0, y: 0, z: 0 };

      // Dual monochrome backbone splines (ice-white + softer blue-white gradation)
      ctx.save();
      for (let strand = 0; strand < 2; strand++) {
        ctx.beginPath();
        const segs = 90;
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const p3 = this._helixPoint(u, strand, 0, timeSec, ptA);
          const sp = proj(p3.x, p3.y, p3.z, this._tmpProj);
          if (i === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.strokeStyle = strand === 0
          ? hexToRgba(ICE_WHITE, primaryAlpha * 0.5)
          : hexToRgba(BASE_COLORS.G, primaryAlpha * 0.34);
        ctx.lineWidth = 1.35;
        ctx.stroke();
      }
      ctx.restore();

      // Base-pair hydrogen-bond rungs (ice-white gradations resting, #F2EC8B when energized)
      const rungData = [];
      for (let r = 0; r < this._numRungs; r++) {
        const u = r / Math.max(1, this._numRungs - 1);
        const wA = this._helixPoint(u, 0, 0, timeSec, { x: 0, y: 0, z: 0 });
        const wB = this._helixPoint(u, 1, 0, timeSec, { x: 0, y: 0, z: 0 });
        const spA = proj(wA.x, wA.y, wA.z, { x: 0, y: 0, z: 0, scale: 1 });
        const spB = proj(wB.x, wB.y, wB.z, { x: 0, y: 0, z: 0, scale: 1 });
        const spMid = proj((wA.x + wB.x) * 0.5, (wA.y + wB.y) * 0.5, (wA.z + wB.z) * 0.5, { x: 0, y: 0, z: 0, scale: 1 });
        rungScreenAnchors[r] = spMid;
        rungData.push({ r, spA, spB, spMid, depth: spMid.z, base: this._getBaseForRung(r), e: this._rungEnergy[r] });
      }
      rungData.sort((a, b) => a.depth - b.depth);

      for (let i = 0; i < rungData.length; i++) {
        const rg = rungData[i];
        const baseCol = BASE_COLORS[rg.base] || ICE_WHITE;
        const active = rg.e > 0.18;
        const col = active ? ACCENT_YELLOW : baseCol;
        const alpha = primaryAlpha * clamp(0.2 + (rg.depth + 1.2) * 0.14 + rg.e * 0.68, 0.14, 0.98);
        ctx.strokeStyle = hexToRgba(col, alpha);
        ctx.lineWidth = 0.95 + rg.e * 2.1;
        if (rg.e > 0.35) {
          ctx.shadowColor = ACCENT_YELLOW;
          ctx.shadowBlur = 10 * rg.e;
        }
        ctx.beginPath();
        ctx.moveTo(rg.spA.x, rg.spA.y);
        ctx.lineTo(rg.spB.x, rg.spB.y);
        ctx.stroke();
        ctx.shadowBlur = 0;

        if (rg.e > 0.12 || rg.r % 3 === 0) {
          ctx.fillStyle = hexToRgba(active ? ACCENT_YELLOW : baseCol, alpha);
          ctx.beginPath();
          ctx.arc(rg.spMid.x, rg.spMid.y, 1.45 + rg.e * 2.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Expanding radial pulse rings along ignited rungs (strictly #F2EC8B)
      ctx.save();
      for (let i = 0; i < this._pulses.length; i++) {
        const pl = this._pulses[i];
        const p = clamp((timeSec - pl.bornSec) / pl.durationSec, 0, 1);
        const anchor = rungScreenAnchors[pl.rungIdx];
        if (!anchor) continue;
        const ringR = 5 + p * (44 + anchor.scale * 0.22);
        ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, (1 - p) * (1 - p) * 0.85 * primaryAlpha);
        ctx.lineWidth = 1.5 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(anchor.x, anchor.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Monochrome point cloud with #F2EC8B ignition highlights
      const drawList = [];
      for (let i = 0; i < this._particles.length; i++) {
        const pt = this._particles[i];
        if (pt.kind !== 'dust' && pt.rank > rankCutoff) continue;
        if (pt.kind === 'dust' && pt.rank > rankCutoff * 0.95) continue;

        let x = 0;
        let y = 0;
        let z = 0;
        let col = ICE_WHITE;
        let alpha = pt.alpha;
        let size = pt.size;

        if (pt.kind === 'backbone') {
          this._helixPoint(pt.u, pt.strand, pt.spreadR, timeSec, ptA);
          x = ptA.x;
          y = ptA.y + pt.spreadY;
          z = ptA.z;
          const rIdx = clamp(Math.floor(pt.u * (this._numRungs - 1)), 0, this._numRungs - 1);
          const re = this._rungEnergy[rIdx];
          col = re > 0.22 ? ACCENT_YELLOW : pt.strand === 0 ? ICE_WHITE : BASE_COLORS.G;
          alpha = primaryAlpha * clamp(pt.alpha + re * 0.45, 0.1, 1);
          size = pt.size + re * 1.4;
        } else if (pt.kind === 'rung') {
          this._helixPoint(pt.u, 0, 0, timeSec, ptA);
          this._helixPoint(pt.u, 1, 0, timeSec, ptB);
          x = lerp(ptA.x, ptB.x, pt.t);
          y = lerp(ptA.y, ptB.y, pt.t);
          z = lerp(ptA.z, ptB.z, pt.t);
          const base = this._getBaseForRung(pt.rungIndex);
          const re = this._rungEnergy[pt.rungIndex];
          col = re > 0.22 ? ACCENT_YELLOW : BASE_COLORS[base] || ICE_WHITE;
          alpha = primaryAlpha * clamp(pt.alpha * 0.8 + re * 0.62, 0.12, 1);
          size = pt.size + re * 1.5;
        } else {
          const da = pt.angle + timeSec * pt.speed * (wm.space > 0.2 ? 0.55 : 0.18);
          x = Math.cos(da) * pt.radius;
          y = pt.height + Math.sin(timeSec * 0.4 + pt.phase) * 0.12;
          z = Math.sin(da) * pt.radius;
          col = pt.tintYellow ? ACCENT_YELLOW : ICE_WHITE;
          const twinkle = 0.6 + 0.4 * Math.sin(timeSec * 1.9 + pt.phase);
          alpha = pt.alpha * twinkle * (0.7 + wm.space * 0.9);
          size = pt.size * (0.9 + wm.space * 0.25);
        }

        const sp = proj(x, y, z, { x: 0, y: 0, z: 0, scale: 1 });
        if (sp.x < -20 || sp.x > w + 20 || sp.y < -20 || sp.y > h + 20) continue;
        drawList.push({ x: sp.x, y: sp.y, z: sp.z, col, alpha, size });
      }

      drawList.sort((a, b) => a.z - b.z);
      for (let i = 0; i < drawList.length; i++) {
        const d = drawList[i];
        const depthFade = clamp(0.45 + (d.z + 2.2) * 0.22, 0.2, 1.0);
        ctx.fillStyle = hexToRgba(d.col, d.alpha * depthFade);
        const sz = Math.max(0.85, d.size * (0.72 + depthFade * 0.44));
        ctx.beginPath();
        ctx.arc(d.x, d.y, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Parallel multi-strand array for 'voices' mode (monochrome ice-white shades, yellow when firing)
    if (wm.voices > 0.04) {
      const voices = this._getActiveVoices();
      const count = voices.length;
      const span = Math.min(3.5, Math.max(1.5, (count - 1) * 0.58));
      const vAlpha = wm.voices;
      const voiceAnchors = new Map();

      ctx.save();
      for (let vi = 0; vi < count; vi++) {
        const v = voices[vi];
        const xBase = count === 1 ? 0 : -span * 0.5 + (vi / (count - 1)) * span;
        const te = this._trackEnergy[v.id] || 0;
        const active = te > 0.22;
        const strandCol = active ? ACCENT_YELLOW : v.shade;
        const sr = 0.14 + te * 0.08 + this._audioRms * 0.04;

        for (let strand = 0; strand < 2; strand++) {
          ctx.beginPath();
          const segs = 42;
          for (let i = 0; i <= segs; i++) {
            const u = i / segs;
            const ang = u * Math.PI * 2 * 2.5 + strand * Math.PI + timeSec * (0.8 + te * 1.4) + vi * 0.9;
            const sx = xBase + Math.cos(ang) * sr;
            const sy = (u - 0.5) * 2.75;
            const sz = Math.sin(ang) * sr;
            const sp = proj(sx, sy, sz, this._tmpProj);
            if (i === 0) ctx.moveTo(sp.x, sp.y);
            else ctx.lineTo(sp.x, sp.y);
          }
          ctx.strokeStyle = hexToRgba(strandCol, vAlpha * clamp(0.42 + te * 0.52, 0.22, 0.98));
          ctx.lineWidth = strand === 0 ? 1.25 + te * 1.15 : 0.9 + te * 0.7;
          if (active) {
            ctx.shadowColor = ACCENT_YELLOW;
            ctx.shadowBlur = 8 * te;
          }
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        const rungs = 12;
        for (let r = 0; r < rungs; r++) {
          const u = r / (rungs - 1);
          const ang = u * Math.PI * 2 * 2.5 + timeSec * (0.8 + te * 1.4) + vi * 0.9;
          const sy = (u - 0.5) * 2.75;
          const p0 = proj(xBase + Math.cos(ang) * sr, sy, Math.sin(ang) * sr, { x: 0, y: 0, z: 0, scale: 1 });
          const p1 = proj(xBase - Math.cos(ang) * sr, sy, -Math.sin(ang) * sr, { x: 0, y: 0, z: 0, scale: 1 });
          ctx.strokeStyle = hexToRgba(strandCol, vAlpha * (0.26 + te * 0.52));
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
          if (r === Math.floor(rungs * 0.5)) {
            voiceAnchors.set(v.id, proj(xBase, 0, 0, { x: 0, y: 0, z: 0, scale: 1 }));
          }
        }

        const lblPos = proj(xBase, -1.62, 0, this._tmpProj);
        ctx.direction = 'ltr';
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = hexToRgba(active ? ACCENT_YELLOW : ICE_WHITE, vAlpha * clamp(0.65 + te * 0.35, 0.38, 1));
        ctx.fillText(String(v.gene).slice(0, 8), lblPos.x, lblPos.y);
      }
      ctx.restore();

      if (wm.voices > 0.5) {
        for (let i = 0; i < this._callouts.length; i++) {
          const c = this._callouts[i];
          const va = voiceAnchors.get(c.trackId);
          if (va) {
            rungScreenAnchors[c.rungIdx] = va;
          }
        }
      }
    }

    const showCallouts = this.state?.dna3d?.showCallouts !== false;
    if (showCallouts && this._callouts.length > 0) {
      this._renderCallouts(ctx, w, h, timeSec, rungScreenAnchors);
    }
  }

  _renderCallouts(ctx, w, h, timeSec, rungAnchors) {
    const compact = w < 680;
    const cardW = compact ? Math.min(164, Math.max(124, w * 0.27)) : Math.min(205, Math.max(156, w * 0.21));
    const cardH = compact ? 48 : 54;
    const marginX = compact ? 12 : 20;
    const minGapY = cardH + 10;
    const topSafe = compact ? 64 : 74;
    const botSafe = Math.max(topSafe + cardH, h - (compact ? 54 : 64));

    const leftItems = [];
    const rightItems = [];

    for (let i = 0; i < this._callouts.length; i++) {
      const c = this._callouts[i];
      const anchor = rungAnchors[c.rungIdx] || { x: w * 0.5, y: h * 0.5 };
      const age = timeSec - c.bornSec;
      const alpha = age > c.durationSec - 0.55
        ? clamp((c.durationSec - age) / 0.55, 0, 1)
        : clamp(age / 0.16, 0, 1);

      const item = { c, ax: clamp(anchor.x, 28, w - 28), ay: clamp(anchor.y, 38, h - 38), alpha, slotY: anchor.y };
      if (anchor.x < w * 0.5) leftItems.push(item);
      else rightItems.push(item);
    }

    while (leftItems.length > 2 && rightItems.length < 2) rightItems.push(leftItems.pop());
    while (rightItems.length > 2 && leftItems.length < 2) leftItems.push(rightItems.pop());

    const staggerSide = (items) => {
      items.sort((a, b) => a.ay - b.ay);
      let cursorY = topSafe;
      for (let i = 0; i < items.length; i++) {
        items[i].slotY = clamp(Math.max(items[i].ay, cursorY), topSafe, botSafe - cardH * 0.5);
        cursorY = items[i].slotY + minGapY;
      }
      if (items.length > 0 && items[items.length - 1].slotY > botSafe - cardH * 0.5) {
        let revY = botSafe - cardH * 0.5;
        for (let i = items.length - 1; i >= 0; i--) {
          items[i].slotY = Math.max(topSafe, Math.min(items[i].slotY, revY));
          revY = items[i].slotY - minGapY;
        }
      }
    };

    staggerSide(leftItems);
    staggerSide(rightItems);

    const drawSide = (items, isLeft) => {
      for (let i = 0; i < items.length; i++) {
        const { c, ax, ay, alpha, slotY } = items[i];
        if (alpha <= 0.02) continue;

        const cardX = isLeft ? marginX : w - marginX - cardW;
        const cardEdgeX = isLeft ? cardX + cardW : cardX;
        const cardY = slotY - cardH * 0.5;

        const dy = slotY - ay;
        const diagDx = Math.abs(dy);
        const dir = isLeft ? -1 : 1;
        let elbowX = ax + dir * diagDx;
        if (isLeft) elbowX = Math.max(cardEdgeX + 6, Math.min(ax - 6, elbowX));
        else elbowX = Math.min(cardEdgeX - 6, Math.max(ax + 6, elbowX));

        ctx.save();
        ctx.strokeStyle = hexToRgba(ACCENT_YELLOW, alpha * 0.88);
        ctx.lineWidth = 1;

        // Anchor diamond crosshair
        ctx.beginPath();
        ctx.moveTo(ax, ay - 4.5);
        ctx.lineTo(ax + 4.5, ay);
        ctx.lineTo(ax, ay + 4.5);
        ctx.lineTo(ax - 4.5, ay);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(BG_VOID, alpha * 0.86);
        ctx.fill();
        ctx.stroke();

        // 1px leader line with 45-degree elbow bend
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(elbowX, slotY);
        ctx.lineTo(cardEdgeX, slotY);
        ctx.stroke();

        // Telemetry label backing plate
        ctx.fillStyle = hexToRgba(BG_PANEL, alpha * 0.88);
        ctx.fillRect(cardX, cardY, cardW, cardH);
        ctx.strokeStyle = hexToRgba(ICE_WHITE, alpha * 0.3);
        ctx.strokeRect(cardX, cardY, cardW, cardH);

        // Pale phosphor yellow side stripe
        ctx.fillStyle = hexToRgba(ACCENT_YELLOW, alpha * 0.96);
        ctx.fillRect(isLeft ? cardX : cardX + cardW - 3, cardY, 3, cardH);

        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const tx = cardX + 8;
        const aaTag = c.aa ? ` ${c.aa}` : '';

        ctx.font = `${compact ? '700 9.5px' : '700 10.5px'} ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
        ctx.fillStyle = hexToRgba(ICE_WHITE, alpha);
        ctx.fillText(`GENE ${c.gene}`, tx, cardY + (compact ? 5 : 6));

        ctx.font = `${compact ? '500 9px' : '500 10px'} ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
        ctx.fillStyle = hexToRgba(ACCENT_YELLOW, alpha * 0.96);
        ctx.fillText(`${c.codon} [${c.digits}=${String(c.dec).padStart(2, '0')}]${aaTag}`, tx, cardY + (compact ? 18 : 20));

        ctx.fillStyle = hexToRgba(ICE_WHITE, alpha * 0.82);
        const hzStr = c.freqHz >= 1000 ? `${c.freqHz.toFixed(0)}Hz` : `${c.freqHz.toFixed(1)}Hz`;
        ctx.fillText(`${c.noteName} ${hzStr} V${String(c.velocity).padStart(3, '0')} C${String(c.midiChannel).padStart(2, '0')}`, tx, cardY + (compact ? 31 : 35));

        ctx.restore();
      }
    };

    drawSide(leftItems, true);
    drawSide(rightItems, false);
  }

  destroy() {
    this._destroyed = true;
    this.stop();
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointercancel', this._onPointerUp);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
    }
  }
}
