import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, CHAPTERS, isOpen, starsFor, formation, randomArmy, giveOrders, guardSpot } from '../src/sim/levels.js';
import { UNITS } from '../src/sim/units.js';
import { MAPS, mapById } from '../src/sim/maps.js';
import { random } from '../src/sim/body.js';
import { World } from '../src/sim/world.js';
import { battle, deploy } from './tools.mjs';

const cost = (a) => Object.entries(a).reduce((s, [t, n]) => s + UNITS[t].cost * n, 0);

// One army per level that is cheap enough for three stars and can win.
const SOLUTIONS = [
  { spearman: 1, clubber: 1, runt: 1 }, { bulwark: 1, swordsman: 1, runt: 3 }, { ninja: 1, swordsman: 2 },
  { bomber: 1, swordsman: 2, medic: 1 }, { swordsman: 5, runt: 7 }, { lancer: 1, bomber: 1, bulwark: 1, archer: 1 },
  { knight: 2, musketeer: 1, swordsman: 2 }, { swordsman: 4, spearman: 5 }, { berserker: 5, spearman: 3, clubber: 7 },
  { lancer: 3, swordsman: 3, brawler: 1 }, { bulwark: 4, swordsman: 8, archer: 3 }, { ninja: 5, bulwark: 12 },
  { clubber: 14, runt: 16 }, { bulwark: 5, brawler: 6 }, { ninja: 3, swordsman: 5, spearman: 2 },
  { spearman: 7, clubber: 6, brawler: 4, runt: 11 }, { ninja: 13, archer: 17 },
];

LEVELS.forEach((l, i) => test(`level ${i + 1}, ${l.name}, can be won with three stars`, () => {
  assert.equal(starsFor(l, cost(SOLUTIONS[i])), 3);
  let won = false;
  for (let s = 1; s <= 14 && !won; s++) won = battle(l.map, SOLUTIONS[i], l.foe, s, 90, 1 / 60, l).winner === 0;
  assert.ok(won);
}));

test('formations fit on every map', () => {
  for (const m of MAPS) for (const team of [0, 1]) for (const l of LEVELS) {
    for (const u of formation(mapById(m.id), team, l.foe)) assert.equal(m.side(u.x, u.z), team, `${m.id} ${u.t} at ${u.x},${u.z}`);
  }
});

test('random armies stay on budget', () => {
  const r = random(5);
  for (let i = 0; i < 500; i++) { const ink = 400 + r() * 5000, a = randomArmy(ink, r); assert.ok(cost(a) <= ink && cost(a) > 0); }
});

// A bare battle under one special order, with nobody having to be any good at fighting.
const ordered = (level, red, blue) => {
  const W = new World(mapById('notebook'), 3);
  for (const g of guardSpot(level, W.map)) W.spawn(g.t, 0, g.x, g.z);
  deploy(W, 0, red, guardSpot(level, W.map)); deploy(W, 1, blue);
  giveOrders(W, level); W.fighting = true;
  return W;
};
const run = (W, s) => { for (let i = 0; i < s * 60 && W.winner < 0; i++) W.step(1 / 60); };
const fell = (W, u) => W.kill(u, null, 0, 0, 0);

test('a second wave arrives on time, and beating the first early does not end the battle', () => {
  const level = { wave: { at: 2, foe: { runt: 3 } } };
  const W = ordered(level, { runt: 1 }, { runt: 1 });
  run(W, 1.8); assert.equal(W.alive[1], 1);
  run(W, 0.4); assert.equal(W.alive[1], 4);
  const V = ordered({ wave: { at: 60, foe: { runt: 3 } } }, { runt: 1 }, { runt: 1 });
  fell(V, V.units.find((u) => u.team === 1)); run(V, 0.1);
  assert.equal(V.winner, -1); assert.equal(V.alive[1], 3);
});

test('losing the guarded fighter loses the battle', () => {
  const W = ordered({ guard: 'king' }, { runt: 5 }, { runt: 1 });
  fell(W, W.orders.guard); run(W, 0.1);
  assert.equal(W.winner, 1);
});

test('holding out until the time is up wins the battle', () => {
  const W = ordered({ hold: 1 }, { bulwark: 3 }, { bulwark: 3 });
  run(W, 0.9); assert.equal(W.winner, -1);
  run(W, 0.2); assert.equal(W.winner, 0); assert.equal(W.alive[1], 3);
});

test('second waves and guarded fighters fit on their maps', () => {
  for (const l of LEVELS) {
    const m = mapById(l.map), W = new World(m, 1);
    giveOrders(W, { ...l, guard: null });
    for (const u of W.orders.wave ? W.orders.wave.list : []) assert.ok(m.side(u.x, u.z) === 1 && m.clear(u.x, u.z, 0.3), `${l.name}: ${u.t} at ${u.x},${u.z}`);
    for (const g of guardSpot(l, m)) assert.ok(m.side(g.x, g.z) === 0 && m.clear(g.x, g.z, 0.4), l.name);
  }
});

test('chapters cover every level, and open one battle at a time', () => {
  assert.equal(CHAPTERS[0].from, 0); assert.equal(CHAPTERS.at(-1).to, LEVELS.length);
  CHAPTERS.slice(1).forEach((c, i) => assert.equal(c.from, CHAPTERS[i].to));
  assert.deepEqual(LEVELS.map((_, i) => i).filter((i) => isOpen(i, {})), CHAPTERS.map((c) => c.from));
  assert.ok(isOpen(13, { 12: 1 })); assert.ok(!isOpen(14, { 12: 1 }));
});
