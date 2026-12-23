import test from 'node:test';
import assert from 'node:assert/strict';
import { World, PER_SIDE } from '../src/sim/world.js';
import { MAPS, mapById } from '../src/sim/maps.js';
import { UNIT_LIST } from '../src/sim/units.js';
import { N, BONES, HIP, NECK } from '../src/sim/body.js';
import { deploy, battle } from './tools.mjs';

test('every fighter stands up straight and stays on its mark', () => {
  const W = new World(mapById('meadow'), 1);
  UNIT_LIST.forEach((d, i) => W.spawn(d.id, i % 2, (i % 2 ? 1 : -1) * (5 + i * 0.9), d.size > 2 ? -3 : 3));
  for (let i = 0; i < 240; i++) W.step(1 / 60);
  for (const u of W.units) {
    assert.ok(Math.abs(W.y[u.b + HIP] - u.ground - u.stand) < 0.12 * u.s, `${u.type} hips`);
    assert.ok(W.y[u.b + NECK] - W.y[u.b + HIP] > 0.42 * u.s, `${u.type} back`);
    assert.ok(Math.hypot(W.x[u.b + HIP] - u.x0, W.z[u.b + HIP] - u.z0) < 0.3, `${u.type} drifted`);
  }
});

test('a crowded battle never tears bodies apart or produces NaN', () => {
  const W = new World(mapById('notebook'), 4);
  deploy(W, 0, { clubber: 20, giant: 2, bomber: 6, windmage: 3 }); deploy(W, 1, { berserker: 12, cannoneer: 4, lancer: 6, ninja: 8 });
  W.fighting = true;
  for (let i = 0; i < 900; i++) {
    W.step(i % 3 ? 1 / 60 : 1 / 30); W.events.length = 0;
    if (i % 30) continue;
    for (const u of W.units) {
      for (let k = 0; k < N; k++) assert.ok(Number.isFinite(W.x[u.b + k] + W.y[u.b + k] + W.z[u.b + k]), `${u.type} point ${k}`);
      BONES.forEach(([a, b], k) => { if (u.len[k]) assert.ok(Math.hypot(W.x[u.b + a] - W.x[u.b + b], W.y[u.b + a] - W.y[u.b + b], W.z[u.b + a] - W.z[u.b + b]) < u.len[k] * 1.5 + 0.12, `${u.type} bone ${k}`); });
    }
  }
});

test('battles finish on every map', () => {
  for (const m of MAPS) {
    const r = battle(m.id, { clubber: 6, archer: 4, swordsman: 3 }, { brawler: 6, spearman: 5, bulwark: 2 }, 3);
    assert.ok(r.winner === 0 || r.winner === 1, m.id);
    assert.equal(r.W.alive[1 - r.winner], 0);
  }
});

test('people get knocked off the ruler bridge', () => {
  const r = battle('bridge', { clubber: 10, windmage: 2 }, { brawler: 14 }, 2);
  assert.ok(r.W.units.filter((u) => !u.alive && r.W.y[u.b + HIP] < -5).length >= 3);
});

test('neither side of a map has an edge', () => {
  let red = 0;
  for (let s = 1; s <= 24; s++) if (battle('notebook', { clubber: 5, archer: 2 }, { clubber: 5, archer: 2 }, s).winner === 0) red++;
  assert.ok(red >= 5 && red <= 19, `red won ${red} of 24 mirror matches`);
});

test('armies that cannot hurt each other end in a draw', () => {
  const W = new World(mapById('notebook'), 1);
  W.spawn('runt', 0, -10, 0); W.spawn('runt', 1, 10, 0);
  for (const u of W.units) u.player = true; // nobody at the wheel
  W.fighting = true;
  for (let i = 0; i < 41 * 30 && W.winner < 0; i++) W.step(1 / 30);
  assert.equal(W.winner, 2);
});

test('slots are recycled when fighters are erased', () => {
  const W = new World(mapById('notebook'), 1);
  for (let i = 0; i < 1000; i++) { const u = W.spawn('runt', i % 2, i % 2 ? 9 : -9, 0); assert.ok(u); W.remove(u); }
  assert.deepEqual(W.alive, [0, 0]); assert.ok(PER_SIDE * 2 <= W.free.length);
});
