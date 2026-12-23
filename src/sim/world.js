// The physics world: active ragdolls made of points and rigid sticks, stepped
// at 240 Hz. Muscles pull each body towards a pose; hits weaken the muscles.
import {
  HEAD, NECK, HIP, ELB_L, HAND_L, ELB_R, HAND_R, KNEE_L, FOOT_L, KNEE_R, FOOT_R, TIP_R, TIP_L,
  N, BONES, LENGTHS, STAND, MASS, RADIUS, HITBOXES, clamp, smooth, wrap, random, segments,
} from './body.js';
import { UNITS } from './units.js';
import { STANCES, ATTACKS } from './poses.js';
import { think } from './brain.js';

export const PER_SIDE = 200;
export const MAX_UNITS = 460; // with room for second waves and sketched helpers
const G = 15;
const CELL = 3, GRID = 48; // broadphase
const RATE = 240;
const BODY = [HEAD, NECK, HIP];
const BODY_R = [0.22, 0.17, 0.18];
const seg = [0, 0, 0];
const STICKS = { arrow: true, star: true, plane: true };

export class World {
  constructor(map, seed = 1) {
    this.map = map;
    this.time = 0;
    this.rng = random(seed);
    this.units = [];
    this.byId = new Map();
    this.nextId = 1;
    this.alive = [0, 0];
    this.fighting = false;
    this.winner = -1; // 0 red, 1 blue, 2 draw
    this.fought = 0; // seconds since the fight began
    this.orders = null; // special rules, see levels.js
    this.lastHurt = 0;
    this.sketches = [];
    this.shots = [];
    this.stuck = [];
    this.loose = [];
    this.events = [];
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'ox', 'oy', 'oz', 'im', 'ms']) this[k] = new Float64Array(MAX_UNITS * N);
    this.free = Array.from({ length: MAX_UNITS }, (_, i) => MAX_UNITS - 1 - i);
    this.cells = Array.from({ length: GRID * GRID }, () => []);
    this.used = [];
    this.pairs = [];
    this.strikers = [];
    this.found = [];
  }

  emit(e) { if (this.events.length < 400) this.events.push(e); }

  // ---------------------------------------------------------------- spawning
  spawn(type, team, x, z) {
    if (!this.free.length) return null;
    const def = UNITS[type], s = def.size, w = def.weapon;
    const slot = this.free.pop(), b = slot * N;
    const ground = this.map.height(x, z), yaw = team === 0 ? Math.PI / 2 : -Math.PI / 2;
    const dual = !!def.dual, tipR = w.len > 0;
    const u = {
      id: this.nextId++, type, def, team, slot, b, s, x0: x, z0: z,
      hp: def.hp, maxHp: def.hp, alive: true, asleep: false, deadT: 0,
      yaw, wantYaw: yaw, pitch: 0, mx: 0, mz: 0, run: 1,
      muscle: 1, limp: 0, stun: 0, air: 0, grounded: true, ground, grip: 1, over: 0,
      stand: STAND * s, bob: 0, crouch: 1, still: 0, flash: 0, fallCd: 0,
      cd: 0.3 + this.rng() * 0.6, atk: null, hits: new Map(), combo: 0,
      target: null, scan: this.rng() * 0.4, chasers: 0, heat: 0, overrun: 0, strafe: this.rng() < 0.5 ? -1 : 1,
      haste: 0, hang: 0, slip: false, beatT: this.rng(), parent: null, player: false, look: null, stuckN: 0, kills: 0, dealt: 0, cheer: 0,
      phase: this.rng() * 6.28, seed: this.rng(),
      feet: [this.foot(x, z, yaw, -1, s), this.foot(x, z, yaw, 1, s)],
      len: LENGTHS.map((l) => l * s).concat([w.len * s, dual ? w.len * s : 0]),
      off: new Float64Array(N * 3), near: [],
      fx: Math.sin(yaw), fy: 0, fz: Math.cos(yaw), // where the face points
      mass: 0, reach: 0,
    };
    u.reach = (0.62 + w.len * 0.92) * s + 0.25;
    const { x: X, y: Y, z: Z, im, ms } = this;
    const put = (i, r, up, f, m) => {
      X[b + i] = x + (-Math.cos(yaw) * r + Math.sin(yaw) * f) * s;
      Y[b + i] = ground + up * s;
      Z[b + i] = z + (Math.sin(yaw) * r + Math.cos(yaw) * f) * s;
      ms[b + i] = m * def.mass; im[b + i] = m ? 1 / (m * def.mass) : 0;
      this.vx[b + i] = this.vy[b + i] = this.vz[b + i] = 0;
      u.mass += m * def.mass;
    };
    const top = STAND + 0.5;
    put(HEAD, 0, top + 0.32, 0, MASS[0]); put(NECK, 0, top, 0, MASS[1]); put(HIP, 0, STAND, 0, MASS[2]);
    put(ELB_L, -0.2, top - 0.25, 0, MASS[3]); put(HAND_L, -0.22, top - 0.3, 0.3, MASS[4]);
    put(ELB_R, 0.2, top - 0.25, 0, MASS[5]); put(HAND_R, 0.22, top - 0.3, 0.3, MASS[6]);
    put(KNEE_L, -0.1, 0.44, 0.06, MASS[7]); put(FOOT_L, -0.13, 0.06, 0, MASS[8]);
    put(KNEE_R, 0.1, 0.44, 0.06, MASS[9]); put(FOOT_R, 0.13, 0.06, 0, MASS[10]);
    put(TIP_R, 0.22, top - 0.3 + w.len, 0.3, tipR ? w.mass : 0);
    put(TIP_L, -0.22, top - 0.3 + w.len, 0.3, dual ? w.mass : 0);
    this.units.push(u);
    this.byId.set(u.id, u);
    this.alive[team]++;
    return u;
  }

  foot(x, z, yaw, side, s) {
    const px = x - Math.cos(yaw) * side * 0.13 * s, pz = z + Math.sin(yaw) * side * 0.13 * s;
    const p = { x: px, y: this.map.height(px, pz), z: pz, sx: px, sy: 0, sz: pz, gx: px, gz: pz, t: 1, dur: 0.2, side };
    p.sy = p.y;
    return p;
  }

  remove(u) {
    const i = this.units.indexOf(u);
    if (i < 0) return;
    this.units.splice(i, 1);
    this.byId.delete(u.id);
    if (u.alive) this.alive[u.team]--;
    this.stuck = this.stuck.filter((a) => a.u !== u);
    for (let k = 0; k < N; k++) this.im[u.b + k] = 0;
    this.free.push(u.slot);
  }

  // ------------------------------------------------------------------- frame
  step(dt) {
    if (dt <= 0) return;
    this.time += dt;
    this.buildGrid();
    for (const u of this.units) u.chasers = 0;
    for (const u of this.units) if (u.alive && u.target) u.target.chasers++;
    for (const u of this.units) {
      if (u.alive && !u.player) {
        if (this.fighting) think(this, u, dt);
        else this.stay(u);
      }
      this.animate(u, dt);
    }
    this.buildPairs();
    const n = Math.max(1, Math.ceil(dt * RATE)), h = dt / n;
    for (let i = 0; i < n; i++) this.substep(h, i);
    this.stepShots(dt);
    this.stepLoose(dt);
    for (const u of this.sketches) this.sketch(u);
    this.sketches.length = 0;
    if (this.fighting && this.winner < 0) {
      this.fought += dt;
      const o = this.orders, late = o && o.wave;
      if (late && (this.fought >= late.at || !this.alive[1])) {
        for (const s of late.list) this.spawn(s.t, s.team, s.x, s.z);
        o.wave = null; this.lastHurt = this.time; this.emit({ t: 'wave' });
      }
      const [r, b] = this.alive;
      const dull = this.time - this.lastHurt > 40; // nobody can reach anybody
      const fell = o && o.guard && !o.guard.alive, held = o && o.hold && this.fought >= o.hold && r;
      if (!r || !b || dull || fell || held) { this.winner = fell ? 1 : held ? 0 : dull && r && b ? 2 : r ? 0 : b ? 1 : 2; this.emit({ t: 'end', winner: this.winner }); }
    }
  }

  // Before the battle, stand on your mark.
  stay(u) {
    const k = 3 / u.def.speed;
    u.mx = clamp((u.x0 - this.x[u.b + HIP]) * k, -0.5, 0.5); u.mz = clamp((u.z0 - this.z[u.b + HIP]) * k, -0.5, 0.5);
  }

  buildGrid() {
    for (const c of this.used) c.length = 0;
    this.used.length = 0;
    for (const u of this.units) {
      if (u.asleep) continue;
      const gx = clamp(Math.floor(this.x[u.b + HIP] / CELL) + GRID / 2, 0, GRID - 1);
      const gz = clamp(Math.floor(this.z[u.b + HIP] / CELL) + GRID / 2, 0, GRID - 1);
      const c = this.cells[gz * GRID + gx];
      if (!c.length) this.used.push(c);
      c.push(u);
    }
  }

  // Everyone whose hips are within r of a spot. The array is reused.
  around(x, z, r) {
    const out = this.found; out.length = 0;
    const x0 = clamp(Math.floor((x - r) / CELL) + GRID / 2, 0, GRID - 1), x1 = clamp(Math.floor((x + r) / CELL) + GRID / 2, 0, GRID - 1);
    const z0 = clamp(Math.floor((z - r) / CELL) + GRID / 2, 0, GRID - 1), z1 = clamp(Math.floor((z + r) / CELL) + GRID / 2, 0, GRID - 1);
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) for (const u of this.cells[j * GRID + i]) {
      const dx = this.x[u.b + HIP] - x, dz = this.z[u.b + HIP] - z;
      if (dx * dx + dz * dz <= r * r) out.push(u);
    }
    return out;
  }

  buildPairs() {
    this.pairs.length = 0; this.strikers.length = 0;
    for (const u of this.units) {
      if (u.asleep) continue;
      const x = this.x[u.b + HIP], z = this.z[u.b + HIP];
      for (const o of this.around(x, z, 0.9 * u.s + 1.4)) {
        if (o.id === u.id || (o.s === u.s ? o.id < u.id : o.s > u.s)) continue;
        if (!u.alive && !o.alive) continue;
        this.pairs.push(u, o);
      }
      u.near.length = 0;
      for (const c of this.map.solids) if (Math.abs(c.x - x) < c.reach + 3 * u.s && Math.abs(c.z - z) < c.reach + 3 * u.s) u.near.push(c);
      const w = u.def.weapon;
      const live = u.alive && u.muscle > 0.35 && ((u.atk && u.atk.a.hit && u.atk.p >= u.atk.a.hit[0] && u.atk.p <= u.atk.a.hit[1])
        || (w.charge && Math.hypot(this.vx[u.b + HIP], this.vz[u.b + HIP]) > 3.2));
      if (live && this.fighting) {
        const foes = this.around(x, z, u.reach + 2.6).filter((o) => o.team !== u.team && o.alive);
        if (foes.length) this.strikers.push(u, foes);
      }
    }
  }

  // --------------------------------------------- per-frame animation targets
  animate(u, dt) {
    const { x: X, y: Y, z: Z, vx: VX, vz: VZ } = this, b = u.b, s = u.s, def = u.def;
    u.flash = Math.max(0, u.flash - dt * 7);
    const hx = X[b + HIP], hy = Y[b + HIP], hz = Z[b + HIP];
    if (!u.alive) {
      if (u.asleep) return;
      u.deadT += dt;
      let v = 0;
      for (let i = 0; i < 11; i++) v = Math.max(v, Math.abs(this.vx[b + i]) + Math.abs(this.vy[b + i]) + Math.abs(this.vz[b + i]));
      u.still = v < 0.7 ? u.still + dt : 0;
      if ((u.still > 0.5 && u.deadT > 1) || u.deadT > 14) u.asleep = true;
      return;
    }
    if (hy < this.map.killY) { this.kill(u, null, 0, 0, 0); return; }
    u.ground = this.map.height(hx, hz);
    u.grip = this.map.grip(hx, hz);
    u.over = hy - u.ground;
    u.air = Math.max(0, u.air - dt);
    u.fallCd = Math.max(0, u.fallCd - dt);
    u.haste = Math.max(0, u.haste - dt);
    u.run = u.haste > 0 ? 1.25 : 1;
    u.cd -= dt * (u.haste > 0 ? 1.4 : 1);
    if (def.beat && this.fighting && u.muscle > 0.5) this.drum(u, dt);
    u.heat = Math.max(0, u.heat - dt);
    u.stun = Math.max(0, u.stun - dt * 1.9);
    let want = 1 - Math.min(0.8, u.stun);
    if (u.limp > 0) { u.limp -= dt; want = 0.02; }
    u.muscle += (want - u.muscle) * (1 - Math.exp(-dt * (want < u.muscle ? 30 : 4.2 / Math.sqrt(s))));
    u.grounded = u.air <= 0 && u.over < u.stand * 1.22 && u.over > -0.4;
    // Hanging off an edge by a spear is only funny for so long.
    u.hang = u.ground < this.map.killY && Math.abs(this.vy[b + HIP]) < 1.5 ? u.hang + dt : 0;
    if (u.hang > 2) u.slip = true;
    const m = u.muscle;
    if (m < 0.3 && u.atk) u.atk = null;

    const turn = wrap(u.wantYaw - u.yaw), rate = (u.atk ? 5 : 9) / Math.sqrt(s) * m * dt;
    u.yaw = wrap(u.yaw + clamp(turn, -rate, rate));
    const sy = Math.sin(u.yaw), cy = Math.cos(u.yaw);
    const vx = VX[b + HIP], vz = VZ[b + HIP], speed = Math.hypot(vx, vz);
    u.phase += dt * (2 + speed * 2.4 / s);

    this.stepFeet(u, dt, hx, hz, vx, vz, speed, sy, cy);

    // Pose: stance, blended into the current attack's keyframes.
    const st = STANCES[def.stance], off = u.off;
    let r = st.r, l = st.l, dir = st.dir, ldir = st.ldir, grip = st.grip, lean = clamp(speed * 0.028, 0, 0.2), snap = 0;
    const A = u.atk;
    if (A) {
      A.p += (dt / A.a.dur) * (A.rate || 1);
      if (A.a.burst) { const [p, q, n] = A.a.burst; while (A.n < n && A.p >= p + ((q - p) * A.n) / n) { A.n++; this.fire(u); } }
      if (A.a.fire !== undefined && !A.fired && A.p >= A.a.fire) { A.fired = true; this.fire(u); }
      if (A.p >= 1 || !u.alive) { u.atk = null; }
      else {
        const k = sample(A.a.keys, A.p, r, dir || [0, 0, 1], A.flip);
        r = k.slice(0, 3); dir = k.slice(3);
        if (A.a.lkeys) { const q = sample(A.a.lkeys, A.p, l || [-0.25, -0.2, 0.2], ldir || [0, 0, 1], false, true); l = q.slice(0, 3); ldir = q.slice(3); }
        if (A.a.lean) lean += A.p < 0.36 ? A.a.lean[0] * smooth(0, 0.3, A.p) : A.a.lean[1] * (1 - smooth(0.6, 1, A.p));
        snap = 1;
      }
    }
    if (u.cheer > 0) {
      u.cheer -= dt; r = [0.3, 0.5 + Math.sin(u.phase * 5) * 0.12, 0.1]; dir = [0.1, 1, 0];
      if (!grip) l = [-0.3, 0.5 - Math.sin(u.phase * 5) * 0.12, 0.1];
      if (u.grounded && this.rng() < dt * 1.6) this.jump(u, 0.62);
    }
    // Punching with the left hand is the same punch, mirrored.
    if (A && A.flip && u.atk) { l = [-r[0], r[1], r[2]]; r = [0.2, -0.1, 0.3]; }

    const cp = Math.cos(u.pitch), sp = Math.sin(u.pitch) * (u.atk || def.shot || def.weapon.charge ? 1 : 0.4);
    const set = (i, a, len) => {
      const up = a[1] * cp + a[2] * sp, f = a[2] * cp - a[1] * sp;
      off[i * 3] = (-cy * a[0] + sy * f) * len; off[i * 3 + 1] = up * len; off[i * 3 + 2] = (sy * a[0] + cy * f) * len;
    };
    const gait = Math.sin(u.phase * 1.6) * Math.min(1, speed / 3) * 0.22;
    const wob = Math.sin(this.time * 2.1 + u.seed * 40) * 0.02;
    set(HAND_R, st.swing && !u.atk ? [r[0], r[1] + wob, r[2] + gait * st.swing] : r, s);
    if (dir) {
      const q = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      set(TIP_R, [dir[0] / q, dir[1] / q, dir[2] / q], u.len[10]);
      if (grip) {
        const o = grip * s / (u.len[10] || 1);
        for (let i = 0; i < 3; i++) off[HAND_L * 3 + i] = off[HAND_R * 3 + i] + off[TIP_R * 3 + i] * o;
      }
    }
    if (l && !grip) set(HAND_L, st.swing && !u.atk ? [l[0], l[1], l[2] - gait] : l, s);
    if (ldir) { const q = Math.hypot(ldir[0], ldir[1], ldir[2]) || 1; set(TIP_L, [ldir[0] / q, ldir[1] / q, ldir[2] / q], u.len[11]); }
    u.snap = snap;

    // Lean into movement; stumble a little when stunned.
    const lx = sy * lean * s + clamp((u.mx * def.speed - vx) * 0.02, -0.12, 0.12) * s + Math.sin(this.time * 9 + u.seed * 9) * u.stun * 0.12;
    const lz = cy * lean * s + clamp((u.mz * def.speed - vz) * 0.02, -0.12, 0.12) * s + Math.cos(this.time * 8 + u.seed * 9) * u.stun * 0.12;
    off[NECK * 3] = lx; off[NECK * 3 + 1] = Math.sqrt(Math.max(0.05, (0.5 * s) ** 2 - lx * lx - lz * lz)); off[NECK * 3 + 2] = lz;
    off[HEAD * 3] = sy * 0.05 * s + lx * 0.2; off[HEAD * 3 + 1] = 0.31 * s; off[HEAD * 3 + 2] = cy * 0.05 * s + lz * 0.2;
    for (const [e, side] of [[ELB_L, -1], [ELB_R, 1]]) {
      const hd = (e === ELB_L ? HAND_L : HAND_R) * 3;
      off[e * 3] = off[hd] * 0.5 - cy * side * 0.14 * s - sy * 0.08 * s;
      off[e * 3 + 1] = off[hd + 1] * 0.5 - 0.16 * s;
      off[e * 3 + 2] = off[hd + 2] * 0.5 + sy * side * 0.14 * s - cy * 0.08 * s;
    }
    const canter = def.horse ? Math.abs(Math.sin(u.phase * 0.55)) * Math.min(1, speed / 5) * 0.14 : Math.abs(Math.sin(u.phase * 0.8)) * Math.min(1, speed / 4) * 0.05;
    u.bob = canter * s;
    u.crouch = def.horse ? 0.96 : 1 - (u.atk && u.atk.a.hit ? 0.06 : 0);

    // Face direction for eyes and hats: follows the body when it goes limp.
    let ux = X[b] - X[b + NECK], uy = Y[b] - Y[b + NECK], uz = Z[b] - Z[b + NECK];
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const f = m * (1 - Math.exp(-dt * 18));
    let fx = u.fx + (sy * cp - u.fx) * f, fy = u.fy + (sp - u.fy) * f, fz = u.fz + (cy * cp - u.fz) * f;
    const d = fx * ux + fy * uy + fz * uz; fx -= ux * d; fy -= uy * d; fz -= uz * d;
    const fl = Math.hypot(fx, fy, fz);
    if (fl > 0.05) { u.fx = fx / fl; u.fy = fy / fl; u.fz = fz / fl; }
  }

  // Feet stay planted until the hips drift too far, then step to catch up.
  // Shove somebody and you can watch them stumble to stay upright.
  stepFeet(u, dt, hx, hz, vx, vz, speed, sy, cy) {
    const s = u.s, map = this.map, w = 0.12 * s;
    if (!u.grounded || u.muscle < 0.35) {
      for (const f of u.feet) {
        const i = u.b + (f.side < 0 ? FOOT_L : FOOT_R);
        f.x = this.x[i]; f.y = this.y[i] - 0.05; f.z = this.z[i]; f.t = 1; f.gx = f.x; f.gz = f.z;
      }
      return;
    }
    const slide = 1 - Math.min(1, u.grip * 1.2);
    for (let k = 0; k < 2; k++) {
      const f = u.feet[k], o = u.feet[1 - k];
      const ix = hx - cy * f.side * w, iz = hz + sy * f.side * w;
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / f.dur);
        const left = (1 - f.t) * f.dur + f.dur * 0.55;
        f.gx = ix + vx * left; f.gz = iz + vz * left;
        const e = f.t * f.t * (3 - 2 * f.t);
        f.x = f.sx + (f.gx - f.sx) * e; f.z = f.sz + (f.gz - f.sz) * e;
        let g = map.height(f.x, f.z);
        if (g < u.ground - 1) g = u.ground;
        f.y = g + Math.sin(f.t * Math.PI) * (0.12 + Math.min(0.2, speed * 0.03)) * s;
        if (f.t >= 1) { f.y = g; if (speed > 1.5) this.emit({ t: 'step', x: f.x, y: f.y, z: f.z, s, team: u.team }); }
      } else {
        f.x += vx * dt * slide; f.z += vz * dt * slide;
        const g = map.height(f.x, f.z);
        f.y = g < u.ground - 1 ? u.ground : g;
        const d = Math.hypot(f.x - ix, f.z - iz), lim = 0.13 * s + speed * 0.055;
        if (d > lim && (o.t >= 1 || d > lim * 2.6) && (d >= Math.hypot(o.x - (hx + cy * f.side * w), o.z - (hz - sy * f.side * w)) - 0.02 || o.t < 1)) {
          f.sx = f.x; f.sz = f.z; f.t = 0; f.dur = clamp(0.24 - speed * 0.016, 0.12, 0.24) * Math.sqrt(s);
        }
      }
    }
  }

  // ----------------------------------------------------------------- substep
  substep(h, tick) {
    for (const u of this.units) if (!u.asleep) { this.drive(u, h); this.move(u, h); }
    this.separate();
    for (const u of this.units) if (!u.asleep) this.settle(u, h);
    if (tick & 1 || h > 1 / 200) this.strike();
  }

  drive(u, h) {
    const { x: X, y: Y, z: Z, vx: VX, vy: VY, vz: VZ, ms } = this, b = u.b, gy = -G * h;
    const m = u.muscle;
    if (!u.alive || m < 0.03) { for (let i = 0; i < N; i++) if (ms[b + i]) VY[b + i] += gy; return; }
    const on = u.grounded, hold = on ? m * m : 0, hip = b + HIP;
    // Hips ride a spring above the ground and push towards the wanted speed.
    if (on) {
      const k = 270 * hold, c = 27 * hold, ty = u.ground + u.stand * u.crouch + u.bob;
      VY[hip] = (VY[hip] + gy * (1 - hold) + h * k * (ty - Y[hip])) / (1 + h * c + h * h * k);
      const sp = u.def.speed * u.run, grip = u.grip;
      let ax = (u.mx * sp - VX[hip]) * 14, az = (u.mz * sp - VZ[hip]) * 14;
      const a = Math.hypot(ax, az), max = 34 * grip * m * m * (u.def.horse ? 0.55 : 1);
      if (a > max) { ax *= max / a; az *= max / a; }
      VX[hip] += ax * h * 1.8; VZ[hip] += az * h * 1.8;
    } else VY[hip] += gy;

    const off = u.off, up = on ? 1 : 0.45;
    const pull = (i, r, k, c, react) => {
      i += b; r += b;
      const o = (i - b) * 3, q = 1 / (1 + h * c + h * h * k), M = react ? (ms[i] / ms[r]) * react : 0;
      const g = gy * (1 - hold);
      const ax = (VX[i] + h * (k * (X[r] + off[o] - X[i]) + c * VX[r])) * q;
      const ay = (VY[i] + g + h * (k * (Y[r] + off[o + 1] - Y[i]) + c * VY[r])) * q;
      const az = (VZ[i] + h * (k * (Z[r] + off[o + 2] - Z[i]) + c * VZ[r])) * q;
      if (M) { VX[r] -= (ax - VX[i]) * M; VY[r] -= (ay - VY[i] - g) * M; VZ[r] -= (az - VZ[i]) * M; }
      VX[i] = ax; VY[i] = ay; VZ[i] = az;
    };
    const mm = m * m * up, slow = 1 / u.s, w = u.def.weapon;
    pull(NECK, HIP, 330 * mm * slow, 25 * mm, 0.25);
    pull(HEAD, NECK, 300 * mm * slow, 18 * mm, 0.2);
    const arm = (u.snap ? 1250 * w.snap * w.snap : 300) * mm * slow, ac = 2 * Math.sqrt(arm) * 0.62;
    pull(ELB_R, NECK, arm * 0.12, ac * 0.3, 0); pull(ELB_L, NECK, arm * 0.12, ac * 0.3, 0);
    pull(HAND_R, NECK, arm, ac, 0.5); pull(HAND_L, NECK, arm, ac, 0.5);
    if (ms[b + TIP_R]) pull(TIP_R, HAND_R, arm * 0.9, ac, 0.2);
    if (ms[b + TIP_L]) pull(TIP_L, HAND_L, arm * 0.9, ac, 0.2);

    // Legs
    const sy = Math.sin(u.yaw), cy = Math.cos(u.yaw), s = u.s;
    for (const f of u.feet) {
      const i = b + (f.side < 0 ? FOOT_L : FOOT_R), n = i - 1; // knee sits just before its foot
      if (on && m > 0.35) {
        const k = 1500 * m * m, c = 55 * m, q = 1 / (1 + h * c + h * h * k);
        VX[i] = (VX[i] + h * k * (f.x - X[i])) * q; VY[i] = (VY[i] + h * k * (f.y + 0.06 * s - Y[i])) * q; VZ[i] = (VZ[i] + h * k * (f.z - Z[i])) * q;
      } else {
        // Paddle in mid-air
        const p = Math.sin(this.time * 11 + f.side * 1.6 + u.seed * 6) * 0.24 * s, k = 90 * m, c = 8 * m, q = 1 / (1 + h * c + h * h * k);
        VX[i] = (VX[i] + h * (k * (X[hip] - cy * f.side * 0.14 * s + sy * p - X[i]) + c * VX[hip])) * q;
        VY[i] = (VY[i] + gy + h * (k * (Y[hip] - 0.72 * s - Y[i]) + c * VY[hip])) * q;
        VZ[i] = (VZ[i] + h * (k * (Z[hip] + sy * f.side * 0.14 * s + cy * p - Z[i]) + c * VZ[hip])) * q;
      }
      const k = 260 * mm, c = 16 * mm, q = 1 / (1 + h * c + h * h * k);
      const tx = (X[hip] + X[i]) / 2 + sy * 0.17 * s - cy * f.side * 0.03 * s, ty = (Y[hip] + Y[i]) / 2 + 0.03, tz = (Z[hip] + Z[i]) / 2 + cy * 0.17 * s + sy * f.side * 0.03 * s;
      VX[n] = (VX[n] + h * (k * (tx - X[n]) + c * VX[hip])) * q;
      VY[n] = (VY[n] + gy * (1 - hold) + h * (k * (ty - Y[n]) + c * VY[hip])) * q;
      VZ[n] = (VZ[n] + h * (k * (tz - Z[n]) + c * VZ[hip])) * q;
    }
  }

  move(u, h) {
    const { x: X, y: Y, z: Z, vx: VX, vy: VY, vz: VZ, ox: OX, oy: OY, oz: OZ, im } = this, b = u.b, len = u.len;
    for (let i = b; i < b + N; i++) {
      if (!im[i]) continue;
      OX[i] = X[i]; OY[i] = Y[i]; OZ[i] = Z[i];
      X[i] += VX[i] * h; Y[i] += VY[i] * h; Z[i] += VZ[i] * h;
    }
    for (let it = 0; it < 2; it++) {
      for (let k = 0; k < 12; k++) {
        const L = len[k]; if (!L) continue;
        const i = b + BONES[k][0], j = b + BONES[k][1], wi = im[i], wj = im[j];
        const dx = X[j] - X[i], dy = Y[j] - Y[i], dz = Z[j] - Z[i], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const c = (d - L) / (d * (wi + wj));
        X[i] += dx * c * wi; Y[i] += dy * c * wi; Z[i] += dz * c * wi;
        X[j] -= dx * c * wj; Y[j] -= dy * c * wj; Z[j] -= dz * c * wj;
      }
      // Keep the head from folding down into the hips.
      const i = b + HEAD, j = b + HIP, L = 0.56 * u.s;
      const dx = X[j] - X[i], dy = Y[j] - Y[i], dz = Z[j] - Z[i], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < L * L) {
        const d = Math.sqrt(d2) || 1e-6, c = (d - L) / (d * (im[i] + im[j])) * 0.4;
        X[i] += dx * c * im[i]; Y[i] += dy * c * im[i]; Z[i] += dz * c * im[i];
        X[j] -= dx * c * im[j]; Y[j] -= dy * c * im[j]; Z[j] -= dz * c * im[j];
      }
    }
  }

  // Bodies shoulder each other aside.
  separate() {
    const { x: X, y: Y, z: Z, im, pairs } = this;
    for (let p = 0; p < pairs.length; p += 2) {
      const a = pairs[p], c = pairs[p + 1];
      const foes = a.alive && c.alive && a.team !== c.team;
      const soft = a.alive && c.alive ? (foes ? 0.16 : 0.35) : 0.12, room = a.muscle > 0.5 && c.muscle > 0.5 ? (foes ? 1.75 : 1.35) : 1;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const m = a.b + BODY[i], n = c.b + BODY[j], R = (BODY_R[i] * a.s + BODY_R[j] * c.s) * room;
        const dx = X[n] - X[m], dy = Y[n] - Y[m], dz = Z[n] - Z[m], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= R * R || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), k = ((R - d) / d) * soft / (im[m] + im[n]);
        X[m] -= dx * k * im[m]; Y[m] -= dy * k * im[m] * 0.3; Z[m] -= dz * k * im[m];
        X[n] += dx * k * im[n]; Y[n] += dy * k * im[n] * 0.3; Z[n] += dz * k * im[n];
      }
    }
  }

  // Ground, walls, friction; then positions become velocities again.
  settle(u, h) {
    const { x: X, y: Y, z: Z, vx: VX, vy: VY, vz: VZ, ox: OX, oy: OY, oz: OZ, im, map } = this, b = u.b, s = u.s;
    const lim = map.limit, floor = map.floor, inv = 1 / h, limp = !u.alive || u.muscle < 0.4;
    const damp = 1 - h * (limp ? 0.5 : 0.25);
    let slam = 0;
    for (let k = 0; k < N; k++) {
      const i = b + k; if (!im[i]) continue;
      const r = RADIUS[k] * s;
      for (const c of u.near) {
        if (Y[i] > c.top + r || Y[i] < c.base - 1) continue;
        const dx = X[i] - c.x, dz = Z[i] - c.z;
        if (c.box) {
          const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c, px = c.hx + r - Math.abs(lx), pz = c.hz + r - Math.abs(lz);
          if (px <= 0 || pz <= 0) continue;
          if (c.top + r - Y[i] < Math.min(px, pz)) { Y[i] = c.top + r; continue; }
          const ox = px < pz ? Math.sign(lx) * px : 0, oz = px < pz ? 0 : Math.sign(lz) * pz;
          X[i] += ox * c.c + oz * c.s; Z[i] += -ox * c.s + oz * c.c;
        } else {
          const R = c.r + r, d2 = dx * dx + dz * dz;
          if (d2 >= R * R) continue;
          const d = Math.sqrt(d2) || 1e-6;
          if (c.top + r - Y[i] < R - d) { Y[i] = c.top + r; continue; }
          X[i] += (dx / d) * (R - d); Z[i] += (dz / d) * (R - d);
        }
      }
      if (Math.abs(X[i]) > lim[0]) X[i] = Math.sign(X[i]) * lim[0];
      if (Math.abs(Z[i]) > lim[1]) Z[i] = Math.sign(Z[i]) * lim[1];
      let g = u.slip ? floor : map.height(X[i], Z[i]);
      if (g < floor) g = floor;
      const pen = g + r - Y[i];
      if (pen > 0) {
        if (pen > 0.7 * s + r) { X[i] = OX[i]; Z[i] = OZ[i]; } // hit the side of a ledge
        else {
          const v = VY[i];
          if (v < slam) slam = v;
          Y[i] = g + r;
          const mu = (k === FOOT_L || k === FOOT_R) && !limp ? 0.2 : 0.75 * (g === floor ? 1 : map.grip(X[i], Z[i]));
          const tx = X[i] - OX[i], tz = Z[i] - OZ[i], t = Math.hypot(tx, tz), c = t > 1e-9 ? Math.min(1, (mu * pen) / t) : 0;
          X[i] -= tx * c; Z[i] -= tz * c;
        }
      }
      let vx = (X[i] - OX[i]) * inv * damp, vy = (Y[i] - OY[i]) * inv * damp, vz = (Z[i] - OZ[i]) * inv * damp;
      const v2 = vx * vx + vy * vy + vz * vz;
      if (v2 > 1600) { const q = 40 / Math.sqrt(v2); vx *= q; vy *= q; vz *= q; }
      VX[i] = vx; VY[i] = vy; VZ[i] = vz;
    }
    if (slam < -8 && u.alive && u.fallCd <= 0 && this.fighting) {
      u.fallCd = 0.7;
      const d = (-slam - 8) * 5 * Math.min(1.5, s);
      this.emit({ t: 'thud', x: X[b + HIP], y: Y[b + HIP], z: Z[b + HIP], power: -slam / 16, s });
      u.limp = Math.max(u.limp, 0.5);
      this.hurt(u, d, u.lastBy || null, 0, 0, 0);
    }
  }

  // ----------------------------------------------------------------- weapons
  strike() {
    const st = this.strikers;
    for (let i = 0; i < st.length; i += 2) {
      const u = st[i];
      if (!u.alive || u.muscle < 0.3) continue;
      const A = u.atk, w = u.def.weapon;
      if (w.len) {
        this.sweep(u, HAND_R, TIP_R, w.radius || 0.06, st[i + 1]);
        if (u.def.dual) this.sweep(u, HAND_L, TIP_L, 0.06, st[i + 1]);
      } else if (A && A.flip) this.sweep(u, ELB_L, HAND_L, 0.1, st[i + 1]);
      else this.sweep(u, ELB_R, HAND_R, 0.1, st[i + 1]);
    }
  }

  // Tests a weapon, as a capsule, against each foe's body. Damage and shove
  // both come from how fast the contact point is really moving.
  sweep(u, i0, i1, rad, foes) {
    const { x: X, y: Y, z: Z, vx: VX, vy: VY, vz: VZ } = this, a = u.b + i0, t = u.b + i1, w = u.def.weapon;
    for (const o of foes) {
      if (!o.alive || (u.hits.get(o.id) || 0) > this.time) continue;
      const reach = u.len[10] + 1.4 * o.s;
      if (Math.abs(X[o.b + HIP] - X[a]) > reach || Math.abs(Z[o.b + HIP] - Z[a]) > reach) continue;
      for (let k = 0; k < HITBOXES.length; k++) {
        const H = HITBOXES[k], p = o.b + H[0], q = o.b + H[1], R = H[2] * o.s + rad * u.s;
        segments(X[a], Y[a], Z[a], X[t], Y[t], Z[t], X[p], Y[p], Z[p], X[q], Y[q], Z[q], seg);
        if (seg[0] > R * R) continue;
        const f = seg[1], g = seg[2];
        let vx = VX[a] + (VX[t] - VX[a]) * f - VX[p] - (VX[q] - VX[p]) * g;
        let vy = VY[a] + (VY[t] - VY[a]) * f - VY[p] - (VY[q] - VY[p]) * g;
        let vz = VZ[a] + (VZ[t] - VZ[a]) * f - VZ[p] - (VZ[q] - VZ[p]) * g;
        const v = Math.hypot(vx, vy, vz);
        if (v < 2.5) continue;
        const px = X[a] + (X[t] - X[a]) * f, py = Y[a] + (Y[t] - Y[a]) * f, pz = Z[a] + (Z[t] - Z[a]) * f;
        const ref = w.charge ? 8 : 8.5 * Math.sqrt(u.s) * w.snap;
        const power = clamp(v / ref, 0.25, 1.35);
        vx = vx / v + Math.sin(u.yaw) * 0.7; vy = vy / v * 0.5 + 0.28; vz = vz / v + Math.cos(u.yaw) * 0.7;
        const n = Math.hypot(vx, vy, vz) || 1;
        u.hits.set(o.id, this.time + (w.charge ? 0.8 : u.def.dual ? 0.16 : 0.45));
        this.land(u, o, H, p, q, g, px, py, pz, vx / n, vy / n, vz / n, w.dmg * power, w.knock * power, w.gear);
        for (const e of [a, t]) { VX[e] *= 0.45; VY[e] *= 0.45; VZ[e] *= 0.45; }
        if (w.charge) { VX[u.b + HIP] *= 0.86; VZ[u.b + HIP] *= 0.86; }
        break;
      }
    }
  }

  // Something struck unit `o` at point p, travelling along d.
  land(by, o, H, i, j, g, px, py, pz, dx, dy, dz, dmg, knock, kind) {
    const facing = -(dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw)), sh = o.def.shield;
    dmg *= H[3] * (0.88 + this.rng() * 0.24);
    if (sh && o.muscle > 0.5 && facing > sh.arc && this.fighting) {
      dmg *= 1 - sh.soak; knock *= 0.7;
      this.emit({ t: 'block', x: px, y: py, z: pz, power: clamp(knock / 6, 0.2, 1) });
    } else this.emit({ t: 'hit', x: px, y: py, z: pz, dx, dy, dz, power: clamp(dmg / 45 + knock / 14, 0.15, 2), team: o.team, kind, head: H[3] > 1, s: o.s });
    this.shove(o, i, j, g, dx, dy, dz, knock);
    if (by && by.def.daze && kind === by.def.weapon.gear && dmg > 8 && !(sh && facing > sh.arc)) { const d = by.def.daze / o.def.poise; if (d > 0.45) o.limp = Math.max(o.limp, d); }
    this.hurt(o, dmg * (1 - o.def.armor), by, dx * knock, dy * knock, dz * knock);
  }

  // Shared push: most of it where the blow landed, the rest through the body.
  shove(o, i, j, g, dx, dy, dz, knock) {
    const { vx: VX, vy: VY, vz: VZ, im } = this, dv = knock / Math.pow(o.mass, 0.85);
    for (let k = 0; k < 11; k++) { const n = o.b + k; VX[n] += dx * dv * 0.75; VY[n] += dy * dv * 0.75; VZ[n] += dz * dv * 0.75; }
    const spot = dv * o.mass * 0.25;
    for (const [n, w] of i === j ? [[i, 1]] : [[i, 1 - g], [j, g]]) {
      const q = Math.min(im[n] * spot * w, dv * 1.6);
      VX[n] += dx * q; VY[n] += dy * q; VZ[n] += dz * q;
    }
    const hit = dv / o.def.poise;
    o.stun = Math.min(1.1, o.stun + hit * 0.13);
    if (hit > 3.6) { o.limp = Math.max(o.limp, clamp(0.25 + hit * 0.085, 0, 1.6)); if (dv * dy > 2) o.air = 0.15; }
  }

  hurt(o, dmg, by, ix, iy, iz) {
    if (!o.alive || !this.fighting) return;
    const d = Math.min(dmg, o.hp);
    o.hp -= dmg; o.flash = clamp(d / (o.maxHp * 0.12), 0.3, 1); o.heat = 1.2;
    this.lastHurt = this.time;
    if (by && by !== o) { o.lastBy = by; if (by.team !== o.team) { by.dealt += d; if (by.def.leech && by.alive) this.drain(by, o, d * by.def.leech); } }
    if (o.hp <= 0) this.kill(o, by, ix, iy, iz);
  }

  drain(u, o, amount) {
    if (u.hp >= u.maxHp) return;
    u.hp = Math.min(u.maxHp, u.hp + amount);
    this.emit({ t: 'drain', x: this.x[u.b + HEAD], y: this.y[u.b + HEAD], z: this.z[u.b + HEAD], fx: this.x[o.b + NECK], fy: this.y[o.b + NECK], fz: this.z[o.b + NECK], team: o.team });
  }

  kill(o, by, ix, iy, iz) {
    if (!o.alive) return;
    o.alive = false; o.hp = 0; o.muscle = 0; o.atk = null; o.player = false;
    this.alive[o.team]--;
    if (!by) by = o.lastBy;
    if (by && by.team !== o.team) by.kills++;
    const b = o.b, X = this.x, Y = this.y, Z = this.z;
    this.emit({ t: 'die', x: X[b + NECK], y: Y[b + NECK], z: Z[b + NECK], team: o.team, s: o.s, u: o, fell: Y[b + HIP] < this.map.killY });
    // A last bit of comedy
    for (let k = 0; k < 3; k++) { this.vx[b + k] += ix * 0.25; this.vy[b + k] += Math.abs(iy) * 0.25 + 1; this.vz[b + k] += iz * 0.25; }
    const w = o.def.weapon;
    const drop = (i, t, gear) => {
      this.addLoose(gear, o, X[b + i], Y[b + i], Z[b + i], X[b + t], Y[b + t], Z[b + t], [this.vx[b + i], this.vy[b + i] + 2, this.vz[b + i]], [this.vx[b + t] * 0.7, this.vy[b + t] * 0.5 + 3, this.vz[b + t] * 0.7]);
      this.im[b + t] = 0; this.ms[b + t] = 0;
    };
    if (w.len) { drop(HAND_R, TIP_R, w.gear); o.len[10] = 0; }
    if (o.def.dual) { drop(HAND_L, TIP_L, w.gear); o.len[11] = 0; }
    if (o.def.hat && o.def.hat !== 'headband' && o.def.hat !== 'ninja') {
      const r = this.rng, s = o.s, q = [this.vx[b] * 0.9 + (r() - 0.5) * 3, this.vy[b] + 4 + r() * 2, this.vz[b] * 0.9 + (r() - 0.5) * 3];
      this.addLoose('hat:' + o.def.hat, o, X[b], Y[b] + 0.1 * s, Z[b], X[b], Y[b] + 0.5 * s, Z[b], q, [q[0] + (r() - 0.5) * 4, q[1], q[2] + (r() - 0.5) * 4]);
    }
    o.dropped = true;
  }

  jump(u, k = 1) {
    if (!u.grounded || u.muscle < 0.6) return false;
    for (let i = 0; i < N; i++) this.vy[u.b + i] += 5.4 * k * Math.sqrt(u.s);
    u.air = 0.22;
    return true;
  }

  leap(u, dx, dz, f) {
    if (!this.jump(u, 0.8)) return;
    for (let i = 0; i < N; i++) { this.vx[u.b + i] += dx * f; this.vz[u.b + i] += dz * f; }
  }

  // ---------------------------------------------------------------- tricks
  // The drummer's beat: friends in earshot speed up until it fades.
  drum(u, dt) {
    u.beatT -= dt;
    if (u.beatT > 0) return;
    u.beatT = 0.6;
    const x = this.x[u.b + HIP], z = this.z[u.b + HIP];
    let heard = 0;
    for (const o of this.around(x, z, u.def.beat)) if (o.alive && o.team === u.team && !o.def.beat) { o.haste = 0.9; heard++; }
    if (heard) this.emit({ t: 'beat', x, y: this.y[u.b + NECK], z, s: u.s });
  }

  // The hammer meets the floor, and the floor passes it on.
  slam(u) {
    const S = u.def.slam, x = this.x[u.b + TIP_R], z = this.z[u.b + TIP_R], y = Math.max(this.map.floor, this.map.height(x, z));
    if (y < this.map.killY) return;
    this.emit({ t: 'slam', x, y, z, r: S.r });
    for (const o of this.around(x, z, S.r + 0.6)) {
      if (o.team === u.team || !o.alive || Math.abs(this.y[o.b + HIP] - y) > 1.6 * o.s) continue;
      const dx = this.x[o.b + HIP] - x, dz = this.z[o.b + HIP] - z, d = Math.hypot(dx, dz) || 0.1, f = clamp(1.2 - d / S.r, 0.25, 1);
      this.land(u, o, HITBOXES[1], o.b + NECK, o.b + HIP, 1, this.x[o.b + HIP], y + 0.2, this.z[o.b + HIP], (dx / d) * 0.6, 0.8, (dz / d) * 0.6, S.dmg * f, S.knock * f, 'slam');
    }
  }

  canDraw(u) {
    const D = u.def.draws;
    return !!D && this.units.reduce((n, o) => n + (o.alive && o.parent === u ? 1 : 0), 0) < D.most;
  }

  // Draws a helper in front of the scribbler, if there is paper to draw on.
  sketch(u) {
    if (!u.alive || !this.canDraw(u)) return;
    if (!this.free.length) { const old = this.units.find((o) => o.parent && o.asleep); if (!old) return; this.remove(old); }
    const { map } = this, hx = this.x[u.b + HIP], hz = this.z[u.b + HIP];
    for (const a of [0, 0.7, -0.7, 1.5, -1.5, 3]) {
      const x = hx + Math.sin(u.yaw + a) * 1.3, z = hz + Math.cos(u.yaw + a) * 1.3;
      if (Math.abs(x) > map.limit[0] - 1 || Math.abs(z) > map.limit[1] - 1 || map.height(x, z) < map.killY || this.inSolid(x, map.height(x, z) + 0.3, z)) continue;
      const o = this.spawn(u.def.draws.type, u.team, x, z);
      if (o) { o.parent = u; o.yaw = o.wantYaw = u.yaw; this.emit({ t: 'sketch', x, y: o.ground, z, team: u.team, s: o.s }); }
      return;
    }
  }

  attack(u, move) {
    if (u.atk || u.cd > 0 || u.muscle < 0.6 || !u.alive) return false;
    const w = u.def.weapon;
    if (!w.attacks.length) return false;
    if (!move && u.def.draws && this.canDraw(u)) move = 'sketch';
    const name = move || w.attacks[u.combo++ % w.attacks.length], a = ATTACKS[name];
    u.atk = { a, name, p: 0, n: 0, fired: false, flip: !!a.left };
    u.cd = (move === 'sketch' ? 2.6 : move === 'drum' ? 0.62 : w.cool) * (0.9 + this.rng() * 0.25);
    u.hits.clear();
    if (a.lunge) {
      const f = a.lunge * 0.42 * Math.sqrt(u.s) * u.grip;
      this.vx[u.b + HIP] += Math.sin(u.yaw) * f; this.vz[u.b + HIP] += Math.cos(u.yaw) * f;
    }
    if (a.hit) this.emit({ t: 'swing', x: this.x[u.b + NECK], y: this.y[u.b + NECK], z: this.z[u.b + NECK], s: u.s, heavy: w.knock > 6, shot: !!u.def.shot });
    return true;
  }

  // ------------------------------------------------------------- projectiles
  fire(u) {
    if (u.def.slam) return this.slam(u);
    if (u.def.draws) return void this.sketches.push(u);
    const S = u.def.shot;
    if (!S) return;
    const { x: X, y: Y, z: Z, rng } = this, b = u.b, at = u.def.weapon.len && S.kind !== 'gust' ? TIP_R : HAND_R;
    const x = X[b + at], y = Y[b + at], z = Z[b + at];
    let yaw = u.yaw, pitch = 0;
    if (u.look && u.look.at) { // a player aims at whatever is under the crosshair
      const t = u.look.at, d = Math.hypot(t.x - x, t.z - z);
      yaw = Math.atan2(t.x - x, t.z - z); pitch = Math.atan2(t.y - y, d) + Math.min(0.5, (S.gravity * Math.min(d, S.range * 0.7)) / (2 * S.speed * S.speed));
    }
    else if (u.target) {
      const t = u.target, tb = t.b;
      let d = Math.hypot(X[tb + NECK] - x, Z[tb + NECK] - z);
      const time = d / S.speed;
      const tx = X[tb + NECK] + this.vx[tb + HIP] * time * 0.85, tz = Z[tb + NECK] + this.vz[tb + HIP] * time * 0.85;
      let ty = Y[tb + NECK] - 0.12 * t.s;
      if (S.kind === 'bomb') ty = t.ground + 0.2;
      d = Math.hypot(tx - x, tz - z); yaw = Math.atan2(tx - x, tz - z);
      const dy = ty - y, v2 = S.speed * S.speed, g = S.gravity;
      if (g) { const q = v2 * v2 - g * (g * d * d + 2 * dy * v2); pitch = q > 0 ? Math.atan((v2 - Math.sqrt(q)) / (g * d)) : 0.7; }
      else pitch = Math.atan2(dy, d);
    }
    const n = S.count || 1;
    for (let i = 0; i < n; i++) {
      const a = yaw + (i - (n - 1) / 2) * (S.fan || 0) + (rng() + rng() - 1) * S.spread * 1.6, p = pitch + (rng() + rng() - 1) * S.spread;
      const c = Math.cos(p) * S.speed;
      this.shots.push({ S, kind: S.kind, by: u, team: u.team, x, y, z, vx: Math.sin(a) * c, vy: Math.sin(p) * S.speed, vz: Math.cos(a) * c, t: 0, done: false, hits: null, left: S.pierce || 1, rest: 0, spin: rng() * 6, aim: S.kind === 'rocket' ? u.target : null });
    }
    if (S.recoil) {
      const r = S.recoil / Math.pow(u.mass, 0.85), dx = -Math.sin(yaw), dz = -Math.cos(yaw);
      for (let k = 0; k < 11; k++) { const f = k < 2 ? 1.2 : k === 2 ? 0.8 : 0.4; this.vx[b + k] += dx * r * f; this.vy[b + k] += r * 0.22 * f; this.vz[b + k] += dz * r * f; }
      u.stun = Math.min(1, u.stun + r * 0.12);
      if (r > 4.5) u.limp = 0.55;
    }
    this.emit({ t: 'fire', kind: S.kind, x, y, z, dx: Math.sin(yaw), dy: Math.sin(pitch), dz: Math.cos(yaw) });
  }

  stepShots(dt) {
    const { x: X, y: Y, z: Z, map, shots } = this;
    for (const p of shots) {
      const S = p.S;
      p.t += dt;
      if (p.kind === 'bomb') { this.rollBomb(p, dt); continue; }
      const ox = p.x, oy = p.y, oz = p.z;
      p.vy -= S.gravity * dt;
      // Paper planes wander; party rockets corkscrew and pick up speed.
      if (p.kind === 'plane' || p.kind === 'rocket') {
        let a = Math.sin(p.t * 6 + p.spin) * dt * (p.kind === 'plane' ? 0.7 : 0.9);
        if (p.aim && p.aim.alive) { // rockets bend towards their target
          const tx = X[p.aim.b + NECK] - p.x, ty = Y[p.aim.b + NECK] - 0.2 - p.y, tz = Z[p.aim.b + NECK] - p.z, v = Math.hypot(p.vx, p.vz);
          a += clamp(wrap(Math.atan2(tx, tz) - Math.atan2(p.vx, p.vz)), -1.3 * dt, 1.3 * dt);
          p.vy += clamp((ty / Math.max(1, Math.hypot(tx, tz))) * v - p.vy, -9 * dt, 9 * dt);
        }
        const c = Math.cos(a), s = Math.sin(a), k = p.kind === 'rocket' ? 1 + dt * 0.7 : 1, vx = p.vx;
        p.vx = (vx * c + p.vz * s) * k; p.vz = (p.vz * c - vx * s) * k; p.vy += Math.cos(p.t * 9 + p.spin) * dt * 2;
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.kind === 'gust') { this.blow(p); if (p.t > 1.15) p.done = true; continue; }
      const v = Math.hypot(p.vx, p.vy, p.vz), dx = p.vx / v, dy = p.vy / v, dz = p.vz / v;
      const step = v * dt, rad = p.kind === 'cannonball' ? 0.24 : 0.05;
      let best = null, bf = 2, bk = 0, bg = 0;
      for (const o of this.around((ox + p.x) / 2, (oz + p.z) / 2, step / 2 + 2.8)) {
        if (o.team === p.team || !o.alive || (p.hits && p.hits.has(o.id))) continue;
        for (let k = 0; k < HITBOXES.length; k++) {
          const H = HITBOXES[k], i = o.b + H[0], j = o.b + H[1], R = H[2] * o.s + rad;
          segments(ox, oy, oz, p.x, p.y, p.z, X[i], Y[i], Z[i], X[j], Y[j], Z[j], seg);
          if (seg[0] < R * R && seg[1] < bf) { best = o; bf = seg[1]; bk = k; bg = seg[2]; }
        }
      }
      // Ground and scenery stop shots too.
      let wall = 2;
      const steps = Math.max(1, Math.ceil(step / 0.4));
      for (let i = 1; i <= steps && wall > 1; i++) {
        const f = i / steps, x = ox + (p.x - ox) * f, y = oy + (p.y - oy) * f, z = oz + (p.z - oz) * f;
        if (y < Math.max(map.floor, map.height(x, z)) || this.inSolid(x, y, z)) wall = f;
      }
      if (p.kind === 'rocket') {
        const f = Math.min(best ? bf : 2, wall);
        if (f <= 1 || p.t > 2.2) {
          const q = Math.min(1, f); p.done = true;
          this.explode(ox + (p.x - ox) * q, oy + (p.y - oy) * q, oz + (p.z - oz) * q, S.radius, S.dmg, S.knock, p.by, p.team);
        }
        continue;
      }
      if (best && bf <= wall && this.parried(p, best, dx, dz)) continue;
      if (best && bf <= wall) {
        const H = HITBOXES[bk], i = best.b + H[0], j = best.b + H[1];
        const x = ox + (p.x - ox) * bf, y = oy + (p.y - oy) * bf, z = oz + (p.z - oz) * bf;
        const sh = best.def.shield, blocked = sh && best.muscle > 0.5 && -(dx * Math.sin(best.yaw) + dz * Math.cos(best.yaw)) > sh.arc;
        this.land(p.by, best, H, i, j, bg, x, y, z, dx, dy + 0.12, dz, S.dmg * clamp(v / S.speed, 0.5, 1.2), S.knock, p.kind);
        if (STICKS[p.kind]) {
          if (blocked) p.done = true;
          else { this.stick(p, best, i, j, bg, x, y, z, dx, dy, dz); p.done = true; }
        } else if (--p.left <= 0) p.done = true;
        else { (p.hits = p.hits || new Set()).add(best.id); p.vx *= 0.82; p.vz *= 0.82; }
      } else if (wall <= 1) {
        p.x = ox + (p.x - ox) * wall; p.y = oy + (p.y - oy) * wall; p.z = oz + (p.z - oz) * wall;
        if (p.kind === 'cannonball' && p.vy < 0 && Math.hypot(p.vx, p.vz) > 6 && !this.inSolid(p.x, p.y, p.z)) {
          p.y = map.height(p.x, p.z) + 0.24; p.vy = Math.abs(p.vy) * 0.4; p.vx *= 0.75; p.vz *= 0.75;
        } else {
          if (STICKS[p.kind]) this.stick(p, null, 0, 0, 0, p.x, p.y, p.z, dx, dy, dz);
          p.done = true;
        }
        this.emit({ t: 'plink', x: p.x, y: p.y, z: p.z, kind: p.kind });
      }
      if (p.t > 6 || p.y < map.floor) p.done = true;
    }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].done) { shots[i] = shots[shots.length - 1]; shots.pop(); }
  }

  // A samurai facing the shot may send it back to whoever fired it.
  parried(p, o, dx, dz) {
    if (!o.def.parry || o.muscle < 0.6 || p.kind === 'cannonball' || -(dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw)) < 0.2 || this.rng() > o.def.parry) return false;
    const { S, by } = p, x = this.x[o.b + HAND_R], y = this.y[o.b + NECK], z = this.z[o.b + HAND_R];
    const tx = this.x[by.b + NECK] - x, tz = this.z[by.b + NECK] - z, d = Math.hypot(tx, tz) || 1, v = S.speed * 0.9, wide = (this.rng() - 0.5) * 0.12;
    p.x = x + (tx / d) * 0.4; p.y = y; p.z = z + (tz / d) * 0.4;
    p.vx = (tx / d + (tz / d) * wide) * v; p.vz = (tz / d - (tx / d) * wide) * v;
    p.vy = ((this.y[by.b + NECK] - 0.15 - y) / d) * v + (S.gravity * d) / v / 2;
    p.team = o.team; p.by = o; p.t = 0; p.hits = null;
    if (!o.atk) this.attack(o, 'slash');
    this.emit({ t: 'block', x, y, z, power: 0.8 });
    return true;
  }

  inSolid(x, y, z) {
    for (const c of this.map.solids) {
      if (y > c.top || y < c.base) continue;
      const dx = x - c.x, dz = z - c.z;
      if (c.box) { if (Math.abs(dx * c.c - dz * c.s) < c.hx && Math.abs(dx * c.s + dz * c.c) < c.hz) return c; }
      else if (dx * dx + dz * dz < c.r * c.r) return c;
    }
    return null;
  }

  stick(p, u, i, j, g, x, y, z, dx, dy, dz) {
    if (this.stuck.length > 260) this.stuck.shift();
    const a = { kind: p.kind, team: p.team, u, i, j, g, x, y, z, dx, dy, dz, spin: p.spin, bx: 0, by: 1, bz: 0, t: this.time };
    if (u) {
      if (++u.stuckN > 9) return;
      const h = i === j ? u.b + NECK : i;
      const X = this.x, Y = this.y, Z = this.z, l = Math.hypot(X[j] - X[h], Y[j] - Y[h], Z[j] - Z[h]) || 1;
      a.h = h; a.bx = (X[j] - X[h]) / l; a.by = (Y[j] - Y[h]) / l; a.bz = (Z[j] - Z[h]) / l;
    }
    this.stuck.push(a);
  }

  rollBomb(p, dt) {
    const map = this.map, r = 0.2;
    p.vy -= p.S.gravity * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.spin += Math.hypot(p.vx, p.vz) * dt * 4;
    const c = this.inSolid(p.x, p.y, p.z);
    if (c) { p.x -= p.vx * dt * 1.5; p.z -= p.vz * dt * 1.5; p.vx *= -0.4; p.vz *= -0.4; }
    const g = map.height(p.x, p.z);
    if (p.y < g + r && p.y > g - 1) {
      p.y = g + r;
      if (p.vy < -2) this.emit({ t: 'plink', x: p.x, y: p.y, z: p.z, kind: 'bomb' });
      p.vy = Math.abs(p.vy) * 0.38;
      const e = 0.25, sx = (map.height(p.x + e, p.z) - map.height(p.x - e, p.z)) / (2 * e), sz = (map.height(p.x, p.z + e) - map.height(p.x, p.z - e)) / (2 * e);
      if (Math.abs(sx) < 3 && Math.abs(sz) < 3) { p.vx -= sx * 12 * dt; p.vz -= sz * 12 * dt; }
      const f = Math.exp(-dt * 3.2); p.vx *= f; p.vz *= f;
    } else if (p.y > g && p.t > 0.12) {
      for (const o of this.around(p.x, p.z, 1.4)) {
        if (o.team === p.team || !o.alive) continue;
        const dy = p.y - this.y[o.b + HIP], dx = p.x - this.x[o.b + HIP], dz = p.z - this.z[o.b + HIP];
        if (Math.abs(dy) < 0.9 * o.s && dx * dx + dz * dz < (0.35 * o.s) ** 2) { p.vx *= -0.2; p.vz *= -0.2; p.t = Math.max(p.t, p.S.fuse - 0.25); break; }
      }
    }
    if (p.t >= p.S.fuse || p.y < map.killY) { p.done = true; this.explode(p.x, p.y, p.z, p.S.radius, p.S.dmg, p.S.knock, p.by); }
  }

  explode(x, y, z, R, dmg, knock, by, party) {
    this.emit({ t: 'boom', x, y, z, r: R, party });
    for (const o of this.units) {
      const b = o.b, dx = this.x[b + HIP] - x, dy = this.y[b + HIP] - y, dz = this.z[b + HIP] - z;
      const d = Math.hypot(dx, dy, dz) - 0.3 * o.s;
      if (d > R * 1.25) continue;
      const f = clamp(1.15 - d / (R * 1.25), 0, 1), q = Math.hypot(dx, dz) || 1;
      if (o.asleep) { o.asleep = false; o.still = 0; o.deadT = 1; }
      const dv = (knock * f) / Math.pow(o.mass, 0.85);
      for (let k = 0; k < N; k++) {
        if (!this.im[b + k]) continue;
        const e = 0.8 + this.rng() * 0.4;
        this.vx[b + k] += (dx / q) * dv * 0.75 * e; this.vy[b + k] += dv * 0.72 * e; this.vz[b + k] += (dz / q) * dv * 0.75 * e;
      }
      if (!o.alive) continue;
      if (dv / o.def.poise > 2.5) { o.limp = Math.max(o.limp, 0.9); o.air = 0.2; }
      this.hurt(o, dmg * f * (1 - o.def.armor) * (by && by.team === o.team ? 0.5 : 1), by, 0, 0, 0);
    }
    for (const l of this.loose) {
      const dx = l.x - x, dz = l.z - z, d = Math.hypot(dx, l.y - y, dz);
      if (d < R) { const v = knock * (1 - d / R); l.vx += (dx / (d || 1)) * v; l.vz += (dz / (d || 1)) * v; l.vy += v; l.ty += 0.01; l.still = 0; l.age = 0; }
    }
  }

  // A travelling ball of wind that scoops people up.
  blow(p) {
    const R = p.S.radius;
    const g = Math.max(this.map.height(p.x, p.z), this.map.killY);
    if (p.y < g + 0.8) p.y = g + 0.8;
    p.hits = p.hits || new Set();
    for (const o of this.around(p.x, p.z, R + 0.6)) {
      if (o.team === p.team || !o.alive || p.hits.has(o.id)) continue;
      const v = Math.hypot(p.vx, p.vz) || 1, H = HITBOXES[1];
      p.hits.add(o.id);
      this.land(p.by, o, H, o.b + NECK, o.b + HIP, 0.5, this.x[o.b + NECK], this.y[o.b + NECK], this.z[o.b + NECK], p.vx / v * 0.75, 0.68, p.vz / v * 0.75, p.S.dmg, p.S.knock, 'gust');
      if (p.S.knock / Math.pow(o.mass, 0.85) / o.def.poise > 3) o.air = 0.25;
    }
  }

  heal(u, o, amount) {
    o.hp = Math.min(o.maxHp, o.hp + amount);
    u.dealt += amount * 0.5;
    this.emit({ t: 'heal', x: this.x[o.b + NECK], y: this.y[o.b + NECK], z: this.z[o.b + NECK], fx: this.x[u.b + TIP_R], fy: this.y[u.b + TIP_R], fz: this.z[u.b + TIP_R], s: o.s });
  }

  // ------------------------------------------- dropped hats and weapons
  addLoose(gear, u, x, y, z, tx, ty, tz, v, w) {
    if (this.loose.length > 170) this.loose.shift();
    const len = Math.hypot(tx - x, ty - y, tz - z) || 0.3;
    this.loose.push({ gear, team: u.team, s: u.s, len, x, y, z, tx, ty, tz, vx: v[0], vy: v[1], vz: v[2], wx: w[0], wy: w[1], wz: w[2], still: 0, age: 0, fx: u.fx, fz: u.fz });
  }

  stepLoose(dt) {
    const map = this.map;
    for (const l of this.loose) {
      if (l.still > 0.4) continue;
      l.age += dt;
      const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, r = l.gear[0] === 'h' && l.gear[3] === ':' ? 0.06 * l.s : 0.05 * l.s;
      let mv = 0;
      for (let i = 0; i < n; i++) {
        l.vy -= G * h; l.wy -= G * h;
        const ax = l.x, ay = l.y, az = l.z, bx = l.tx, by = l.ty, bz = l.tz;
        l.x += l.vx * h; l.y += l.vy * h; l.z += l.vz * h; l.tx += l.wx * h; l.ty += l.wy * h; l.tz += l.wz * h;
        const dx = l.tx - l.x, dy = l.ty - l.y, dz = l.tz - l.z, d = Math.hypot(dx, dy, dz) || 1e-6, c = (d - l.len) / d / 2;
        l.x += dx * c; l.y += dy * c; l.z += dz * c; l.tx -= dx * c; l.ty -= dy * c; l.tz -= dz * c;
        let g = Math.max(map.floor, map.height(l.x, l.z)), A = 1, B = 1;
        if (l.y < g + r && l.y > g - 1) { l.y = g + r; A = 0.9; }
        g = Math.max(map.floor, map.height(l.tx, l.tz));
        if (l.ty < g + r && l.ty > g - 1) { l.ty = g + r; B = 0.9; }
        l.vx = ((l.x - ax) / h) * A; l.vy = (l.y - ay) / h; l.vz = ((l.z - az) / h) * A;
        l.wx = ((l.tx - bx) / h) * B; l.wy = (l.ty - by) / h; l.wz = ((l.tz - bz) / h) * B;
        mv = Math.abs(l.vx) + Math.abs(l.vz) + Math.abs(l.vy) + Math.abs(l.wx) + Math.abs(l.wz) + Math.abs(l.wy);
      }
      l.still = mv < 0.5 ? l.still + dt : 0;
      if (l.age > 9) l.still = 1;
    }
  }
}

// Eased keyframes. Time 0 is the resting pose, time 1 returns to it.
const mix = [0, 0, 0, 0, 0, 0];
function sample(keys, p, rest, restDir, flip) {
  let t0 = 0, t1 = 1, a = null, b = null;
  for (const k of keys) { if (k[0] <= p) { a = k; t0 = k[0]; } else { b = k; t1 = k[0]; break; } }
  const f = smooth(0, 1, (p - t0) / (t1 - t0 || 1));
  for (let i = 0; i < 6; i++) {
    const r = i < 3 ? (flip && i === 0 ? Math.abs(rest[0]) : rest[i]) : restDir[i - 3];
    mix[i] = (a ? a[i + 1] : r) * (1 - f) + (b ? b[i + 1] : r) * f;
  }
  return mix;
}
