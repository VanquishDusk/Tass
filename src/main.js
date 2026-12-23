// The game itself: modes, armies, taking over fighters, and the interface.
import { View } from './render/view.js';
import { World, PER_SIDE } from './sim/world.js';
import { MAPS, mapById } from './sim/maps.js';
import { UNITS, UNIT_LIST, GROUPS } from './sim/units.js';
import { LEVELS, CHAPTERS, isOpen, starsFor, costOf, formation, randomArmy, giveOrders, guardSpot } from './sim/levels.js';
import { HIP, clamp } from './sim/body.js';
import { Sound } from './audio.js';
import { Input } from './input.js';

const $ = (id) => document.getElementById(id);
const icon = (n, c = '') => `<svg class="${c}"><use href="#i-${n}"/></svg>`;
const num = (n) => n.toLocaleString('en-US');
const BRUSH = [1, 4, 9, 25];
const KEY = 'tass.v1';
const SWATCH = { notebook: '#a9c8ec', meadow: '#6fbf58', bridge: '#ffc93d', pond: '#a5dbf3' };

const save = { map: 'notebook', army: null, stars: {}, sound: true, hq: true, shake: true, seen: false };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* start fresh */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode */ } };

// Something good to look at the first time anybody opens the sandbox.
const starter = () => [...formation(MAPS[0], 0, { swordsman: 5, cook: 5, drummer: 1, pilot: 6, hammerer: 2, giant: 1 }), ...formation(MAPS[0], 1, { samurai: 3, brawler: 8, sumo: 2, vampire: 2, rocketeer: 2, scribbler: 1 })];

class Game {
  constructor() {
    this.mode = 'title'; this.level = null; this.army = []; this.past = [];
    this.tool = 'place'; this.unit = 'clubber'; this.group = 'rabble'; this.brush = 0;
    this.speed = 1; this.paused = false; this.auto = true; this.me = null; this.slow = 1; this.shown = [0.5, 0, 0];
    this.sound = new Sound(); this.sound.on = save.sound;
    this.view = new View($('stage'), save.hq ? 'high' : 'low'); this.view.calm = !save.shake || matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.input = new Input($('stage'), this);
    this.setMap(MAPS[0]); this.buildUI(); this.demo();
    this.view.portraits(168, (p) => { this.faces = p; });
    this.showCards();
    addEventListener('resize', () => { this.view.resize(); if (this.mode === 'setup') this.view.home(); });
    addEventListener('orientationchange', () => setTimeout(() => this.view.resize(), 250));
    document.addEventListener('visibilitychange', () => { this.then = 0; });
    this.then = 0; requestAnimationFrame((t) => this.frame(t));
  }

  // ------------------------------------------------------------------ modes
  setMode(m) {
    if (m === 'title') { const i = this.upTo(); $('go-campaign').querySelector('small').textContent = i < 0 ? 'All 17 battles won. Go back for more stars'.replace('17', LEVELS.length) : `${Object.keys(save.stars).length ? 'Next up' : 'Start with'} battle ${i + 1}: ${LEVELS[i].name}`; }
    this.mode = m; document.body.dataset.mode = m; document.body.classList.toggle('level', !!this.level); this.view.look.zones.visible = m === 'setup'; this.view.showGhosts([], 1); }
  setMap(m) { this.map = m; this.view.setMap(m); $('mapname').textContent = m.name; }

  demo() {
    this.level = null; this.setMode('title'); this.paused = false; this.speed = 1; this.auto = true;
    const ink = 2600 + Math.random() * 1600;
    this.rebuild([...formation(this.map, 0, randomArmy(ink)), ...formation(this.map, 1, randomArmy(ink))]);
    this.view.home(true); Object.assign(this.view.goal, { dist: 17, pitch: 0.3, yaw: -0.4 }); Object.assign(this.view.cam, this.view.goal);
    this.world.fighting = true; this.demoT = 0;
  }

  title() { this.release(); this.setMap(MAPS[Math.floor(Math.random() * MAPS.length)]); this.demo(); }

  sandbox() {
    this.level = null; this.setMap(mapById(save.map));
    this.army = (Array.isArray(save.army) ? save.army : starter()).filter((u) => UNITS[u.t] && this.map.side(u.x, u.z) === u.team);
    this.past = []; this.edit();
    if (!save.seen) { save.seen = true; store(); this.toast('Add Red fighters on the red side and Blue on the blue side, then press Fight.', 5200); }
  }

  campaign(i) {
    const l = LEVELS[i]; this.level = { ...l, i }; this.setMap(mapById(l.map));
    this.army = [...guardSpot(l, this.map), ...formation(this.map, 1, l.foe)]; this.past = [];
    if (l.only && UNITS[this.unit].group !== l.only) { this.unit = UNIT_LIST.find((u) => u.group === l.only).id; this.group = l.only; }
    this.edit(); this.toast(l.tip, 6000);
  }

  // Back to placing fighters, with everyone on their marks.
  edit() {
    this.release(); this.paused = false; this.speed = 1; this.slow = 1;
    this.rebuild(this.army); this.setMode('setup'); this.view.home(this.fresh !== false); this.fresh = false;
    this.setTool('place'); this.count(); this.showCards(); this.showGoal();
  }

  fight() {
    if (this.mode === 'over') this.rebuild(this.army);
    const n = [0, 1].map((t) => this.army.filter((u) => u.team === t).length);
    if (!n[0] || !n[1]) return this.toast(this.level ? 'Put some fighters on the red side first.' : `The ${n[0] ? 'blue' : 'red'} side is empty. Add some fighters or roll the dice.`);
    if (this.level) giveOrders(this.world, this.level);
    this.setMode('battle'); this.world.fighting = true; this.paused = false; this.setSpeed(1); this.setAuto(true); this.slow = 1; this.endT = 0; this.began = this.world.time; this.world.lastHurt = this.world.time;
    this.sound.start(); this.syncPause();
    if (!save.drove) this.toast(document.body.classList.contains('touch') ? 'Tap any fighter to take over' : 'Click any fighter to take over', 3600);
  }

  finish() {
    const w = this.world.winner, W = this.world; this.release(); this.setMode('over');
    const best = [...W.units].sort((a, b) => b.dealt + b.kills * 20 - a.dealt - a.kills * 20)[0], left = W.units.filter((u) => u.alive && (w === 2 || u.team === w)).length, orders = W.orders || {};
    $('over').dataset.w = w; const won = this.level && w === 0;
    $('over').querySelector('h2').textContent = w === 2 ? 'Nobody wins' : this.level ? (won ? 'Red wins!' : 'Blue wins') : w ? 'Blue wins!' : 'Red wins!';
    const secs = Math.round(W.time - this.began);
    const why = w === 1 && orders.guard && !orders.guard.alive ? `The ${orders.guard.def.name} is down. ` : w === 0 && orders.hold && W.alive[1] ? 'You held out! ' : '';
    $('facts').textContent = `${why}${left ? `${left} still standing after ${secs} seconds. ` : `All gone in ${secs} seconds. `}${best && best.kills ? `Star turn: ${best.team ? 'blue' : 'red'} ${best.def.name.toLowerCase()}, ${best.kills} ${best.kills === 1 ? 'knockout' : 'knockouts'}.` : ''}`;
    $('stars').innerHTML = '';
    if (won) {
      const s = starsFor(this.level, costOf(this.army.filter((u) => u.team === 0))); save.stars[this.level.i] = Math.max(s, save.stars[this.level.i] || 0); store();
      $('stars').innerHTML = [1, 2, 3].map((i) => icon('star', i <= s ? 'on' : '')).join('');
    }
    $('next').hidden = !(won && this.level.i < LEVELS.length - 1); $('edit2').textContent = this.level && !won ? 'New plan' : 'Change armies';
    this.sound.win(this.level ? won : w !== 2);
  }

  // ----------------------------------------------------------------- armies
  rebuild(army) {
    this.army = army; this.world = new World(this.map, (Math.random() * 1e9) | 0); this.view.actors.forget(); this.view.fx.clear();
    for (const u of army) { const s = this.world.spawn(u.t, u.team, u.x, u.z); u.id = s ? s.id : 0; }
    this.shown = [0.5, 0, 0];
  }
  snap() { this.past.push(JSON.stringify(this.army)); if (this.past.length > 60) this.past.shift(); }
  undo() { if (this.mode !== 'setup' || !this.past.length) return this.sound.ui(0.6); this.rebuild(JSON.parse(this.past.pop())); this.count(); this.sound.ui(0.8); }
  spent(team) { return costOf(this.army.filter((u) => u.team === team)); }
  count() {
    for (const t of [0, 1]) {
      const list = this.army.filter((u) => u.team === t); $('n' + t).textContent = list.length;
      $('c' + t).innerHTML = icon('ink') + num(costOf(list)) + (this.level && !t ? ` / ${num(this.level.ink)}` : '');
    }
    $('undo').disabled = !this.past.length;
    if (!this.level) { save.army = this.army.map(({ t, team, x, z }) => ({ t, team, x: +x.toFixed(2), z: +z.toFixed(2) })); save.map = this.map.id; store(); }
    else if (this.faces) this.showCards();
  }
  clear(team) { if (this.level && team) return; this.snap(); this.rebuild(this.army.filter((u) => u.team !== team || u.vip)); this.count(); this.sound.scratch(); }

  dice() {
    this.snap(); const ink = this.level ? this.level.ink : 1500 + Math.floor(Math.random() * 26) * 300;
    const kept = this.level ? this.army.filter((u) => u.team || u.vip) : [], red = formation(this.map, 0, randomArmy(ink, Math.random, this.level && this.level.only), kept.filter((u) => u.vip));
    this.rebuild(this.level ? [...kept, ...red] : [...red, ...formation(this.map, 1, randomArmy(ink))]); this.count(); this.sound.start();
  }

  // Spots a brush stroke at a point would fill.
  spots(px, py) {
    const p = this.view.ground(px, py); if (!p) return null;
    const team = this.map.side(p.x, p.z); if (team < 0 && Math.abs(p.x) > this.map.zone.outer + 3) return null;
    const s = UNITS[this.unit].size, q = Math.sqrt(BRUSH[this.brush]), gap = 1.12 * s, out = [];
    for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) {
      const x = p.x + (i - (q - 1) / 2) * gap, z = p.z + (j - (q - 1) / 2) * gap, t = this.map.side(x, z);
      const ok = t >= 0 && t === (team < 0 ? t : team) && !(this.level && t) && this.map.clear(x, z, 0.35 * s) && !this.army.some((u) => (u.x - x) ** 2 + (u.z - z) ** 2 < (0.38 * (s + UNITS[u.t].size)) ** 2);
      out.push({ x, z, team: t < 0 ? 0 : t, ok });
    }
    return out;
  }
  canBrush(px, py) { if (this.tool === 'erase') return true; const p = this.view.ground(px, py); return !!p && this.map.side(p.x, p.z) >= 0; }
  brushStart(px, py) { this.snap(); this.stroke = { n: 0, x: 1e9, z: 1e9 }; this.brushMove(px, py); }
  brushMove(px, py) {
    if (!this.stroke) return;
    if (this.tool === 'erase') { if (this.eraseAt(px, py)) this.stroke.n++; return; }
    const p = this.view.ground(px, py); if (!p) return;
    const step = UNITS[this.unit].size * Math.sqrt(BRUSH[this.brush]) * 0.95;
    if (Math.hypot(p.x - this.stroke.x, p.z - this.stroke.z) < step) return;
    this.stroke.x = p.x; this.stroke.z = p.z; this.stroke.n += this.put(px, py, !this.stroke.n);
  }
  brushEnd() { if (this.stroke && !this.stroke.n) this.past.pop(); this.stroke = null; this.count(); }

  put(px, py, loud) {
    if (!this.allowed(UNITS[this.unit])) { if (loud) this.toast(`${GROUPS.find((g) => g.id === this.level.only).name} fighters only in this battle.`); return 0; }
    const spots = this.spots(px, py); if (!spots) return 0;
    let n = 0, why = '';
    for (const s of spots) {
      if (!s.ok) { if (this.level && this.map.side(s.x, s.z) === 1) why = 'You are Red. Place fighters on the red side.'; continue; }
      if (this.army.filter((u) => u.team === s.team).length >= PER_SIDE) { why = `${PER_SIDE} a side is the limit.`; break; }
      if (this.level && this.spent(0) + UNITS[this.unit].cost > this.level.ink) { why = 'Out of ink. Erase someone or pick a cheaper fighter.'; break; }
      const u = this.world.spawn(this.unit, s.team, s.x, s.z); if (!u) { why = 'That is as many as this page can hold.'; break; }
      this.army.push({ t: this.unit, team: s.team, x: s.x, z: s.z, id: u.id }); n++;
      this.view.fx.puff(s.x, u.ground + 0.1, s.z, 5, 0.12 * u.s, this.view.dust, 1.2);
    }
    if (n) { this.sound.scratch(); this.count(); } else if (loud && why) this.toast(why); else if (why.startsWith('Out')) this.toast(why);
    return n;
  }
  eraseAt(px, py) {
    const u = this.view.pick(this.world, px, py, 14); if (!u || (this.level && u.team)) return false;
    if (this.army.some((a) => a.id === u.id && a.vip)) { this.toast(`The ${u.def.name} has to stay. He is who you are protecting.`); return false; }
    this.world.remove(u); this.army = this.army.filter((a) => a.id !== u.id); this.sound.scratch(); this.view.fx.puff(this.world.x[u.b + HIP], u.ground + 0.8, this.world.z[u.b + HIP], 6, 0.12 * u.s, this.view.dust, 1.2); return true;
  }
  quickErase(px, py) { if (this.mode !== 'setup') return; this.snap(); if (!this.eraseAt(px, py)) this.past.pop(); this.count(); }
  hover(px, py) {
    if (this.mode !== 'setup' || px === null || this.tool === 'erase') return this.view.showGhosts([], 1);
    const s = this.spots(px, py); this.view.showGhosts(s ? s.filter((q) => this.map.side(q.x, q.z) >= 0) : [], UNITS[this.unit].size);
  }
  tap(px, py) {
    if (this.mode === 'setup') { this.brushStart(px, py); this.brushEnd(); }
    else if (this.mode === 'battle') { const u = this.view.pick(this.world, px, py, 30); if (u) this.possess(u); }
  }
  touched() { if (this.mode === 'battle' && this.auto) this.setAuto(false); }

  // ------------------------------------------------------- taking a fighter
  possess(u) {
    if (this.mode !== 'battle' || !u.alive || this.world.winner >= 0) return;
    this.release(); this.me = u; u.player = true; u.look = { yaw: u.yaw, pitch: 0 }; u.target = null; this.view.fc = null; save.drove = true; store();
    document.body.classList.add('driving'); this.input.keys.clear(); if (!document.body.classList.contains('touch')) this.input.lock();
    const w = $('who'); w.querySelector('b').textContent = u.def.name; w.querySelector('img').src = this.faces[u.type][u.team]; this.setSpeed(1); this.paused = false; this.syncPause(); this.sound.ui(1.4);
  }
  release() {
    document.body.classList.remove('driving'); this.input.unlock(); if (!this.me) return;
    this.me.player = false; this.me.look = null; this.me = null; this.view.fc = null; this.view.goal.pitch = 0.5; this.view.goal.dist = 18; this.view.cam.pitch = 0.3; this.view.cam.dist = 6;
  }
  turn(dx, dy) { const L = this.me && this.me.look; if (!L) return; L.yaw -= dx; L.pitch = clamp(L.pitch + dy, -0.9, 0.75); }
  strikeOnce() { this.once = true; }

  drive(c) {
    const u = this.me, W = this.world, L = u.look;
    if (!u.alive) { this.toast(`Your ${u.def.name.toLowerCase()} is out. Pick another.`); return this.release(); }
    const sy = Math.sin(L.yaw), cy = Math.cos(L.yaw), l = Math.max(1, Math.hypot(c.x, c.y));
    u.mx = (sy * c.y - cy * c.x) / l; u.mz = (cy * c.y + sy * c.x) / l; u.wantYaw = L.yaw; u.pitch = L.pitch;
    if (c.jump) W.jump(u);
    if (c.fire || this.once) {
      if (u.def.role === 'medic' && u.cd <= 0) { const pal = W.units.filter((o) => o.alive && o.team === u.team && o !== u && o.hp < o.maxHp && Math.hypot(W.x[o.b + HIP] - W.x[u.b + HIP], W.z[o.b + HIP] - W.z[u.b + HIP]) < 5).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; if (pal) { W.heal(u, pal, u.def.heal); u.cheer = 0.25; u.cd = 1.2; } }
      if (W.attack(u)) { u.cd *= 0.75; this.once = false; }
    }
    if (u.cd > 0.35) this.once = false;
    const bar = $('who').querySelector('.hp i'); bar.style.width = `${(100 * u.hp) / u.maxHp}%`; bar.style.background = u.hp < u.maxHp * 0.3 ? '#e8332a' : '#35b85f';
  }

  // ------------------------------------------------------------------ frame
  frame(t) {
    requestAnimationFrame((q) => this.frame(q));
    const gap = this.then ? t - this.then : 16; this.then = t;
    const real = Math.min(0.05, gap / 1000), W = this.world;
    if (gap < 200) this.view.pace(gap);
    const c = this.input.tick(real); if (this.me && c) this.drive(c);
    if (this.mode === 'battle' && W.winner >= 0) { this.endT += real; this.slow = this.endT < 1.3 ? 0.22 : 1; if (this.endT > 1.9) this.finish(); }
    let dt = this.paused ? 0 : Math.min(real, 0.034) * (this.mode === 'battle' ? this.speed * this.slow : 1);
    for (let left = dt; left > 1e-6; left -= 0.034) W.step(Math.min(left, 0.034));
    this.hear(W); this.follow(W, real);
    if (this.mode === 'title') { this.demoT += real; if ((W.winner >= 0 && (this.demoEnd = (this.demoEnd || 0) + real) > 4) || this.demoT > 60) { this.demoEnd = 0; this.demo(); } }
    const tall = innerHeight > innerWidth, wide = innerWidth > 860;
    this.view.frame(this.mode === 'title' && wide ? -0.17 : 0, this.mode === 'setup' ? (tall ? 0.09 : 0.07) : this.mode === 'over' ? 0.1 : this.mode === 'title' && tall ? 0.09 : 0, real);
    this.view.update(this.world, dt, real, this.me); this.view.render();
    if (this.mode === 'battle' || this.mode === 'over') { this.score(); this.showGoal(); }
  }

  // The line under the scores: what this battle asks for, and how it is going.
  showGoal() {
    const l = this.level, W = this.world, o = this.mode === 'battle' && W.orders; let t = l && l.twist && this.mode !== 'over' ? l.twist : '';
    if (t && o) {
      const s = (n) => `${Math.max(0, Math.ceil(n))}s`;
      if (o.hold) t = `Hold out: ${s(o.hold - W.fought)}`;
      else if (o.guard) t = `${o.guard.def.name}: ${Math.max(0, Math.ceil((100 * o.guard.hp) / o.guard.maxHp))}%`;
      else if (l.wave) t = o.wave ? `Second wave in ${s(o.wave.at - W.fought)}` : 'Last wave';
    }
    if (t === this.goalText) return;
    this.goalText = t; $('goal').textContent = t; document.body.classList.toggle('orders', !!t);
  }
  allowed(u) { return !this.level || !this.level.only || u.group === this.level.only; }

  hear(W) {
    const cam = this.view.camera.position, mute = this.mode === 'title';
    for (const e of W.events) {
      if (e.t === 'wave') { this.toast('Here comes the second wave!'); this.sound.start(); }
      if (e.x === undefined) continue;
      this.view.fx.handle(e, W, this.view.dust);
      if (!mute) this.sound.play(e, clamp(1.25 - Math.hypot(e.x - cam.x, e.y - cam.y, e.z - cam.z) / 62, 0, 1));
    }
    W.events.length = 0;
  }

  // Keeps the thick of it in frame until somebody moves the camera.
  follow(W, dt) {
    if (this.me || !(this.mode === 'title' || ((this.mode === 'battle' || this.mode === 'over') && this.auto))) return;
    let x = 0, z = 0, n = 0;
    for (const u of W.units) if (u.alive) { const w = (u.heat > 0 ? 5 : 1) * u.s; x += W.x[u.b + HIP] * w; z += W.z[u.b + HIP] * w; n += w; }
    if (!n) return; x /= n; z /= n;
    let r = 0; for (const u of W.units) if (u.alive) r += Math.hypot(W.x[u.b + HIP] - x, W.z[u.b + HIP] - z) * (u.heat > 0 ? 5 : 1) * u.s; r /= n;
    const g = this.view.goal, k = 1 - Math.exp(-dt * 1.4), tall = innerHeight > innerWidth ? 1.5 : 1;
    g.x += (x - g.x) * k; g.z += (z - g.z) * k; const dist = clamp((8 + r * 1.75) * tall, 10, 34); g.dist += (dist - g.dist) * k; g.pitch += (clamp(0.26 + dist * 0.0095, 0.3, 0.6) - g.pitch) * k;
    g.yaw += dt * (this.mode === 'title' ? 0.055 : 0.03);
  }

  score() {
    const hp = [0, 0]; for (const u of this.world.units) if (u.alive) hp[u.team] += u.hp / u.maxHp * u.def.cost;
    const f = hp[0] / (hp[0] + hp[1] || 1), [a, b] = this.world.alive;
    if (Math.abs(f - this.shown[0]) > 0.004) { this.shown[0] = f; $('tug').firstElementChild.style.right = `${(1 - f) * 100}%`; }
    if (a !== this.shown[1]) $('n0').textContent = this.shown[1] = a; if (b !== this.shown[2]) $('n1').textContent = this.shown[2] = b;
  }

  // -------------------------------------------------------------- interface
  setSpeed(s) { this.speed = s; for (const b of $('speed').children) b.setAttribute('aria-pressed', +b.dataset.s === s); }
  setAuto(a) { this.auto = a; $('auto').setAttribute('aria-pressed', a); }
  syncPause() { $('pause').innerHTML = icon(this.paused ? 'play' : 'pause'); $('pause').setAttribute('aria-label', this.paused ? 'Resume' : 'Pause'); }
  setTool(t) { this.tool = t; $('erase').setAttribute('aria-pressed', t === 'erase'); if (t === 'erase') this.view.showGhosts([], 1); }
  toast(text, ms = 2600) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('on'), ms); }

  choose(id) { this.unit = id; this.group = UNITS[id].group; this.setTool('place'); this.showCards(); }
  showCards() {
    if (!this.faces) return;
    $('tabs').innerHTML = GROUPS.map((g) => `<button role="tab" data-g="${g.id}" aria-selected="${g.id === this.group}">${g.name}</button>`).join('');
    const left = this.level ? this.level.ink - this.spent(0) : 1e9;
    $('cards').innerHTML = UNIT_LIST.filter((u) => u.group === this.group).map((u) => `<button data-u="${u.id}" aria-pressed="${u.id === this.unit && this.tool === 'place'}" class="${u.cost > left || !this.allowed(u) ? 'no' : ''}"><img alt="" src="${this.faces[u.id][0]}">${u.name}<em>${icon('ink')}${num(u.cost)}</em></button>`).join('');
    const u = UNITS[this.unit]; $('blurb').innerHTML = `<b>${u.name}</b>${u.blurb}`;
    const c = $('cards'), p = c.querySelector('[aria-pressed=true]');
    if (p && this.seen !== this.unit) { this.seen = this.unit; const l = p.offsetLeft - c.offsetLeft; if (l < c.scrollLeft || l + p.offsetWidth > c.scrollLeft + c.clientWidth) c.scrollLeft = l - (c.clientWidth - p.offsetWidth) / 2; }
  }

  buildUI() {
    const on = (id, f) => $(id).addEventListener('click', (e) => { this.sound.wake(); f(e); }), open = (id) => { this.release(); this.sound.ui(); $(id).showModal(); };
    on('go-sandbox', () => { this.fresh = true; this.sound.ui(); this.sandbox(); });
    on('go-campaign', () => { this.listLevels(); open('d-levels'); });
    on('go-random', () => { this.level = null; this.setMap(MAPS[Math.floor(Math.random() * MAPS.length)]); this.past = []; this.fresh = true; const ink = 2500 + Math.floor(Math.random() * 23) * 300; this.army = [...formation(this.map, 0, randomArmy(ink)), ...formation(this.map, 1, randomArmy(ink))]; this.edit(); this.fight(); });
    on('go-help', () => open('d-help')); on('go-set', () => open('d-set')); on('settings', () => open('d-set')); on('s-help', () => { $('d-set').close(); open('d-help'); });
    on('home', () => { this.sound.ui(0.8); this.title(); });
    on('maps', () => { if (this.level || this.mode !== 'setup') return; this.listMaps(); open('d-maps'); });
    on('clear0', () => this.clear(0)); on('clear1', () => this.clear(1));
    on('erase', () => { this.setTool(this.tool === 'erase' ? 'place' : 'erase'); this.showCards(); this.sound.ui(); });
    on('undo', () => this.undo()); on('random', () => this.dice()); on('brush', () => this.nextBrush()); on('fight', () => this.fight());
    on('edit', () => { this.sound.ui(0.8); this.edit(); }); on('edit2', () => { this.sound.ui(0.8); this.edit(); }); on('again', () => this.fight()); on('next', () => this.campaign(this.level.i + 1));
    on('pause', () => this.press('Space')); on('auto', () => { this.setAuto(!this.auto); this.sound.ui(); }); on('letgo', () => this.release());
    $('speed').addEventListener('click', (e) => { const s = e.target.closest('button'); if (s) { this.setSpeed(+s.dataset.s); this.sound.ui(); } });
    $('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { this.sound.wake(); this.choose(UNIT_LIST.find((u) => u.group === b.dataset.g).id); this.sound.ui(); } });
    $('cards').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { this.sound.wake(); this.choose(b.dataset.u); this.sound.ui(1.2); } });
    $('maplist').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const m = mapById(b.dataset.m); $('d-maps').close(); if (m === this.map) return; this.setMap(m); this.army = this.army.filter((u) => m.side(u.x, u.z) === u.team && m.clear(u.x, u.z, 0.3)); this.past = []; this.fresh = true; this.edit(); });
    $('levels').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('d-levels').close(); this.fresh = true; this.campaign(+b.dataset.i); } });
    for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });
    const tick = (id, key, f) => { $(id).checked = save[key]; $(id).addEventListener('change', () => { save[key] = $(id).checked; store(); f(save[key]); }); };
    tick('s-sound', 'sound', (v) => { this.sound.wake(); this.sound.mute(!v); this.sound.ui(); }); tick('s-hq', 'hq', (v) => this.view.setQuality(v ? 'high' : 'low')); tick('s-shake', 'shake', (v) => { this.view.calm = !v; });
    this.pads();
  }

  // On-screen stick and buttons for touch.
  pads() {
    const s = $('stick'), k = s.firstElementChild, I = this.input;
    const set = (e) => { const r = s.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * 0.8), y = (e.clientY - r.top - R) / (R * 0.8); const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; I.stick.x = x; I.stick.y = -y; k.style.transform = `translate(${x * R * 0.7}px,${y * R * 0.7}px)`; };
    const off = (e) => { if (e.pointerId !== I.stick.id) return; I.stick.id = null; I.stick.x = I.stick.y = 0; k.style.transform = ''; };
    s.addEventListener('pointerdown', (e) => { e.preventDefault(); I.stick.id = e.pointerId; s.setPointerCapture(e.pointerId); set(e); }); s.addEventListener('pointermove', (e) => { if (e.pointerId === I.stick.id) set(e); }); s.addEventListener('pointerup', off); s.addEventListener('pointercancel', off);
    const hold = (id, key) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); I[key] = true; if (key === 'firing') this.once = true; }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { I[key] = false; }); };
    hold('hit', 'firing'); hold('jump', 'hopping');
  }

  nextBrush() { this.brush = (this.brush + 1) % BRUSH.length; $('brush').innerHTML = `<b>x${BRUSH[this.brush]}</b>`; this.sound.ui(1 + this.brush * 0.15); }
  listMaps() { $('maplist').innerHTML = MAPS.map((m) => `<button data-m="${m.id}" aria-pressed="${m === this.map}" style="border-left-color:${SWATCH[m.id]}">${m.name}<small>${m.note}</small></button>`).join(''); }
// The first battle that is open and not yet won, or -1.
  upTo() { return LEVELS.findIndex((l, i) => !save.stars[i] && isOpen(i, save.stars)); }
  listLevels() {
    const next = this.upTo(), star = (i) => [1, 2, 3].map((s) => icon('star', s <= (save.stars[i] || 0) ? 'on' : '')).join('');
    $('levels').innerHTML = CHAPTERS.map((c) => {
      const got = LEVELS.slice(c.from, c.to).reduce((s, _, k) => s + (save.stars[c.from + k] || 0), 0);
      return `<h3>${c.name}<span>${icon('star', 'on')}${got} / ${(c.to - c.from) * 3}</span></h3><p>${c.story}</p><div>${LEVELS.slice(c.from, c.to).map((l, k) => {
        const i = c.from + k;
        return `<button data-i="${i}" class="${i === next ? 'yellow' : ''}" ${isOpen(i, save.stars) ? '' : 'disabled'}><b>${i + 1}</b><span>${l.name}${l.twist ? `<em>${l.twist}</em>` : ''}<small>${star(i)}</small></span></button>`;
      }).join('')}</div>`;
    }).join('');
  }

  // Single key presses; held keys are handled in Input.tick.
  press(k) {
    if (this.me) { if (k === 'KeyC' || k === 'Escape') this.release(); return; }
    if (k === 'KeyM') { $('s-sound').click(); return; }
    if (this.mode === 'setup') {
      const list = UNIT_LIST.filter((u) => u.group === this.group), d = /^(?:Digit|Numpad)([1-9])$/.exec(k);
      if (d && list[d[1] - 1]) { this.choose(list[d[1] - 1].id); this.sound.ui(1.2); }
      else if (k === 'Tab') { const i = GROUPS.findIndex((g) => g.id === this.group); this.choose(UNIT_LIST.find((u) => u.group === GROUPS[(i + 1) % GROUPS.length].id).id); this.sound.ui(); }
      else if (k === 'KeyX') $('erase').click(); else if (k === 'KeyB') this.nextBrush(); else if (k === 'KeyZ') this.undo(); else if (k === 'Enter') this.fight();
    } else if (this.mode === 'battle') {
      if (k === 'Space' || k === 'KeyP') { this.paused = !this.paused; this.syncPause(); this.sound.ui(this.paused ? 0.8 : 1.2); }
      else if (k === 'KeyT') this.setSpeed(this.speed === 1 ? 0.2 : 1);
      else if (k === 'KeyC') { const u = this.view.pick(this.world, innerWidth / 2, innerHeight / 2, 1e5); if (u) this.possess(u); }
      else if (k === 'Escape' || k === 'Backspace') this.edit();
    } else if (this.mode === 'over') { if (k === 'Enter') ($('next').hidden ? $('again') : $('next')).click(); else if (k === 'Escape') this.edit(); }
  }
}

const boot = async () => {
  // Hand-lettered "BONK"s need the display font, but never wait long for it.
  try { await Promise.race([Promise.all([document.fonts.load('400 40px "Londrina Solid"'), document.fonts.load('17px "Patrick Hand"')]), new Promise((r) => setTimeout(r, 1800))]); } catch { /* fallback fonts are fine */ }
  try {
    window.tass = new Game(); window.tassReady = true; document.body.classList.add('ready'); $('boot').textContent = '';
    if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  } catch (e) { $('boot').textContent = 'TASS could not start here. It needs a browser with WebGL 2.'; throw e; }
};
boot();
