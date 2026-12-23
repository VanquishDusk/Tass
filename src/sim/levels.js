// Campaign battles, tidy formations and random armies.
import { UNITS, UNIT_LIST } from './units.js';

// You are Red. Win with ink to spare for more stars.
export const LEVELS = [
  { name: 'First blot', map: 'notebook', ink: 420, foe: { runt: 7 }, tip: 'Place fighters on the red side, then press Fight.' },
  { name: 'Club night', map: 'meadow', ink: 800, foe: { clubber: 4, brawler: 2 }, tip: 'Spears out-reach clubs. Archers do better on a hill.' },
  { name: 'Pointy end', map: 'notebook', ink: 1100, foe: { spearman: 6, archer: 2 }, tip: 'Shields stop arrows, as long as they face them.' },
  { name: 'Slippery customers', map: 'pond', ink: 1500, foe: { swordsman: 4, brawler: 4 }, tip: 'Heavy hits slide people right across the ice.' },
  { name: 'Mind the gap', map: 'bridge', ink: 1900, foe: { bulwark: 4, archer: 5 }, tip: 'Anyone knocked off a ruler is out. A wind mage could help.' },
  { name: 'Fore!', map: 'meadow', ink: 1700, foe: { bomber: 3, spearman: 6 }, tip: 'Spread out. Bombs love a crowd.' },
  { name: 'The cavalry', map: 'notebook', ink: 2500, foe: { lancer: 4, clubber: 2 }, tip: 'Let the horses come to you.' },
  { name: 'Thin ice', map: 'pond', ink: 2300, foe: { berserker: 4, ninja: 3 }, tip: 'Berserkers leap in. Have something solid at the front.' },
  { name: 'Powder keg', map: 'bridge', ink: 3900, foe: { musketeer: 5, bulwark: 4, cannoneer: 1 }, tip: 'They reload slowly. Be close by then.' },
  { name: 'Big fella', map: 'meadow', ink: 3100, foe: { giant: 1, archer: 5, runt: 10 }, tip: 'Ninjas and arrows whittle him down from afar.' },
  { name: 'Steel wall', map: 'notebook', ink: 4500, foe: { knight: 4, bulwark: 4, medic: 2 }, tip: 'Go round the shields, or over them.' },
  { name: 'The last page', map: 'notebook', ink: 6000, foe: { king: 1, giant: 1, knight: 2, archer: 6 }, tip: 'Everything they have. Use everything you have.' },
];

export const starsFor = (level, spent) => (spent <= level.ink * 0.7 ? 3 : spent <= level.ink * 0.88 ? 2 : 1);
export const costOf = (list) => list.reduce((s, u) => s + UNITS[u.t].cost, 0);

// Front rank first, shooters behind, healers at the back.
export function formation(map, team, army) {
  const side = team ? 1 : -1, out = [];
  const rank = (t) => (UNITS[t].shot ? 2 : UNITS[t].role === 'medic' ? 3 : UNITS[t].size > 2 ? 1 : 0);
  const all = Object.entries(army).flatMap(([t, n]) => Array(n).fill(t)).sort((a, b) => rank(a) - rank(b));
  let x = map.zone.inner + 2.2;
  const per = Math.max(4, Math.ceil(Math.sqrt(all.length) * 1.5));
  while (all.length) {
    // One wide body takes a rank of its own size
    const big = UNITS[all[0]].size, row = [];
    while (all.length && row.length < Math.max(1, Math.floor(per / Math.max(1, big * 0.8))) && Math.abs(UNITS[all[0]].size - big) < 0.8) row.push(all.shift());
    const wide = Math.max(1, big);
    row.forEach((t, k) => {
      const z = (k - (row.length - 1) / 2) * 1.25 * wide;
      let px = x + (wide - 1) * 0.6;
      while (px < map.zone.outer - 0.5 && (!map.clear(side * px, z, 0.45 * wide) || out.some((o) => Math.hypot(o.x - side * px, o.z - z) < 0.42 * (UNITS[o.t].size + wide)))) px += 0.5;
      out.push({ t, team, x: side * px, z });
    });
    x += 1.45 * wide;
  }
  return out;
}

export function randomArmy(ink, rnd = Math.random) {
  const pool = UNIT_LIST.filter((u) => u.cost <= ink * 0.55), kinds = [];
  const n = 2 + Math.floor(rnd() * 3);
  while (kinds.length < Math.min(n, pool.length)) {
    const u = pool[Math.floor(rnd() * pool.length)];
    if (!kinds.includes(u) && !(u.role === 'medic' && !kinds.length)) kinds.push(u);
  }
  const army = {}; let left = ink, count = 0;
  for (const u of [...kinds].sort((a, b) => b.cost - a.cost)) if (u.cost <= left) { army[u.id] = 1; left -= u.cost; count++; }
  for (let i = 0; i < 400 && count < 60; i++) {
    const u = kinds[Math.floor(rnd() * kinds.length)];
    if (u.cost > left || (u.role === 'medic' && army[u.id] >= 3)) { if (!kinds.some((k) => k.cost <= left && k.role !== 'medic')) break; continue; }
    army[u.id] = (army[u.id] || 0) + 1; left -= u.cost; count++;
  }
  return army;
}
