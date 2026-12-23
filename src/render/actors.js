// Draws every stickman, weapon, hat and arrow. Each kind of part is a single
// instanced mesh, so a 200-strong battle is still only a few dozen draw calls.
import * as T from '../../vendor/three.module.js';
import { HEAD, NECK, HIP, ELB_L, HAND_L, ELB_R, HAND_R, KNEE_L, FOOT_L, KNEE_R, FOOT_R, TIP_R, TIP_L, clamp } from '../sim/body.js';
import { gear, soften } from './gear.js';
import { toon, gearMaterial, inkMaterial } from './materials.js';

export const TEAM = [new T.Color('#e8332a'), new T.Color('#1f63ea')];
const FADED = [new T.Color('#b4625c'), new T.Color('#6479b4')];
const DARK = new T.Color('#12162e'), WHITE = new T.Color('#ffffff'), CREAM = new T.Color('#fff7e0');
const col = new T.Color();
const MANY = { arrow: true, star: true, plane: true, pea: true };

const LIMBS = [[NECK, HIP, 0.078], [NECK, ELB_L, 0.052], [ELB_L, HAND_L, 0.05], [NECK, ELB_R, 0.052], [ELB_R, HAND_R, 0.05],
  [HIP, KNEE_L, 0.062], [KNEE_L, FOOT_L, 0.056], [HIP, KNEE_R, 0.062], [KNEE_R, FOOT_R, 0.056], [HEAD, NECK, 0.05]];
const KNOBS = [[NECK, 0.082], [HIP, 0.082], [ELB_L, 0.053], [ELB_R, 0.053], [KNEE_L, 0.063], [KNEE_R, 0.063], [HAND_L, 0.075], [HAND_R, 0.075], [FOOT_L, 0.07], [FOOT_R, 0.07]];

export class Actors {
  constructor(scene, units = 460, outlines = true) {
    this.scene = scene; this.units = units; this.sets = {};
    this.ink = inkMaterial(false); this.teamInk = inkMaterial(true);
    this.gearMat = gearMaterial();
    this.outlines = outlines;
    const stick = soften(new T.CylinderGeometry(1, 1, 1, 9, 1, true).translate(0, 0.5, 0));
    const knob = soften(new T.IcosahedronGeometry(1, 2)), head = soften(new T.SphereGeometry(1, 22, 15));
    this.sticks = this.make(stick, toon(), units * 18 + 200, this.teamInk);
    this.knobs = this.make(knob, toon(), units * 11 + 40, this.teamInk);
    this.heads = this.make(head, toon(), units + 4, this.teamInk);
    this.eyes = this.make(new T.SphereGeometry(1, 10, 8), toon(), units * 4 + 8, null);
    this.eyes.mesh.castShadow = false;
    this.last = new Map();
  }

  make(geo, mat, cap, ink) {
    const mesh = new T.InstancedMesh(geo, mat, cap);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3).setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = false; mesh.count = 0;
    const set = { mesh, m: mesh.instanceMatrix.array, c: mesh.instanceColor.array, n: 0, cap, rim: null };
    if (ink) {
      const rim = new T.InstancedMesh(geo, ink, 1);
      rim.instanceMatrix = mesh.instanceMatrix; rim.instanceColor = mesh.instanceColor;
      rim.frustumCulled = false; rim.count = 0; set.rim = rim; this.scene.add(rim);
    }
    this.scene.add(mesh);
    return set;
  }

  gear(id) {
    if (this.sets[id]) return this.sets[id];
    const many = MANY[id] ? 520 : this.units * (id === 'axe' || id === 'glove' || id === 'drumstick' ? 2 : 1) + 40;
    return (this.sets[id] = this.make(gear(id), this.gearMat, many, this.ink));
  }

  // A stick from a to b.
  stick(ax, ay, az, bx, by, bz, r, c) {
    const s = this.sticks; if (s.n >= s.cap) return;
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1e-5, ux = dx / l, uy = dy / l, uz = dz / l;
    // any two directions square to it
    let px, py, pz;
    if (Math.abs(uy) < 0.9) { const q = 1 / Math.hypot(uz, ux); px = uz * q; py = 0; pz = -ux * q; }
    else { const q = 1 / Math.hypot(uz, uy); px = 0; py = -uz * q; pz = uy * q; }
    const qx = py * uz - pz * uy, qy = pz * ux - px * uz, qz = px * uy - py * ux;
    this.put(s, px * r, py * r, pz * r, dx, dy, dz, qx * r, qy * r, qz * r, ax, ay, az, c);
  }

  ball(set, x, y, z, r, c) { if (set.n < set.cap) this.put(set, r, 0, 0, 0, r, 0, 0, 0, r, x, y, z, c); }

  put(s, a, b, c, d, e, f, g, h, i, x, y, z, k) {
    const m = s.m, o = s.n * 16, p = s.n * 3;
    m[o] = a; m[o + 1] = b; m[o + 2] = c; m[o + 3] = 0; m[o + 4] = d; m[o + 5] = e; m[o + 6] = f; m[o + 7] = 0;
    m[o + 8] = g; m[o + 9] = h; m[o + 10] = i; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    s.c[p] = k.r; s.c[p + 1] = k.g; s.c[p + 2] = k.b; s.n++;
  }

  // Gear with its Y axis along u and its Z axis as near to f as it can get.
  place(id, x, y, z, ux, uy, uz, fx, fy, fz, s, c) {
    const set = this.gear(id); if (set.n >= set.cap) return;
    let d = fx * ux + fy * uy + fz * uz; fx -= ux * d; fy -= uy * d; fz -= uz * d;
    d = Math.hypot(fx, fy, fz);
    if (d < 1e-3) { if (Math.abs(uy) < 0.9) { fx = -ux * uy; fy = 1 - uy * uy; fz = -uz * uy; } else { fx = 1 - ux * ux; fy = -uy * ux; fz = -uz * ux; } d = Math.hypot(fx, fy, fz); }
    fx /= d; fy /= d; fz /= d;
    const rx = uy * fz - uz * fy, ry = uz * fx - ux * fz, rz = ux * fy - uy * fx;
    this.put(set, rx * s, ry * s, rz * s, ux * s, uy * s, uz * s, fx * s, fy * s, fz * s, x, y, z, c);
  }

  draw(W, dt) {
    for (const s of [this.sticks, this.knobs, this.heads, this.eyes, ...Object.values(this.sets)]) s.n = 0;
    for (const u of W.units) this.person(W, u, dt);
    this.shots(W);
    for (const l of W.loose) {
      const dx = (l.tx - l.x) / l.len, dy = (l.ty - l.y) / l.len, dz = (l.tz - l.z) / l.len;
      const hat = l.gear.startsWith('hat:') ? -0.12 * l.s : 0;
      this.place(l.gear, l.x + dx * hat, l.y + dy * hat, l.z + dz * hat, dx, dy, dz, l.fx, 0, l.fz, l.s, TEAM[l.team]);
    }
    for (const s of [this.sticks, this.knobs, this.heads, this.eyes, ...Object.values(this.sets)]) {
      const on = s.n > 0;
      s.mesh.visible = on; s.mesh.count = s.n;
      if (s.rim) { s.rim.visible = on && this.outlines; s.rim.count = s.n; }
      if (!on) continue;
      const a = s.mesh.instanceMatrix, c = s.mesh.instanceColor;
      a.clearUpdateRanges(); a.addUpdateRange(0, s.n * 16); a.needsUpdate = true;
      c.clearUpdateRanges(); c.addUpdateRange(0, s.n * 3); c.needsUpdate = true;
    }
  }

  person(W, u, dt) {
    const { x: X, y: Y, z: Z } = W, b = u.b, s = u.s, def = u.def, team = TEAM[u.team];
    if (!u.alive && Y[b + HIP] < W.map.floor + 0.05 && W.map.floor < -30) return;
    // Don't let bystanders stand in front of the over-the-shoulder camera.
    if (this.eye && u !== this.me) { const q = [HEAD, HIP].some((i) => (X[b + i] - this.eye.x) ** 2 + (Y[b + i] - this.eye.y) ** 2 + (Z[b + i] - this.eye.z) ** 2 < (0.6 + 1.5 * s) ** 2); if (q) return; }
    const fade = u.alive ? 0 : clamp(u.deadT * 1.2, 0, 1);
    const c = col.copy(team);
    c.offsetHSL(0, 0, (u.seed - 0.5) * 0.05);
    if (fade) c.lerp(FADED[u.team], fade * 0.75);
    if (u.flash > 0) c.lerp(WHITE, u.flash * 0.6);
    if (u.ghost) c.lerp(WHITE, 0.45);
    const body = { r: c.r, g: c.g, b: c.b }, fat = s * (def.mass > 1.4 && s < 1.5 ? 1.15 : 1);
    for (const [i, j, r] of LIMBS) this.stick(X[b + i], Y[b + i], Z[b + i], X[b + j], Y[b + j], Z[b + j], r * fat, body);
    for (const [i, r] of KNOBS) this.ball(this.knobs, X[b + i], Y[b + i], Z[b + i], r * fat, body);

    // Head, face and hat share one frame.
    const hx = X[b], hy = Y[b], hz = Z[b], R = 0.23 * s;
    let ux = hx - X[b + NECK], uy = hy - Y[b + NECK], uz = hz - Z[b + NECK];
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    let fx = u.fx, fy = u.fy, fz = u.fz; const d = fx * ux + fy * uy + fz * uz; fx -= ux * d; fy -= uy * d; fz -= uz * d;
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    const rx = uy * fz - uz * fy, ry = uz * fx - ux * fz, rz = ux * fy - uy * fx;
    this.put(this.heads, rx * R, ry * R, rz * R, ux * R, uy * R, uz * R, fx * R, fy * R, fz * R, hx, hy, hz, body);
    const at = (r, up, f) => [hx + (rx * r + ux * up + fx * f) * s, hy + (ry * r + uy * up + fy * f) * s, hz + (rz * r + uz * up + fz * f) * s];
    if (def.hat !== 'bucket' || !u.alive) {
      if (u.alive) {
        // Loose pupils that slosh with the head.
        let g = this.last.get(u.id);
        if (!g) this.last.set(u.id, (g = { x: 0, y: 0, vx: 0, vy: 0, hx, hy, hz, vr: 0, vu: 0 }));
        if (dt > 0) {
          const mx = (hx - g.hx) / dt, my = (hy - g.hy) / dt, mz = (hz - g.hz) / dt;
          const vr = mx * rx + my * ry + mz * rz, vu = mx * ux + my * uy + mz * uz, t = Math.min(dt, 0.033);
          g.vx += (-g.x * 160 - g.vx * 9) * t - (vr - g.vr) * 0.12; g.vy += (-g.y * 160 - g.vy * 9) * t - (vu - g.vu) * 0.12;
          g.x = clamp(g.x + g.vx * t, -1, 1); g.y = clamp(g.y + g.vy * t, -1, 1);
          g.vr = vr; g.vu = vu; g.hx = hx; g.hy = hy; g.hz = hz;
        }
        const blink = Math.sin(W.time * 0.9 + u.seed * 50) > 0.995 ? 0.15 : 1;
        for (const q of [-1, 1]) {
          const e = at(q * 0.088, 0.035, 0.178), w = 0.076 * s;
          this.put(this.eyes, rx * w, ry * w, rz * w, ux * w * 1.2 * blink, uy * w * 1.2 * blink, uz * w * 1.2 * blink, fx * w * 0.75, fy * w * 0.75, fz * w * 0.75, e[0], e[1], e[2], WHITE);
          const p = at(q * 0.08 + g.x * 0.03, 0.03 + g.y * 0.04, 0.222);
          if (blink === 1) this.ball(this.eyes, p[0], p[1], p[2], 0.036 * s, DARK);
          const cross = W.fighting ? 0.05 : -0.012; // eyebrows
          const i = at(q * 0.03, 0.135 - cross * 0.6, 0.212), o = at(q * 0.15, 0.135 + cross * 0.7, 0.17);
          this.stick(i[0], i[1], i[2], o[0], o[1], o[2], 0.016 * s, DARK);
        }
      } else for (const q of [-1, 1]) for (const k of [-1, 1]) {
        const i = at(q * 0.088 - 0.05, 0.03 - 0.05 * k, 0.212), o = at(q * 0.088 + 0.05, 0.03 + 0.05 * k, 0.212);
        this.stick(i[0], i[1], i[2], o[0], o[1], o[2], 0.016 * s, DARK);
      }
    }
    if (def.hat && !(u.dropped && def.hat !== 'headband' && def.hat !== 'ninja')) this.place('hat:' + def.hat, hx, hy, hz, ux, uy, uz, fx, fy, fz, s * 1.03, team);

    // Torso frame for plate and shields
    const sy = Math.sin(u.yaw), cy = Math.cos(u.yaw), bx = X[b + NECK] - X[b + HIP], by = Y[b + NECK] - Y[b + HIP], bz = Z[b + NECK] - Z[b + HIP], bl = Math.hypot(bx, by, bz) || 1;
    if (def.plate) this.place('plate', X[b + HIP], Y[b + HIP], Z[b + HIP], bx / bl, by / bl, bz / bl, sy, 0, cy, s, team);
    if (def.wear) this.place(def.wear, X[b + HIP], Y[b + HIP], Z[b + HIP], bx / bl, by / bl, bz / bl, sy, 0, cy, s, team);
    if (def.gloves) for (const [h, e] of [[HAND_L, ELB_L], [HAND_R, ELB_R]]) {
      const l = 0.33 * s; this.place('glove', X[b + h], Y[b + h], Z[b + h], (X[b + h] - X[b + e]) / l, (Y[b + h] - Y[b + e]) / l, (Z[b + h] - Z[b + e]) / l, sy, 0, cy, s, WHITE.clone().lerp(team, 0.45));
    }
    if (def.shield) {
      const f = u.alive ? 1 : 0.2, i = b + HAND_L, tilt = u.alive ? 0 : 0.9;
      this.place(def.shield.gear, X[i] + sy * 0.09 * s, Y[i], Z[i] + cy * 0.09 * s, bx / bl * f + sy * tilt, by / bl * f + (1 - f) * 0.1, bz / bl * f + cy * tilt, sy, u.alive ? 0 : 1, cy, s, team);
    }
    if (def.horse) {
      const bob = Math.sin(u.phase * 1.1) * 0.12 * Math.min(1, Math.hypot(W.vx[b + HIP], W.vz[b + HIP]) / 5);
      this.place('horse', X[b + HIP], Y[b + HIP] - 0.08 * s, Z[b + HIP], u.alive ? 0 : bx / bl, 1, u.alive ? 0 : bz / bl, sy, bob, cy, s, team);
    }
    const w = def.weapon;
    if (w.len && u.len[10]) {
      this.weapon(w.gear, X, Y, Z, b + HAND_R, b + TIP_R, sy, cy, s, team);
      if (def.dual) this.weapon(w.gear, X, Y, Z, b + HAND_L, b + TIP_L, sy, cy, s, team);
    }
    if (def.bow) this.bow(u, X, Y, Z, b, sy, cy, s, team);
    if (def.holds && u.alive && !(u.atk && u.atk.fired) && u.cd < 1.9) this.place(def.holds, X[b + HAND_R], Y[b + HAND_R] + 0.12 * s, Z[b + HAND_R], 0, 1, 0, sy, 0, cy, s, team);
    if (def.id === 'ninja' && u.alive && !(u.atk && u.atk.fired)) this.place('star', X[b + HAND_R], Y[b + HAND_R] + 0.1, Z[b + HAND_R], sy, 0, cy, 0, 1, 0, s, team);
  }

  // Blades lead with their edge: Z is square to both the weapon and "right".
  weapon(id, X, Y, Z, h, t, sy, cy, s, team) {
    let dx = X[t] - X[h], dy = Y[t] - Y[h], dz = Z[t] - Z[h];
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    const rx = -cy, rz = sy; // right-hand side
    let fx = dy * rz, fy = dz * rx - dx * rz, fz = -dy * rx; // d x r
    if (Math.hypot(fx, fy, fz) < 0.35) { fx = sy; fy = 0; fz = cy; } else { fx = -fx; fy = -fy; fz = -fz; }
    if (id === 'musket' || id === 'peagun') { fx = 0; fy = 1; fz = 0; }
    this.place(id, X[h], Y[h], Z[h], dx, dy, dz, fx, fy, fz, s, team);
  }

  bow(u, X, Y, Z, b, sy, cy, s, team) {
    const i = b + HAND_L, a = u.atk, pull = a && !a.fired && a.p > 0.3;
    const cp = Math.cos(u.pitch), fx = sy * cp, fy = Math.sin(u.pitch), fz = cy * cp, up = u.alive ? 1 : 0.05;
    this.place('bow', X[i], Y[i], Z[i], -fy * sy * up, cp * up + 0.01, -fy * cy * up, fx, fy, fz, s, team);
    if (!u.alive) return;
    const ux = -Math.sin(u.pitch) * sy, uy = cp, uz = -Math.sin(u.pitch) * cy, k = 0.55 * s, back = 0.21 * s;
    const nx = pull ? X[b + HAND_R] : X[i] - fx * back, ny = pull ? Y[b + HAND_R] : Y[i] - fy * back, nz = pull ? Z[b + HAND_R] : Z[i] - fz * back;
    for (const q of [1, -1]) this.stick(X[i] + ux * k * q - fx * back, Y[i] + uy * k * q - fy * back, Z[i] + uz * k * q - fz * back, nx, ny, nz, 0.009 * s, CREAM);
    if (pull) this.place('arrow', X[i] + fx * 0.12, Y[i] + fy * 0.12, Z[i] + fz * 0.12, (X[i] - nx) / 0.7, (Y[i] - ny) / 0.7 + 0.001, (Z[i] - nz) / 0.7, 0, 1, 0, 1, team);
  }

  shots(W) {
    for (const p of W.shots) {
      const v = Math.hypot(p.vx, p.vy, p.vz) || 1, dx = p.vx / v, dy = p.vy / v, dz = p.vz / v, c = TEAM[p.team];
      if (p.kind === 'arrow') this.place('arrow', p.x, p.y, p.z, dx, dy, dz, 0, 1, 0, 1.15, c);
      else if (p.kind === 'star') { const a = p.t * 30; this.place('star', p.x, p.y, p.z, dx * Math.cos(a), Math.sin(a), dz * Math.cos(a), dz, 0, -dx, 1, c); }
      else if (p.kind === 'bomb') this.place('bomb', p.x, p.y, p.z, dx * Math.sin(p.spin), Math.cos(p.spin), dz * Math.sin(p.spin), dz, 0, -dx, 1, c);
      else if (p.kind === 'ball') { this.place('ball', p.x, p.y, p.z, dx, dy, dz, 0, 1, 0, 1, c); this.stick(p.x - dx * Math.min(3, v * p.t), p.y - dy * Math.min(3, v * p.t), p.z - dz * Math.min(3, v * p.t), p.x, p.y, p.z, 0.02, CREAM); }
      else if (p.kind === 'plane') { const a = Math.sin(p.t * 6 + p.spin) * 0.6; this.place('plane', p.x, p.y, p.z, dx, dy, dz, dz * a, 1, -dx * a, 1.25, c); }
      else if (p.kind === 'pea') this.place('pea', p.x, p.y, p.z, 0, 1, 0, dx, 0, dz, 1, c);
      else if (p.kind === 'rocket') this.place('rocket', p.x, p.y, p.z, dx, dy, dz, Math.cos(p.t * 9), 0.3, Math.sin(p.t * 9), 1.15, c);
      else if (p.kind === 'cannonball') this.place('cannonball', p.x, p.y, p.z, 0, 1, 0, dx, 0, dz, 1, c);
    }
    const { x: X, y: Y, z: Z } = W;
    for (const a of W.stuck) {
      let { x, y, z, dx, dy, dz } = a;
      if (a.u) {
        // Follow the limb it hit, turning as the limb turns.
        x = X[a.i] + (X[a.j] - X[a.i]) * a.g; y = Y[a.i] + (Y[a.j] - Y[a.i]) * a.g; z = Z[a.i] + (Z[a.j] - Z[a.i]) * a.g;
        const l = Math.hypot(X[a.j] - X[a.h], Y[a.j] - Y[a.h], Z[a.j] - Z[a.h]) || 1;
        from.set(a.bx, a.by, a.bz); to.set((X[a.j] - X[a.h]) / l, (Y[a.j] - Y[a.h]) / l, (Z[a.j] - Z[a.h]) / l);
        turn.setFromUnitVectors(from, to); from.set(dx, dy, dz).applyQuaternion(turn); dx = from.x; dy = from.y; dz = from.z;
        const back = a.i === a.j ? 0.2 * a.u.s : 0.06; x -= dx * back; y -= dy * back; z -= dz * back;
      }
      this.place(a.kind, x, y, z, dx, dy, dz, a.kind === 'star' ? dz : 0, a.kind === 'star' ? 0.2 : 1, a.kind === 'star' ? -dx : 0, 1.1, TEAM[a.team]);
    }
  }

  forget() { this.last.clear(); }
  setFog(c, near, far) { for (const m of [this.ink, this.teamInk]) { m.uniforms.uFog.value.copy(c); m.uniforms.uNear.value = near; m.uniforms.uFar.value = far; } }
}
const from = new T.Vector3(), to = new T.Vector3(), turn = new T.Quaternion();
