// Mouse, touch and keyboard, turned into a handful of calls on the game.
const TAP = 9, HOLD = 260;

export class Input {
  constructor(canvas, game) {
    this.game = game; this.c = canvas; this.keys = new Set(); this.touches = new Map(); this.mouse = null;
    this.stick = { x: 0, y: 0, id: null }; this.firing = false; this.hopping = false; this.locked = false;
    const on = (t, e, f, o) => t.addEventListener(e, f, o);
    on(canvas, 'pointerdown', (e) => this.down(e)); on(window, 'pointermove', (e) => this.move(e));
    on(window, 'pointerup', (e) => this.up(e)); on(window, 'pointercancel', (e) => this.up(e, true));
    on(canvas, 'wheel', (e) => { e.preventDefault(); game.touched(); game.view.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaMode ? e.deltaY * 16 : e.deltaY)) * (e.ctrlKey ? 0.01 : 0.0016))); }, { passive: false });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(canvas, 'pointerleave', () => game.hover(null));
    for (const t of ['gesturestart', 'gesturechange', 'dblclick']) on(document, t, (e) => e.preventDefault(), { passive: false });
    on(window, 'keydown', (e) => this.key(e)); on(window, 'keyup', (e) => this.keys.delete(e.code));
    on(window, 'blur', () => { this.keys.clear(); this.firing = false; });
    on(document, 'pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; this.lockT = performance.now(); });
  }

  scale() { const v = this.game.view; return (2 * v.cam.dist * Math.tan((v.camera.fov * Math.PI) / 360)) / innerHeight; }
  drag(dx, dy) { const k = this.scale(), v = this.game.view; this.game.touched(); v.pan(-dx * k, (dy * k) / Math.max(0.45, Math.sin(v.cam.pitch))); }

  down(e) {
    const g = this.game; g.sound.wake();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (e.pointerType === 'touch') document.body.classList.add('touch'); else document.body.classList.remove('touch');
    const p = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, id: e.pointerId, moved: false, mode: null, button: e.button };
    if (g.me) { this.look = p; if (e.pointerType !== 'touch') { this.lock(); if (this.locked) this.firing = true; } return; }
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, p); clearTimeout(this.hold);
      if (this.touches.size === 1) {
        if (g.mode === 'setup') this.hold = setTimeout(() => { if (!p.moved && this.touches.size === 1) { p.mode = 'paint'; g.brushStart(p.x, p.y); if (navigator.vibrate) try { navigator.vibrate(12); } catch { /* not allowed here */ } } }, HOLD);
        if (g.mode === 'setup' && g.tool === 'erase') { p.mode = 'paint'; clearTimeout(this.hold); g.brushStart(p.x, p.y); }
      } else { for (const t of this.touches.values()) { if (t.mode === 'paint') g.brushEnd(); t.mode = 'pinch'; } this.pinch = null; }
      return;
    }
    if (e.button === 2) p.mode = 'orbit';
    else if (e.button === 1 || this.keys.has('Space')) { p.mode = 'pan'; e.preventDefault(); }
    else if (g.mode === 'setup' && g.canBrush(p.x, p.y)) { p.mode = 'paint'; g.brushStart(p.x, p.y); }
    else p.mode = 'pan';
    this.mouse = p; try { this.c.setPointerCapture(e.pointerId); } catch { /* already gone */ }
  }

  move(e) {
    const g = this.game;
    if (g.me) {
      if (this.locked) { // some browsers report one wild jump as the lock begins
        if (performance.now() - this.lockT > 120 && Math.abs(e.movementX) < 260 && Math.abs(e.movementY) < 260) g.turn(e.movementX * 0.0026, -e.movementY * 0.0022);
      }
      else if (this.look && this.look.id === e.pointerId) { const k = e.pointerType === 'touch' ? 0.0062 : 0.0045; g.turn((e.clientX - this.look.x) * k, -(e.clientY - this.look.y) * k * 0.8); if (Math.hypot(e.clientX - this.look.sx, e.clientY - this.look.sy) > TAP) this.look.moved = true; this.look.x = e.clientX; this.look.y = e.clientY; }
      return;
    }
    if (e.pointerType === 'touch') {
      const p = this.touches.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(p.x - p.sx, p.y - p.sy) > TAP) { if (!p.moved) clearTimeout(this.hold); p.moved = true; }
      if (this.touches.size >= 2) return this.two();
      if (p.mode === 'paint') g.brushMove(p.x, p.y); else if (p.moved) this.drag(dx, dy);
      return;
    }
    const m = this.mouse;
    if (!m) { if (e.target === this.c) g.hover(e.clientX, e.clientY); else g.hover(null); return; }
    const dx = e.clientX - m.x, dy = e.clientY - m.y; m.x = e.clientX; m.y = e.clientY;
    if (Math.hypot(m.x - m.sx, m.y - m.sy) > 4) m.moved = true;
    if (m.mode === 'orbit') { g.touched(); g.view.orbit(-dx * 0.0052, dy * 0.0045); }
    else if (m.mode === 'pan') { if (m.moved) this.drag(dx, dy); }
    else if (m.mode === 'paint') g.brushMove(m.x, m.y);
  }

  // Two fingers: pinch to zoom, twist or slide sideways to turn, slide up or down to tilt.
  two() {
    const [a, b] = [...this.touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y), t = Math.atan2(b.y - a.y, b.x - a.x), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, o = this.pinch, v = this.game.view;
    if (o) {
      this.game.touched(); v.zoom(o.d / Math.max(20, d));
      let w = t - o.t; if (w > Math.PI) w -= Math.PI * 2; if (w < -Math.PI) w += Math.PI * 2;
      v.orbit(w - (x - o.x) * 0.004, (y - o.y) * 0.005);
    }
    this.pinch = { d, t, x, y };
  }

  up(e, cancelled) {
    const g = this.game;
    if (this.look && this.look.id === e.pointerId) { if (!this.look.moved && !this.locked && e.pointerType !== 'touch') g.strikeOnce(); this.look = null; }
    if (e.pointerType !== 'touch' && e.target === this.c) this.firing = false;
    if (this.locked) this.firing = false;
    if (e.pointerType === 'touch') {
      const p = this.touches.get(e.pointerId); if (!p) return;
      this.touches.delete(e.pointerId); clearTimeout(this.hold); this.pinch = null;
      if (p.mode === 'paint') g.brushEnd(); else if (!p.moved && !p.mode && !cancelled) g.tap(p.x, p.y);
      for (const t of this.touches.values()) { t.mode = 'pinch'; t.sx = t.x; t.sy = t.y; }
      return;
    }
    const m = this.mouse; if (!m || m.id !== e.pointerId) return;
    this.mouse = null;
    if (m.mode === 'paint') g.brushEnd(); else if (!m.moved && !cancelled) { if (m.button === 2) g.quickErase(m.x, m.y); else if (m.button === 0) g.tap(m.x, m.y); }
  }

  lock() { if (!this.locked && this.c.requestPointerLock) try { const q = this.c.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch { /* drag to look instead */ } }
  unlock() { this.look = null; this.firing = false; this.stick.x = this.stick.y = 0; if (document.pointerLockElement) document.exitPointerLock(); }

  key(e) {
    if (e.target.closest && e.target.closest('dialog[open], input')) return;
    const g = this.game, k = e.code;
    if (e.ctrlKey || e.metaKey) { if (k === 'KeyZ' && g.mode === 'setup') { e.preventDefault(); g.undo(); } return; }
    if (e.altKey) return;
    const button = e.target.tagName === 'BUTTON' && (k === 'Enter' || k === 'Space');
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k) && g.mode !== 'title' && !button && !(k === 'Tab' && g.mode !== 'setup')) e.preventDefault();
    this.keys.add(k); g.sound.wake();
    if (!e.repeat && !button) g.press(k);
  }

  // Held keys, every frame.
  tick(dt) {
    const K = this.keys, g = this.game, h = (a, b) => (K.has(a) ? 1 : 0) - (K.has(b) ? 1 : 0);
    const x = Math.max(-1, Math.min(1, h('KeyD', 'KeyA') + h('ArrowRight', 'ArrowLeft'))), y = Math.max(-1, Math.min(1, h('KeyW', 'KeyS') + h('ArrowUp', 'ArrowDown')));
    if (g.me) return { x: x || this.stick.x, y: y || this.stick.y, fire: this.firing || K.has('KeyF') || K.has('KeyJ'), jump: K.has('Space') || this.hopping };
    if (g.mode === 'title') return null;
    const v = g.view, s = v.cam.dist * dt * (K.has('ShiftLeft') ? 1.7 : 0.85), r = h('KeyE', 'KeyQ'), t = h('KeyR', 'KeyF'), z = h('Minus', 'Equal');
    if (x || y || r || t || z) { g.touched(); v.pan(x * s, y * s); v.orbit(r * dt * 1.7, t * dt); if (z) v.zoom(1 + z * dt * 1.4); }
    return null;
  }
}
