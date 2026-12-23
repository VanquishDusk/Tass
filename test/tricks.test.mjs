import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { mapById } from '../src/sim/maps.js';
import { UNITS, UNIT_LIST, GROUPS } from '../src/sim/units.js';
import { STANCES, ATTACKS } from '../src/sim/poses.js';
import { HIP } from '../src/sim/body.js';

const arena = (...units) => {
  const W = new World(mapById('notebook'), 7), list = units.map(([t, team, x, z = 0]) => W.spawn(t, team, x, z));
  for (let i = 0; i < 30; i++) W.step(1 / 60);
  W.fighting = true;
  return [W, ...list];
};
const run = (W, s, each) => { for (let i = 0; i < s * 60; i++) { W.step(1 / 60); if (each) each(W.events); W.events.length = 0; } };
const idle = (...u) => u.forEach((o) => { o.player = true; });

test('every fighter has a stance, moves and a group', () => {
  for (const u of UNIT_LIST) {
    assert.ok(STANCES[u.stance], u.id); assert.ok(GROUPS.some((g) => g.id === u.group), u.id);
    for (const a of u.weapon.attacks) assert.ok(ATTACKS[a], `${u.id} ${a}`);
  }
});

test('a drummer speeds up friends in earshot and nobody else', () => {
  const [W, , pal, far, foe] = arena(['drummer', 0, -8], ['clubber', 0, -6], ['clubber', 0, -22, 10], ['clubber', 1, -5, 3]);
  idle(...W.units); run(W, 1);
  assert.equal(pal.run, 1.25); assert.equal(far.run, 1); assert.equal(foe.run, 1);
});

test('a samurai sends arrows back at the archer', () => {
  const [W, archer, sam] = arena(['archer', 0, -6], ['samurai', 1, 6]);
  idle(sam); let back = 0;
  run(W, 14, () => { for (const p of W.shots) if (p.by === sam) back++; });
  assert.ok(back > 0); assert.ok(archer.hp < archer.maxHp, 'the archer got a taste of it');
});

test('a hammer blow knocks down a whole ring of people', () => {
  const [W, h, ...foes] = arena(['hammerer', 0, -4], ['brawler', 1, -2.6, -0.9], ['brawler', 1, -2.6, 0.9], ['brawler', 1, -2.2, 0]);
  idle(h, ...foes); W.attack(h); let slams = 0;
  run(W, 1.3, (ev) => { slams += ev.filter((e) => e.t === 'slam').length; });
  assert.equal(slams, 1); assert.ok(foes.every((o) => o.hp < o.maxHp), foes.map((o) => o.hp).join());
});

test('a clang from the pan puts people on the floor', () => {
  const [W, , foe] = arena(['cook', 0, -1], ['brawler', 1, 0.6]);
  idle(foe); let low = 1;
  run(W, 4, () => { low = Math.min(low, foe.muscle); });
  assert.ok(low < 0.1);
});

test('a vampire gets better by hurting people', () => {
  const [W, v, foe] = arena(['vampire', 0, -1], ['sumo', 1, 0.8]);
  idle(foe); v.hp = 40; run(W, 3);
  assert.ok(v.hp > 60 && v.hp <= v.maxHp, `${v.hp}`);
});

test('a sumo shoves people a long way', () => {
  const [W, , foe] = arena(['sumo', 0, -1.2], ['brawler', 1, 0.4]);
  idle(foe); const x = W.x[foe.b + HIP]; let far = 0;
  run(W, 3, () => { far = Math.max(far, W.x[foe.b + HIP] - x); });
  assert.ok(far > 2, `${far}`);
});

test('a scribbler draws up to five Runts, and replaces the ones it loses', () => {
  const [W, s, foe] = arena(['scribbler', 0, -12], ['giant', 1, 20]);
  idle(foe); const kids = () => W.units.filter((u) => u.alive && u.parent === s);
  for (let i = 0; i < 60 * 18; i++) { W.step(1 / 60); W.events.length = 0; for (const k of kids()) k.player = true; }
  assert.equal(kids().length, 5); assert.equal(W.alive[0], 6);
  W.kill(kids()[0], null, 0, 0, 0); run(W, 4);
  assert.equal(kids().length, 5);
});

test('peas come in bursts, and party rockets go off', () => {
  const [W, p, foe] = arena(['peagunner', 0, -5], ['sumo', 1, 5]);
  idle(p, foe); p.look = null; p.target = foe; W.attack(p); let shots = 0;
  run(W, 2, (ev) => { shots += ev.filter((e) => e.t === 'fire').length; });
  assert.equal(shots, 14); assert.ok(foe.hp < foe.maxHp);
  const [V, , f2] = arena(['rocketeer', 0, -6], ['sumo', 1, 6]);
  idle(f2); let booms = 0; run(V, 5, (ev) => { booms += ev.filter((e) => e.t === 'boom').length; });
  assert.ok(booms >= 1); assert.ok(f2.hp < f2.maxHp);
});

test('a full house of 200 a side fights without running out of room', () => {
  const W = new World(mapById('notebook'), 2);
  for (let i = 0; i < 400; i++) assert.ok(W.spawn(['runt', 'brawler', 'scribbler', 'pilot'][i % 4], i % 2, (i % 2 ? 1 : -1) * (4 + Math.floor(i / 40) * 1.7), ((i % 40) / 40) * 28 - 14));
  W.fighting = true; run(W, 8);
  assert.ok(W.units.every((u) => Number.isFinite(W.x[u.b + HIP]))); assert.ok(W.units.some((u) => u.parent));
});

test('somebody left dangling off a ruler lets go', () => {
  const W = new World(mapById('bridge'), 1), u = W.spawn('spearman', 0, -10, 0), o = W.spawn('spearman', 1, 10, 0);
  W.fighting = true; o.player = u.player = true;
  // Hang the spear across the edge of the ruler
  for (let k = 0; k < 13; k++) { W.x[u.b + k] = 0; W.y[u.b + k] = -1.2 + (W.y[u.b + k] - 1); W.z[u.b + k] = 8.1; }
  for (let i = 0; i < 60 * 8 && u.alive; i++) { W.step(1 / 60); if (!u.slip && u.alive) for (let k = 0; k < 13; k++) { W.vx[u.b + k] = W.vy[u.b + k] = W.vz[u.b + k] = 0; } }
  assert.ok(!u.alive);
});
