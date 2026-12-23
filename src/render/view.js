// Renderer, lights, camera rig and picking.
import * as T from '../../vendor/three.module.js';
import { Actors } from './actors.js';
import { Effects } from './fx.js';
import { buildScenery } from './scenery.js';
import { UNIT_LIST } from '../sim/units.js';
import { World } from '../sim/world.js';
import { clamp, HIP, NECK, HEAD } from '../sim/body.js';

export class View {
  constructor(canvas, quality) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene(); this.scene.fog = new T.Fog('#ffffff', 60, 160);
    this.camera = new T.PerspectiveCamera(42, 1, 0.1, 400);
    this.sun = new T.DirectionalLight('#fff', 3); this.sun.castShadow = true; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.hemi = new T.HemisphereLight('#fff', '#888', 2);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.actors = new Actors(this.scene);
    this.fx = new Effects(this.scene);
    // Where the camera is, and where it is heading.
    this.cam = { x: 0, z: 0, y: 0, dist: 30, yaw: 0, pitch: 0.6 };
    this.goal = { ...this.cam };
    this.ray = new T.Raycaster(); this.ratio = 1; this.slow = 0;
    this.ghosts = this.makeGhosts();
    this.setQuality(quality);
    this.resize();
  }

  setQuality(q) {
    this.quality = q;
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    this.actors.outlines = true; this.ratio = 1; this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality === 'high' ? 2 : 1.25) * this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Hold on to the width of the field on tall, narrow screens.
    this.camera.fov = w > h ? 42 : clamp((2 * Math.atan(Math.tan(0.42) * Math.min(1.75, h / w) * 0.86) * 180) / Math.PI, 42, 68);
    this.camera.updateProjectionMatrix();
  }

  // Drops resolution when frames run long, and creeps back up when they don't.
  // If a cut doesn't help (a phone capped at 30 fps, say), it is undone.
  pace(ms) {
    this.slow = this.slow * 0.95 + ms * 0.05;
    this.wait = (this.wait || 0) + 1;
    if (this.wait < 80) return;
    if (this.before) {
      const helped = this.slow < this.before * 0.92;
      this.before = 0;
      if (!helped) { this.ratio = this.was; this.wait = -1500; this.resize(); return; }
    }
    if (this.slow > 27 && this.ratio > 0.55) { this.before = this.slow; this.was = this.ratio; this.ratio = Math.max(0.55, this.ratio * 0.8); this.wait = 0; this.resize(); }
    else if (this.slow < 17.2 && this.ratio < 1) { this.ratio = Math.min(1, this.ratio * 1.06); this.wait = -120; this.resize(); }
  }

  setMap(map) {
    if (this.look) { this.scene.remove(this.look.group); this.look.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    this.map = map; const k = (this.look = buildScenery(map)); this.scene.add(k.group);
    this.scene.fog.color.set(k.fog[0]); this.scene.fog.near = k.fog[1]; this.scene.fog.far = k.fog[2];
    this.actors.setFog(this.scene.fog.color, k.fog[1], k.fog[2]);
    this.sun.color.set(k.sun[0]); this.sun.intensity = k.sun[1]; this.sunDir = new T.Vector3(...k.sun[2]).normalize();
    this.hemi.color.set(k.amb[0]); this.hemi.groundColor.set(k.amb[1]); this.hemi.intensity = k.amb[2];
    this.dust = new T.Color(k.dust); this.fx.clear();
  }

  home(instant) {
    const tall = innerHeight > innerWidth;
    // On a tall screen, look down the length of the field: Red near, Blue far.
    Object.assign(this.goal, { x: tall ? -1 : 0, z: tall ? 0 : 1, y: 0, dist: this.look.cam.dist * (tall ? 1.02 : 0.9), yaw: tall ? -Math.PI / 2 : 0, pitch: tall ? 0.86 : this.look.cam.pitch });
    if (instant) Object.assign(this.cam, this.goal);
  }

  // Moves the camera's focus across the ground, relative to where it faces.
  pan(right, fwd) {
    const g = this.goal, c = Math.cos(g.yaw), s = Math.sin(g.yaw), [lx, lz] = this.map.limit;
    g.x = clamp(g.x + right * c - fwd * s, -lx, lx); g.z = clamp(g.z - right * s - fwd * c, -lz, lz);
  }
  orbit(dyaw, dpitch) { this.goal.yaw += dyaw; this.goal.pitch = clamp(this.goal.pitch + dpitch, 0.12, 1.45); }
  zoom(f) { this.goal.dist = clamp(this.goal.dist * f, 4, 62); }

  // Slides the picture so panels don't cover the middle of it.
  frame(x, y, real) {
    const o = (this.off = this.off || { x, y }), k = 1 - Math.exp(-real * 5); o.x += (x - o.x) * k; o.y += (y - o.y) * k;
    const w = innerWidth, h = innerHeight; this.camera.setViewOffset(w, h, o.x * w, o.y * h, w, h);
  }

  update(W, dt, real, focus) {
    const c = this.cam, g = this.goal, k = 1 - Math.exp(-real * 11), cam = this.camera;
    if (focus) this.chase(W, focus, real);
    else {
      const gy = Math.max(-6, this.map.height(g.x, g.z)); g.y = clamp(gy, 0, 4);
      for (const q of ['x', 'y', 'z', 'dist', 'yaw', 'pitch']) c[q] += (g[q] - c[q]) * k;
      const cp = Math.cos(c.pitch) * c.dist;
      cam.position.set(c.x + Math.sin(c.yaw) * cp, c.y + 0.8 + Math.sin(c.pitch) * c.dist, c.z + Math.cos(c.yaw) * cp);
      const low = this.map.height(cam.position.x, cam.position.z) + 0.6; if (low > cam.position.y) cam.position.y = low;
      cam.lookAt(c.x, c.y + 0.8, c.z);
    }
    if (this.fx.shake > 0 && !this.calm) { const s = this.fx.shake ** 2 * 0.35; cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; cam.position.z += (Math.random() - 0.5) * s; }
    // The shadow box follows the view and snaps to its own texels.
    const far = focus ? 13 : clamp(c.dist * 0.92, 12, 40), sh = this.sun.shadow, tx = focus ? this.fc.x : c.x, tz = focus ? this.fc.z : c.z;
    if (Math.abs(sh.camera.right - far) > 0.5) { sh.camera.left = sh.camera.bottom = -far; sh.camera.right = sh.camera.top = far; sh.camera.near = 1; sh.camera.far = 150; sh.camera.updateProjectionMatrix(); }
    const step = (far * 2) / sh.mapSize.x * 8, sx = Math.round(tx / step) * step, sz = Math.round(tz / step) * step;
    this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx, 0, sz).addScaledVector(this.sunDir, 70);
    this.look.dome.position.set(cam.position.x, 0, cam.position.z);
    if (this.look.tick) this.look.tick(W.time, dt);
    this.fx.update(dt, W, cam);
    const mark = this.fx.mark; mark.visible = !!focus; // which one is you
    if (focus) { const b = focus.b, s = focus.s; mark.position.set(W.x[b], W.y[b] + (0.78 + Math.sin(W.time * 5) * 0.05) * s, W.z[b]); mark.scale.setScalar(s); }
    this.actors.eye = focus ? cam.position : null; this.actors.me = focus;
    this.actors.draw(W, dt);
  }

  // Over-the-shoulder camera for a fighter you've taken over.
  chase(W, u, dt) {
    const b = u.b, L = u.look || { yaw: u.yaw, pitch: 0 }, s = Math.max(1, u.s), f = (this.fc = this.fc || { x: W.x[b], y: W.y[b], z: W.z[b] }), k = 1 - Math.exp(-dt * 10);
    f.x += (W.x[b + HIP] - f.x) * k; f.y += (W.y[b + NECK] + 0.25 * u.s - f.y) * k; f.z += (W.z[b + HIP] - f.z) * k;
    const d = 5 * s, p = clamp(-L.pitch + 0.26, -0.4, 1.25), cp = Math.cos(p) * d, sy = Math.sin(L.yaw), cy = Math.cos(L.yaw), side = 0.5 * s;
    const cam = this.camera, px = f.x - sy * cp - cy * side, pz = f.z - cy * cp + sy * side;
    let py = f.y + 0.35 * s + Math.sin(p) * d; const low = this.map.height(px, pz); if (low > -5) py = Math.max(py, low + 0.35);
    L.at = { x: px + sy * Math.cos(L.pitch) * 20, y: py + Math.sin(L.pitch - 0.17) * 20, z: pz + cy * Math.cos(L.pitch) * 20 };
    cam.position.set(px, py, pz); cam.lookAt(px + sy * Math.cos(L.pitch) * 20, py + Math.sin(L.pitch - 0.17) * 20, pz + cy * Math.cos(L.pitch) * 20);
    Object.assign(this.goal, { x: f.x, z: f.z, yaw: L.yaw + Math.PI, dist: Math.max(12, this.goal.dist * 0.99) }); Object.assign(this.cam, { x: f.x, z: f.z, yaw: this.goal.yaw });
  }

  render() { this.renderer.render(this.scene, this.camera); }

  aim(px, py) { this.ray.setFromCamera(new T.Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), this.camera); return this.ray.ray; }

  // Where a screen point meets the ground, by walking along the ray.
  ground(px, py) {
    const { origin: o, direction: d } = this.aim(px, py), m = this.map;
    let t = 0, prev = 0;
    for (let i = 0; i < 420; i++) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, h = m.height(x, z);
      if (y <= h && h > m.killY) {
        let a = prev, b = t;
        for (let k = 0; k < 12; k++) { const q = (a + b) / 2; if (o.y + d.y * q <= m.height(o.x + d.x * q, o.z + d.z * q)) b = q; else a = q; }
        return { x: o.x + d.x * b, y: o.y + d.y * b, z: o.z + d.z * b };
      }
      if (t > 160 || y < m.killY) return null;
      prev = t; t += Math.max(0.12, (y - Math.max(h, 0)) * 0.35);
    }
    return null;
  }

  // The fighter nearest to a screen point, if any is close enough.
  pick(W, px, py, slack = 26) {
    let best = null, score = slack; const v = new T.Vector3();
    for (const u of W.units) {
      if (!u.alive) continue;
      for (const [i, k] of [[HEAD, 1], [NECK, 0.9], [HIP, 0.95]]) {
        v.set(W.x[u.b + i], W.y[u.b + i], W.z[u.b + i]); const depth = v.distanceTo(this.camera.position); v.project(this.camera);
        if (v.z > 1) continue;
        const d = Math.hypot((v.x + 1) / 2 * innerWidth - px, (1 - v.y) / 2 * innerHeight - py) * k - (u.s * 0.35 * innerHeight) / depth;
        if (d < score) { score = d; best = u; }
      }
    }
    return best;
  }

  makeGhosts() {
    const m = new T.InstancedMesh(new T.RingGeometry(0.3, 0.44, 22).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }), 32);
    m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(96).fill(1), 3); m.count = 0; m.frustumCulled = false; m.renderOrder = 6; this.scene.add(m); return m;
  }
  showGhosts(spots, size) {
    const m = this.ghosts, M = new T.Matrix4(); m.count = spots.length;
    spots.forEach((s, i) => { M.makeScale(size, 1, size).setPosition(s.x, this.map.height(s.x, s.z) + 0.08, s.z); m.setMatrixAt(i, M); m.instanceColor.setXYZ(i, ...(s.ok ? (s.team ? [0.02, 0.13, 0.85] : [0.8, 0.03, 0.02]) : [0.25, 0.25, 0.3])); });
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  }

  // Small portraits of every unit for the picker, drawn with the real models.
  portraits(size, done) {
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 0.1, 50), sun = new T.DirectionalLight('#fff4de', 3), out = {};
    sun.position.set(2.5, 5, 5); scene.add(sun, new T.HemisphereLight('#ffffff', '#b8c4e0', 2.1));
    const flat = { height: () => 0, grip: () => 1, limit: [50, 50], floor: -40, killY: -20, solids: [] };
    const actors = new Actors(scene, 3), r = this.renderer; actors.setFog(new T.Color('#fff'), 900, 999);
    r.setPixelRatio(1); r.setSize(size, size, false); r.setClearColor('#ffffff', 1);
    for (const def of UNIT_LIST) for (const team of [0, 1]) {
      const W = new World(flat, 3), u = W.spawn(def.id, team, 0, 0); u.yaw = u.wantYaw = team ? -0.62 : 0.62; u.seed = 0.5;
      for (let i = 0; i < 50; i++) { W.step(1 / 60); u.x0 = W.x[u.b + HIP]; }
      actors.draw(W, 0);
      const s = u.s, wide = def.horse ? 1.25 : def.weapon.len > 1.1 ? 1.12 : 1, x = W.x[u.b + HIP], z = W.z[u.b + HIP];
      cam.position.set(x + (team ? -0.06 : 0.06) * s, 1.6 * s, z + 3.7 * s * wide); cam.lookAt(x + (team ? -0.06 : 0.06) * s, 1.38 * s, z);
      r.render(scene, cam);
      const c = document.createElement('canvas'); c.width = c.height = size;
      c.getContext('2d').drawImage(r.domElement, 0, 0); (out[def.id] = out[def.id] || [])[team] = c.toDataURL();
    }
    this.resize(); done(out);
  }
}
