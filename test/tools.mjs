import { World } from '../src/sim/world.js';
import { mapById } from '../src/sim/maps.js';
import { formation } from '../src/sim/levels.js';

export function deploy(W, team, army) {
  for (const u of formation(W.map, team, army)) W.spawn(u.t, team, u.x, u.z);
}

// Fights two armies out, with nobody watching, and reports what was left.
export function battle(mapId, red, blue, seed = 1, limit = 120, dt = 1 / 60) {
  const W = new World(mapById(mapId), seed);
  deploy(W, 0, red); deploy(W, 1, blue);
  for (let i = 0; i < 0.4 / dt; i++) W.step(dt);
  W.fighting = true;
  let t = 0;
  while (W.winner < 0 && t < limit) { W.step(dt); W.events.length = 0; t += dt; }
  const left = [0, 0], total = [0, 0];
  for (const u of W.units) { total[u.team] += u.maxHp; if (u.alive) left[u.team] += u.hp; }
  return { winner: W.winner, t, left: left.map((l, i) => l / (total[i] || 1)), W };
}
