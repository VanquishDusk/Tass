// Ink, dust, smoke and comic-book noises.
import * as T from '../../vendor/three.module.js';
import { toon } from './materials.js';
import { TEAM } from './actors.js';

const R = Math.random;
const WORDS = ['BONK', 'POW', 'WHAM', 'OOF', 'THWACK', 'BOP'];

function splatTexture(seed) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fff';
  let s = seed * 991; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.beginPath(); g.arc(64, 64, 26, 0, 7); g.fill();
  for (let i = 0; i < 13; i++) {
    const a = r() * 6.28, d = 20 + r() * 34, q = 3 + r() * 9, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
    g.beginPath(); g.arc(x, y, q, 0, 7); g.fill();
    if (d < 42) { g.lineWidth = q; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.beginPath(); g.moveTo(64, 64); g.lineTo(x, y); g.stroke(); }
  }
  return new T.CanvasTexture(c);
}

function wordTexture(text) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 160; const g = c.getContext('2d');
  g.translate(160, 84); g.rotate(-0.08); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.font = `${text.length > 5 ? 70 : 92}px "Londrina Solid", Impact, sans-serif`;
  g.lineWidth = 22; g.strokeStyle = '#1b2247'; g.strokeText(text, 0, 0); g.fillStyle = '#ffe14a'; g.fillText(text, 0, 0);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

export class Effects {
  constructor(scene) {
    this.scene = scene; this.bits = []; this.shake = 0; this.flash = 0;
    const cap = (this.cap = 700);
    this.mesh = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), toon(), cap);
    this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    this.mesh.frustumCulled = false; this.mesh.count = 0; scene.add(this.mesh);
    const quad = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.splats = [1, 2, 3].map((i) => {
      const m = new T.InstancedMesh(quad, new T.MeshBasicMaterial({ map: splatTexture(i), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 130);
      m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(390).fill(1), 3); m.count = 0; m.frustumCulled = false; m.renderOrder = 2; m.at = 0; scene.add(m); return m;
    });
    this.words = []; this.wordTex = null; this.wordCd = 0;
    this.mark = new T.Mesh(new T.ConeGeometry(0.15, 0.24, 4).rotateX(Math.PI), new T.MeshBasicMaterial({ color: '#ffde3b', transparent: true, depthTest: false })); this.mark.visible = false; this.mark.renderOrder = 8; scene.add(this.mark);
  }

  bit(x, y, z, vx, vy, vz, size, life, color, o = {}) {
    if (this.bits.length >= this.cap) this.bits.shift();
    this.bits.push({ x, y, z, vx, vy, vz, size, life, t: 0, color, g: 14, grow: 0, ...o });
  }

  puff(x, y, z, n, size, color, spread = 1) {
    for (let i = 0; i < n; i++) this.bit(x + (R() - 0.5) * 0.3 * spread, y + R() * 0.15, z + (R() - 0.5) * 0.3 * spread, (R() - 0.5) * 2.4 * spread, R() * 1.4 * spread, (R() - 0.5) * 2.4 * spread, size * (0.6 + R() * 0.7), 0.35 + R() * 0.35, color, { g: -0.6, drag: 4, grow: 0.8 });
  }

  splat(map, x, z, size, color) {
    const y = map.height(x, z); if (y < map.killY && y > map.floor - 1) { if (map.floor < -30) return; }
    const m = this.splats[Math.floor(R() * 3)], e = 0.3;
    const dx = map.height(x + e, z) - map.height(x - e, z), dz = map.height(x, z + e) - map.height(x, z - e);
    if (Math.abs(dx) > 0.7 || Math.abs(dz) > 0.7) return;
    N.set(-dx / (2 * e), 1, -dz / (2 * e)).normalize(); Q.setFromUnitVectors(UP, N); Q2.setFromAxisAngle(UP, R() * 6.28); Q.multiply(Q2);
    M.compose(V.set(x, y + 0.02 + R() * 0.015, z), Q, S.set(size, 1, size));
    m.setMatrixAt(m.at, M); m.setColorAt(m.at, color); m.at = (m.at + 1) % 130; m.count = Math.max(m.count, m.at || 130);
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  }

  word(x, y, z, big, text) {
    if (!this.wordTex) this.wordTex = WORDS.concat('BOOM').map(wordTexture);
    if (this.wordCd > 0 && !text) return;
    this.wordCd = 0.45;
    let w = this.words.find((q) => q.t >= 1);
    if (!w) { if (this.words.length > 9) return; const s = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false })); s.renderOrder = 9; this.scene.add(s); w = { s, t: 1 }; this.words.push(w); }
    w.s.material.map = this.wordTex[text ? WORDS.length : Math.floor(R() * WORDS.length)]; w.s.material.needsUpdate = true; w.t = 0; w.big = big; w.x = x; w.y = y; w.z = z; w.s.visible = true;
  }

  // Turns simulation events into something to look at.
  handle(e, W, dust) {
    const c = e.team >= 0 ? TEAM[e.team] : null;
    if (e.t === 'hit') {
      const n = Math.round(3 + e.power * 6);
      for (let i = 0; i < n; i++) this.bit(e.x, e.y, e.z, e.dx * 4 * R() + (R() - 0.5) * 4, 1 + R() * 4 * e.power + e.dy * 3, e.dz * 4 * R() + (R() - 0.5) * 4, (0.03 + R() * 0.05) * (0.7 + e.power * 0.4), 0.8, c, { ink: R() < 0.35 });
      if (e.power > 0.95) this.word(e.x, e.y + 0.7, e.z, 0.9 + e.power * 0.35);
      if (e.power > 1) this.shake = Math.min(1, this.shake + e.power * 0.12);
    } else if (e.t === 'block') for (let i = 0; i < 6; i++) this.bit(e.x, e.y, e.z, (R() - 0.5) * 6, R() * 4, (R() - 0.5) * 6, 0.025 + R() * 0.03, 0.3, SPARK);
    else if (e.t === 'die') { if (!e.fell) { this.splat(W.map, e.x + (R() - 0.5), e.z + (R() - 0.5), (1.1 + R() * 0.9) * e.s, c); this.puff(e.x, e.y, e.z, 4, 0.1 * e.s, c); } }
    else if (e.t === 'step') { if (e.s > 1.3) { this.puff(e.x, e.y, e.z, 5, 0.12 * e.s, dust); if (e.s > 2) this.shake = Math.min(1, this.shake + 0.07); } else if (R() < 0.12) this.puff(e.x, e.y, e.z, 1, 0.07, dust); }
    else if (e.t === 'thud') this.puff(e.x, e.y, e.z, 5, 0.13 * e.s, dust, 1.3);
    else if (e.t === 'beat') { for (let i = 0; i < 3; i++) this.bit(e.x + (R() - 0.5) * 0.7, e.y + 0.5, e.z + (R() - 0.5) * 0.7, (R() - 0.5) * 1.4, 1.6 + R(), (R() - 0.5) * 1.4, 0.06, 0.6, SPARK, { g: -0.5, drag: 1.5 }); }
    else if (e.t === 'slam') {
      for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.28, v = e.r * (3.2 + R() * 1.4); this.bit(e.x, e.y + 0.12, e.z, Math.cos(a) * v, 0.6 + R() * 1.2, Math.sin(a) * v, 0.1 + R() * 0.1, 0.45 + R() * 0.2, dust, { g: 1, drag: 3.4, grow: 1 }); }
      this.splat(W.map, e.x, e.z, 1.3, SOOT); this.shake = Math.min(1, this.shake + 0.3);
    } else if (e.t === 'sketch') { for (let i = 0; i < 16; i++) { const a = i * 0.8, q = 0.35; this.bit(e.x + Math.cos(a) * q, e.y + i * 0.07, e.z + Math.sin(a) * q, 0, 0.3, 0, 0.045, 0.25 + i * 0.03, i % 3 ? INKY : c, { g: 0 }); } }
    else if (e.t === 'drain') { for (let i = 0; i < 5; i++) { const f = i / 5; this.bit(e.fx + (e.x - e.fx) * f, e.fy + (e.y - e.fy) * f, e.fz + (e.z - e.fz) * f, (e.x - e.fx) * 1.5, 0.8, (e.z - e.fz) * 1.5, 0.045, 0.3, c, { g: 0 }); } }
    else if (e.t === 'plink') this.puff(e.x, e.y, e.z, e.kind === 'cannonball' ? 6 : 1, 0.08, dust);
    else if (e.t === 'fire' && (e.kind === 'ball' || e.kind === 'cannonball')) {
      const k = e.kind === 'ball' ? 1 : 2;
      for (let i = 0; i < 7 * k; i++) { const v = 1 + R() * 5 * k; this.bit(e.x, e.y, e.z, e.dx * v + (R() - 0.5) * 1.5, R(), e.dz * v + (R() - 0.5) * 1.5, (0.09 + R() * 0.1) * k, 0.5 + R() * 0.5, SMOKE, { g: -0.5, drag: 3.5, grow: 1.2 }); }
      this.bit(e.x + e.dx * 0.2, e.y, e.z + e.dz * 0.2, 0, 0, 0, 0.22 * k, 0.07, FIRE, { g: 0 });
      if (k > 1) this.shake = Math.min(1, this.shake + 0.25);
    } else if (e.t === 'boom') {
      for (let i = 0; i < 26; i++) { const a = R() * 6.28, v = 3 + R() * 8; this.bit(e.x, e.y + 0.3, e.z, Math.cos(a) * v, 2 + R() * 8, Math.sin(a) * v, 0.12 + R() * 0.24, 0.5 + R() * 0.7, e.party >= 0 ? (R() < 0.5 ? TEAM[e.party] : R() < 0.6 ? SPARK : WHITEHOT) : R() < 0.35 ? FIRE : R() < 0.5 ? SPARK : SMOKE, { g: 3, drag: 3, grow: 0.8 }); }
      this.bit(e.x, e.y + 0.4, e.z, 0, 0, 0, e.r * 0.4, 0.1, WHITEHOT, { g: 0 }); this.bit(e.x, e.y + 0.4, e.z, 0, 0, 0, e.r * 0.34, 0.2, FIRE, { g: 0, grow: 0.6 });
      this.splat(W.map, e.x, e.z, e.r * (e.party >= 0 ? 0.9 : 1.7), SOOT); if (!(e.party >= 0)) this.word(e.x, e.y + 2.2, e.z, 1.7, 'BOOM'); this.shake = Math.min(1.2, this.shake + (e.party >= 0 ? 0.3 : 0.55));
    } else if (e.t === 'heal') {
      for (let i = 0; i < 12; i++) { const f = i / 12; this.bit(e.fx + (e.x - e.fx) * f, e.fy + (e.y - e.fy) * f + Math.sin(f * 3.14) * 0.5, e.fz + (e.z - e.fz) * f, 0, 0.6, 0, 0.045, 0.3 + f * 0.4, HEAL, { g: -1 }); }
      for (let i = 0; i < 7; i++) this.bit(e.x + (R() - 0.5) * 0.7, e.y - 0.6 + R() * 0.8, e.z + (R() - 0.5) * 0.7, 0, 1 + R(), 0, 0.06, 0.7, HEAL, { g: -1 });
    }
  }

  update(dt, W, camera) {
    this.shake = Math.max(0, this.shake - dt * 2.4); this.wordCd -= dt;
    // Swirl for travelling gusts
    for (const p of W.shots) if (p.kind === 'gust' && dt > 0) for (let i = 0; i < 3; i++) { const a = W.time * 16 + i * 2.1, r = p.S.radius * (0.35 + R() * 0.6), v = Math.hypot(p.vx, p.vz) || 1; this.bit(p.x - (p.vz / v) * Math.cos(a) * r, p.y + Math.sin(a) * r * 0.9, p.z + (p.vx / v) * Math.cos(a) * r, p.vx * 0.35, 0.5, p.vz * 0.35, 0.05 + R() * 0.09, 0.4, WIND, { g: -1, drag: 2, grow: 0.5 }); }
      else if (p.kind === 'rocket' && dt > 0) { this.bit(p.x, p.y, p.z, -p.vx * 0.15, 0, -p.vz * 0.15, 0.07 + R() * 0.05, 0.35, R() < 0.5 ? SPARK : FIRE, { g: 1, drag: 3 }); }
      else if (p.kind === 'bomb' && R() < dt * 40) this.bit(p.x, p.y + 0.35, p.z, (R() - 0.5), 1 + R(), (R() - 0.5), 0.035, 0.25, FIRE, { g: 0 });
    for (const u of W.units) if (u.haste > 0 && u.alive && R() < dt * 2.5) this.bit(W.x[u.b + 2], W.y[u.b + 2], W.z[u.b + 2], (R() - 0.5), 1.5, (R() - 0.5), 0.045, 0.4, SPARK, { g: 0 });
    const m = this.mesh; let n = 0;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; b.t += dt;
      if (b.t > b.life) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
      b.vy -= b.g * dt; if (b.drag) { const f = Math.exp(-b.drag * dt); b.vx *= f; b.vy *= f; b.vz *= f; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.g > 5) { const h = W.map.height(b.x, b.z); if (b.y < h) { if (b.ink) this.splat(W.map, b.x, b.z, 0.16 + R() * 0.3, b.color); b.life = 0; } }
      const f = b.t / b.life, s = b.size * (1 + b.grow * f) * (f > 0.55 ? (1 - f) / 0.45 : 1);
      M.makeScale(s, s, s).setPosition(b.x, b.y, b.z); m.setMatrixAt(n, M); m.instanceColor.setXYZ(n, b.color.r, b.color.g, b.color.b); n++;
    }
    m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    for (const w of this.words) if (w.t < 1) {
      w.t += dt * 1.5 + 0.004; const s = w.big * (w.t < 0.12 ? w.t / 0.12 : 1) * (1 + w.t * 0.15) * Math.max(1, camera.position.distanceTo(V.set(w.x, w.y, w.z)) / 20);
      w.s.position.set(w.x, w.y + w.t * 0.9, w.z); w.s.scale.set(s * 1.25, s * 0.62, 1); w.s.material.opacity = w.t > 0.65 ? Math.max(0, (1 - w.t) / 0.35) : 1; w.s.visible = w.t < 1;
    }
  }

  clear() { this.bits.length = 0; for (const s of this.splats) { s.count = 0; s.at = 0; } for (const w of this.words) { w.t = 1; w.s.visible = false; } this.shake = 0; }
}
const M = new T.Matrix4(), V = new T.Vector3(), S = new T.Vector3(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), N = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
const SPARK = new T.Color('#ffd23f'), FIRE = new T.Color('#ff8a1f'), SMOKE = new T.Color('#e9e7ee'), WHITEHOT = new T.Color('#fff8d8'), SOOT = new T.Color('#3b3a4a'), INKY = new T.Color('#232949'), HEAL = new T.Color('#41d67a'), WIND = new T.Color('#dff8fb');
