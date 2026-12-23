// What each fighter wants to do. Brains only steer and pull the trigger;
// whether a swing connects is up to the physics.
import { HIP, NECK, clamp, wrap } from './body.js';

const way = [0, 0];

export function think(W, u, dt) {
  if (W.winner >= 0) { u.mx = u.mz = 0; u.target = null; if (u.team === W.winner) u.cheer = 1; return; }
  u.scan -= dt;
  const role = u.def.role;
  if (role === 'medic' && medic(W, u)) return;
  if (role === 'drummer' && drummer(W, u)) return;
  if (!u.target || !u.target.alive || u.scan <= 0) { u.scan = 0.35 + W.rng() * 0.3; pick(W, u); }
  if (!u.target) { u.mx = u.mz = 0; return; }
  if (role === 'charge') charge(W, u, dt);
  else if (role === 'scribbler' && scribble(W, u)) return;
  else engage(W, u, role === 'ranged');
}

function pick(W, u) {
  const X = W.x, Z = W.z, x = X[u.b + HIP], z = Z[u.b + HIP], far = u.def.shot;
  let best = null, score = 1e9;
  for (const o of W.units) {
    if (!o.alive || o.team === u.team) continue;
    const dx = X[o.b + HIP] - x, dz = Z[o.b + HIP] - z;
    let d = Math.sqrt(dx * dx + dz * dz) - o.s * 0.3;
    // Spread out rather than all piling on one poor soul.
    d += (o.chasers - (u.target === o ? 1 : 0)) * (far ? 0.25 : 0.85) / o.s;
    if (u.target === o) d -= 1.2;
    if (u.def.role === 'charge') d = Math.abs(d - 9) + Math.abs(wrap(Math.atan2(dx, dz) - u.yaw)) * 2.5;
    if (d < score) { score = d; best = o; }
  }
  u.target = best;
}

// Head for a spot, going round holes, scenery and cliffs.
function steer(W, u, tx, tz, pace) {
  const x = W.x[u.b + HIP], z = W.z[u.b + HIP], map = W.map;
  let direct = true;
  if (map.route && map.route(x, z, tx, tz, way)) { tx = way[0]; tz = way[1]; pace = 1; direct = false; }
  let dx = tx - x, dz = tz - z;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  for (const c of map.solids) {
    const cx = c.x - x, cz = c.z - z, R = c.reach + 0.55 * u.s, along = cx * dx + cz * dz;
    if (along < 0 || along > R + 2 || along > d) continue;
    const side = cx * dz - cz * dx; // which side of our path it sits on
    if (Math.abs(side) > R) continue;
    const s = side > 0 ? -1 : 1, k = 1.3 * (1 - Math.abs(side) / (R * 1.3));
    dx += dz * s * k; dz += -dx * s * k;
    const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
  }
  const ok = (ax, az) => map.height(x + ax * 0.75 * u.s, z + az * 0.75 * u.s) > map.killY;
  if (!ok(dx, dz)) {
    let found = false;
    for (const a of [0.5, -0.5, 1, -1, 1.5, -1.5]) {
      const c = Math.cos(a), s = Math.sin(a), ax = dx * c + dz * s, az = dz * c - dx * s;
      if (ok(ax, az)) { dx = ax; dz = az; found = true; break; }
    }
    if (!found) pace = 0;
  }
  u.mx = dx * pace; u.mz = dz * pace;
  return direct;
}

function engage(W, u, ranged) {
  const { x: X, y: Y, z: Z } = W, t = u.target, b = u.b, o = t.b;
  const dx = X[o + HIP] - X[b + HIP], dz = Z[o + HIP] - Z[b + HIP], d = Math.hypot(dx, dz) || 0.01;
  const S = u.def.shot, face = Math.atan2(dx, dz), aim = t.s > u.s * 1.6 ? HIP : NECK;
  u.wantYaw = face;
  u.pitch = clamp(Math.atan2(Y[o + aim] - 0.08 - Y[b + NECK], d), -0.9, 0.7);
  const near = (t.s - 1) * 0.18;
  if (ranged) {
    const arc = S.gravity ? Math.min(0.6, (S.gravity * d) / (2 * S.speed * S.speed)) : 0;
    u.pitch += arc;
    const gap = W.map.route && W.map.route(X[b + HIP], Z[b + HIP], X[o + HIP], Z[o + HIP], way);
    if (d > S.range * (u.atk ? 1.1 : 0.92)) steer(W, u, X[o + HIP], Z[o + HIP], 1);
    else if (d < 3.2 && !gap && u.def.speed > 3.1 && !u.atk) { steer(W, u, X[b + HIP] - dx, Z[b + HIP] - dz, 0.7); }
    else if (u.def.id === 'ninja') steer(W, u, X[b + HIP] + dz * u.strafe, Z[b + HIP] - dx * u.strafe, 0.55);
    else { u.mx = u.mz = 0; }
    if (d < S.range && Math.abs(wrap(face - u.yaw)) < 0.25 && u.grounded) W.attack(u);
    if (u.def.leap && W.rng() < 0.004) { u.strafe = -u.strafe; W.leap(u, dz / d * u.strafe, -dx / d * u.strafe, 2.5); }
    return;
  }
  const reach = u.reach + near;
  const swinging = !!u.atk;
  let direct = true;
  if (d > reach * 0.72) direct = steer(W, u, X[o + HIP], Z[o + HIP], swinging ? 0.55 : 1);
  else if (d < reach * 0.5 && u.def.weapon.len > 0.4 && !swinging) steer(W, u, X[b + HIP] - dx, Z[b + HIP] - dz, 0.55);
  else { u.mx = u.mz = 0; }
  if (!direct && d > reach) u.wantYaw = Math.atan2(u.mx, u.mz);
  if (d < reach && Math.abs(wrap(face - u.yaw)) < 0.5 && u.grounded) W.attack(u);
  if (u.def.leap && !swinging && d > reach * 1.5 && d < 5.5 * u.s && u.cd < 0.2 && u.grounded && W.rng() < 0.06 && direct) {
    const lx = X[b + HIP] + dx / d * 3, lz = Z[b + HIP] + dz / d * 3;
    if (W.map.height(lx, lz) > W.map.killY) W.leap(u, dx / d, dz / d, 3.4);
  }
}

// Lancers ride straight through, then wheel round for another go.
function charge(W, u, dt) {
  const { x: X, y: Y, z: Z } = W, t = u.target, b = u.b, o = t.b;
  const dx = X[o + HIP] - X[b + HIP], dz = Z[o + HIP] - Z[b + HIP], d = Math.hypot(dx, dz) || 0.01;
  u.pitch = clamp(Math.atan2(Y[o + NECK] - 0.15 - Y[b + NECK], Math.max(d, 1.5)), -0.5, 0.5);
  if (u.overrun > 0) {
    u.overrun -= dt;
    const ax = X[b + HIP] + Math.sin(u.yaw) * 4, az = Z[b + HIP] + Math.cos(u.yaw) * 4;
    if (Math.abs(ax) > W.map.limit[0] - 4 || Math.abs(az) > W.map.limit[1] - 4 || W.map.height(ax, az) < W.map.killY) u.overrun = 0;
    steer(W, u, ax, az, 1);
    u.wantYaw = u.yaw;
    if (u.overrun <= 0) u.scan = 0;
    return;
  }
  const direct = steer(W, u, X[o + HIP], Z[o + HIP], 1);
  u.wantYaw = direct ? Math.atan2(dx, dz) : Math.atan2(u.mx, u.mz);
  if (d < 1.5 + t.s * 0.5) u.overrun = 0.9 + W.rng() * 0.5;
}

const range = (W, u, o) => Math.hypot(W.x[o.b + HIP] - W.x[u.b + HIP], W.z[o.b + HIP] - W.z[u.b + HIP]);

// Keeps step just behind the nearest friend who is doing some real fighting.
function drummer(W, u) {
  let pal = null, near = 1e9, foe = 1e9;
  for (const o of W.units) {
    if (!o.alive || o === u) continue;
    const d = range(W, u, o);
    if (o.team !== u.team) { if (d < foe) foe = d; } else if (o.def.role !== 'medic' && o.def.role !== 'drummer' && d < near) { near = d; pal = o; }
  }
  if (!pal || foe < 1.6) return false; // on their own, or cornered: use the sticks
  const x = W.x[pal.b + HIP], z = W.z[pal.b + HIP];
  if (near > 2.6) steer(W, u, x, z, 1); else { u.mx = u.mz = 0; }
  u.wantYaw = Math.atan2(x - W.x[u.b + HIP], z - W.z[u.b + HIP]); u.pitch = 0;
  if (near < u.def.beat) W.attack(u, 'drum');
  return true;
}

// Stays well back and keeps drawing; only fights when somebody gets close.
function scribble(W, u) {
  const t = u.target, d = range(W, u, t), dx = W.x[t.b + HIP] - W.x[u.b + HIP], dz = W.z[t.b + HIP] - W.z[u.b + HIP];
  if (d < 2.4) return false;
  if (!W.canDraw(u)) { if (d < 6) { u.wantYaw = Math.atan2(dx, dz); u.mx = u.mz = 0; return true; } return false; }
  u.wantYaw = Math.atan2(dx, dz); u.pitch = 0;
  u.mx = u.mz = 0; W.attack(u);
  return true;
}

function medic(W, u) {
  const { x: X, z: Z } = W, x = X[u.b + HIP], z = Z[u.b + HIP];
  let hurt = null, worst = 0.93, pal = null, near = 1e9;
  for (const o of W.units) {
    if (!o.alive || o.team !== u.team || o === u || o.def.role === 'medic') continue;
    const d = Math.hypot(X[o.b + HIP] - x, Z[o.b + HIP] - z);
    if (d < near) { near = d; pal = o; }
    const f = o.hp / o.maxHp + d * 0.03;
    if (f < worst && o.hp < o.maxHp) { worst = f; hurt = o; }
  }
  if (!pal) return false; // on their own: fight with the stick
  const t = hurt || pal, dx = X[t.b + HIP] - x, dz = Z[t.b + HIP] - z, d = Math.hypot(dx, dz) || 0.01;
  u.wantYaw = Math.atan2(dx, dz); u.pitch = 0.1;
  if (d > (hurt ? 4 : 3)) steer(W, u, X[t.b + HIP], Z[t.b + HIP], 1);
  else { u.mx = u.mz = 0; }
  if (hurt && d < 5 && u.cd <= 0 && u.muscle > 0.6) {
    u.cd = 1.5;
    W.heal(u, hurt, u.def.heal);
    u.cheer = 0.25;
  }
  return true;
}
