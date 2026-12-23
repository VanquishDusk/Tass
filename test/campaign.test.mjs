import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, starsFor, formation, randomArmy } from '../src/sim/levels.js';
import { UNITS } from '../src/sim/units.js';
import { MAPS, mapById } from '../src/sim/maps.js';
import { random } from '../src/sim/body.js';
import { battle } from './tools.mjs';

const cost = (a) => Object.entries(a).reduce((s, [t, n]) => s + UNITS[t].cost * n, 0);

// One army per level that is cheap enough for three stars and can win.
const SOLUTIONS = [
  { spearman: 1, clubber: 1, runt: 1 }, { bulwark: 1, swordsman: 1, runt: 3 }, { ninja: 1, swordsman: 2 },
  { bomber: 1, swordsman: 2, medic: 1 }, { swordsman: 5, runt: 7 }, { lancer: 1, bomber: 1, bulwark: 1, archer: 1 },
  { knight: 2, musketeer: 1, swordsman: 2 }, { swordsman: 4, spearman: 5 }, { berserker: 5, spearman: 3, clubber: 7 },
  { lancer: 3, swordsman: 3, brawler: 1 }, { bulwark: 4, swordsman: 8, archer: 3 }, { ninja: 5, bulwark: 12 },
];

LEVELS.forEach((l, i) => test(`level ${i + 1}, ${l.name}, can be won with three stars`, () => {
  assert.equal(starsFor(l, cost(SOLUTIONS[i])), 3);
  let won = false;
  for (let s = 1; s <= 14 && !won; s++) won = battle(l.map, SOLUTIONS[i], l.foe, s, 90).winner === 0;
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
