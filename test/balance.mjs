// Equal-budget round robin: `node test/balance.mjs [budget]`.
// Prints each unit's average result, from -1 (always wiped out) to +1.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { UNIT_LIST } from '../src/sim/units.js';
import { battle } from './tools.mjs';

const CORES = 4;
if (isMainThread) {
  const budget = +process.argv[2] || 2600, jobs = [];
  UNIT_LIST.forEach((a, i) => UNIT_LIST.forEach((b, j) => { if (i < j) jobs.push([a.id, b.id, i + j]); }));
  const score = {}, detail = {}, slow = [];
  let live = CORES;
  for (let c = 0; c < CORES; c++) {
    new Worker(new URL(import.meta.url), { workerData: { budget, jobs: jobs.filter((_, i) => i % CORES === c) } }).on('message', ([a, b, r, t]) => {
      (score[a] = score[a] || []).push(r); (score[b] = score[b] || []).push(-r);
      (detail[a] = detail[a] || {})[b] = r; (detail[b] = detail[b] || {})[a] = -r;
      if (t > 80) slow.push(`${a}/${b} ${t.toFixed(0)}s`);
    }).on('exit', () => {
      if (--live) return;
      const avg = (l) => l.reduce((s, v) => s + v, 0) / l.length;
      for (const u of [...UNIT_LIST].sort((p, q) => avg(score[q.id]) - avg(score[p.id]))) {
        const d = Object.entries(detail[u.id]).sort((p, q) => q[1] - p[1]);
        console.log(u.name.padEnd(11), avg(score[u.id]).toFixed(2).padStart(6), ' beats', d.slice(0, 3).map((e) => e[0]).join(', ').padEnd(34), 'loses to', d.slice(-3).map((e) => `${e[0]} ${e[1].toFixed(1)}`).join(', '));
      }
      if (slow.length) console.log('long fights:', slow.join(', '));
    });
  }
} else {
  const { UNITS } = await import('../src/sim/units.js');
  for (const [a, b, seed] of workerData.jobs) {
    const n = (id) => Math.min(60, Math.max(1, Math.round(workerData.budget / UNITS[id].cost)));
    let r = 0, t = 0;
    for (const k of [0, 1]) {
      const f = k ? battle('notebook', { [b]: n(b) }, { [a]: n(a) }, seed + 50, 90, 1 / 40) : battle('notebook', { [a]: n(a) }, { [b]: n(b) }, seed, 90, 1 / 40);
      r += (f.left[k] - f.left[1 - k]) / 2; t = Math.max(t, f.t);
    }
    parentPort.postMessage([a, b, r, t]);
  }
}
