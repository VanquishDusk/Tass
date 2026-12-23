// Battlefields. height() is the ground, grip() is how much feet hold on to it.
// Layouts mirror left to right so neither side gets the better half.
import { clamp, smooth, random } from './body.js';

const mirror = (list) => list.flatMap((c) => (Math.abs(c.x) < 0.01 ? [c] : [c, { ...c, x: -c.x, yaw: -(c.yaw || 0), twin: true }]));

function finish(map) {
  map.solids = map.solids || [];
  for (const s of map.solids) {
    s.base = map.height(s.x, s.z);
    s.top = s.base + s.h;
    if (s.box) { s.c = Math.cos(s.yaw || 0); s.s = Math.sin(s.yaw || 0); s.reach = Math.hypot(s.hx, s.hz); }
    else s.reach = s.r;
  }
  map.grip = map.grip || (() => 1);
  map.killY = map.killY ?? -14;
  map.floor = map.floor ?? -40;
  // Which team may deploy here, or -1.
  map.side = (x, z) => {
    const a = Math.abs(x);
    if (a < map.zone.inner || a > map.zone.outer || Math.abs(z) > map.zone.depth) return -1;
    return x < 0 ? 0 : 1;
  };
  map.clear = (x, z, r) => {
    if (map.height(x, z) < map.killY) return false;
    for (const s of map.solids) {
      let dx = x - s.x, dz = z - s.z;
      if (s.box) {
        const lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c;
        dx = Math.max(0, Math.abs(lx) - s.hx); dz = Math.max(0, Math.abs(lz) - s.hz);
        if (dx * dx + dz * dz < r * r) return false;
      } else if (dx * dx + dz * dz < (s.r + r) ** 2) return false;
    }
    return true;
  };
  return map;
}

function notebook() {
  const PX = 27, PZ = 17;
  return finish({
    id: 'notebook', name: 'Notebook', note: 'Flat and fair, on an open exercise book',
    limit: [44, 28], zone: { inner: 2.5, outer: 25, depth: 15 }, page: [PX, PZ],
    height(x, z) {
      const a = Math.abs(x);
      if (a > 45 || Math.abs(z) > 29) return -40;
      if (a > PX || Math.abs(z) > PZ) return 0;
      return 0.3 + 0.55 * smooth(0, 2, a) * (1 - smooth(2, 9, a));
    },
    solids: mirror([
      { kind: 'eraser', box: true, x: 11, z: -10.5, hx: 1.9, hz: 0.95, h: 1.05, yaw: 0.35 },
      { kind: 'paperball', x: 15.5, z: 10.5, r: 1.15, h: 1.9 },
      { kind: 'paperball', x: 6.4, z: 12.6, r: 0.8, h: 1.3 },
    ]),
  });
}

function meadow() {
  const height = (x, z) => {
    const a = Math.abs(x);
    const r = Math.hypot(x, z * 1.15);
    return 1.1 * Math.cos(a * 0.17) * Math.cos(z * 0.15) + 0.7 * Math.sin(a * 0.29 + 0.6) * Math.sin(z * 0.24 + 1)
      + 7 * smooth(33, 52, r);
  };
  const rnd = random(11);
  const trees = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI - Math.PI / 2;
    const r = 30 + rnd() * 12;
    trees.push({ kind: 'tree', x: Math.max(1, Math.cos(a) * r), z: Math.sin(a) * r * 0.82, r: 0.4, h: 4 + rnd() * 2, v: rnd() });
  }
  return finish({
    id: 'meadow', name: 'Meadow', note: 'Rolling hills. Archers like the high ground',
    limit: [46, 40], zone: { inner: 2.5, outer: 24, depth: 16 }, height,
    solids: mirror([
      { kind: 'tree', x: 8.5, z: -8.5, r: 0.42, h: 5, v: 0.3 },
      { kind: 'tree', x: 17, z: 11.5, r: 0.42, h: 4.6, v: 0.7 },
      { kind: 'rock', x: 5.5, z: 7.5, r: 1.15, h: 1.3, v: 0.2 },
      { kind: 'rock', x: 14, z: -13, r: 0.9, h: 1, v: 0.6 },
      ...trees,
    ]),
  });
}

function bridge() {
  const EDGE = 7, BZ = 6, BW = 1.75, DEEP = -22;
  return finish({
    id: 'bridge', name: 'Ruler bridge', note: 'Two rulers over a long drop. Mind the gap',
    limit: [60, 50], zone: { inner: 8, outer: 27, depth: 13.5 }, killY: -5, floor: DEEP,
    gap: { edge: EDGE, z: BZ, w: BW, far: 29, depth: 15 },
    height(x, z) {
      const a = Math.abs(x), b = Math.abs(z);
      if (a >= EDGE && a <= 29 && b <= 15) return 0;
      if (a < EDGE && Math.abs(b - BZ) < BW) return 0.14;
      return DEEP;
    },
    // Sends walkers to a ruler when their target is on the other side.
    route(x, z, tx, tz, out) {
      const over = Math.abs(x) < EDGE + 0.3;
      if (over ? Math.abs(tx - x) < 2.5 && Math.abs(tz - z) < 2 : x * tx > 0 && Math.abs(tx) > EDGE) return false;
      const lane = over ? Math.sign(z || 1) * BZ : (Math.abs(tx) < EDGE ? Math.sign(tz || 1) : Math.sign(z || 1)) * BZ;
      const dir = over ? Math.sign((Math.abs(tx - x) < 1.5 ? x : tx - x) || 1) : -Math.sign(x);
      if (!over && Math.abs(z - lane) > BW * 0.6) {
        out[0] = -dir * (EDGE + 1.3); out[1] = lane + clamp(z - lane, -0.9, 0.9);
        if (Math.abs(z - lane) < BW * 1.3 && Math.abs(x) < EDGE + 2) out[0] = -dir * (EDGE + 0.6);
      } else { out[0] = x + dir * 4; out[1] = lane + clamp(z - lane, -0.8, 0.8); }
      return true;
    },
    solids: mirror([
      { kind: 'die', box: true, x: 15, z: 0, hx: 0.9, hz: 0.9, h: 1.8, yaw: 0.4 },
    ]),
  });
}

function pond() {
  const RX = 15, RZ = 11.5;
  const height = (x, z) => {
    const e = Math.hypot(x / RX, z / RZ);
    const r = Math.hypot(x, z * 1.15);
    return 0.95 * smooth(1, 1.45, e) + 0.35 * smooth(1.1, 1.6, e) * Math.sin(Math.abs(x) * 0.4) * Math.cos(z * 0.35) + 6 * smooth(32, 50, r);
  };
  const rnd = random(5);
  const pines = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI - Math.PI / 2;
    const r = 28 + rnd() * 13;
    pines.push({ kind: 'pine', x: Math.max(1.5, Math.cos(a) * r), z: Math.sin(a) * r * 0.84, r: 0.4, h: 4 + rnd() * 2.4, v: rnd() });
  }
  return finish({
    id: 'pond', name: 'Frozen pond', note: 'No grip on the ice. Every shove goes twice as far',
    limit: [46, 40], zone: { inner: 2.5, outer: 24, depth: 15 }, height, ice: [RX, RZ],
    grip: (x, z) => (Math.hypot(x / RX, z / RZ) < 1 ? 0.14 : 0.9),
    solids: mirror([
      { kind: 'pine', x: 18.5, z: -11, r: 0.42, h: 4.8, v: 0.3 },
      { kind: 'snowman', x: 19, z: 10, r: 0.85, h: 2.4 },
      ...pines,
    ]),
  });
}

export const MAPS = [notebook(), meadow(), bridge(), pond()];
export const mapById = (id) => MAPS.find((m) => m.id === id) || MAPS[0];
