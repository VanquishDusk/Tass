// The four battlefields as seen: terrain, props, sky and light.
import * as T from '../../vendor/three.module.js';
import { Build } from './gear.js';
import { toon } from './materials.js';
import { random, clamp } from '../sim/body.js';

const box = (x, y, z) => new T.BoxGeometry(x, y, z);
const tube = (a, b, h, n = 12) => new T.CylinderGeometry(a, b, h, n);
const cone = (r, h, n = 8) => new T.ConeGeometry(r, h, n);
const ball = (r, w = 12, h = 9) => new T.SphereGeometry(r, w, h);
const lathe = (pts, n = 24) => new T.LatheGeometry(pts.map((p) => new T.Vector2(...p)), n);
const rock = (r, seed) => {
  const g = new T.IcosahedronGeometry(r, 1), p = g.attributes.position, seen = {}, rnd = random(seed * 1000 + 3);
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    const f = (seen[k] = seen[k] || 0.82 + rnd() * 0.34);
    p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
};

const paint = toon({ vertexColors: true });
const solid = (build, shadow = true) => { const m = new T.Mesh(build.done(), paint); m.castShadow = shadow; m.receiveShadow = true; return m; };

function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// A surface that follows map.height, coloured by paintAt(x, z, y).
function terrain(map, w, d, nx, nz, paintAt, mat) {
  const pos = [], col = [], uv = [], idx = [], c = new T.Color();
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = (i / nx - 0.5) * w, z = (j / nz - 0.5) * d, y = map.height(x, z);
    pos.push(x, y, z); uv.push(i / nx, 1 - j / nz);
    if (paintAt) { c.set(paintAt(x, z, y)); col.push(c.r, c.g, c.b); }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  if (paintAt) g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new T.Mesh(g, mat || toon({ vertexColors: true }));
  m.receiveShadow = true;
  return m;
}

const mixHex = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);

// Slightly shaky pen strokes for the doodles in the margins.
function pen(g, rnd, color, width) {
  return (pts, close) => {
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.globalAlpha = pass ? 0.35 : 0.8;
      g.beginPath();
      const j = () => (rnd() - 0.5) * width * 1.4;
      g.moveTo(pts[0][0] + j(), pts[0][1] + j());
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        g.quadraticCurveTo((ax + bx) / 2 + j() * 2, (ay + by) / 2 + j() * 2, bx + j(), by + j());
      }
      if (close) g.closePath();
      g.stroke();
    }
    g.globalAlpha = 1;
  };
}
const arc = (x, y, r, a = 0, b = Math.PI * 2, n = 14) => Array.from({ length: n + 1 }, (_, i) => [x + Math.cos(a + ((b - a) * i) / n) * r, y + Math.sin(a + ((b - a) * i) / n) * r]);

function pageTexture(side) {
  return canvas(1350, 1700, (g, w, h) => { // 50 px per metre
    const rnd = random(side ? 21 : 8);
    g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(90,80,60,${rnd() * 0.05})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2); }
    const sh = g.createLinearGradient(side ? 0 : w, 0, side ? 260 : w - 260, 0);
    sh.addColorStop(0, 'rgba(60,70,110,.42)'); sh.addColorStop(0.18, 'rgba(60,70,110,.16)'); sh.addColorStop(1, 'rgba(60,70,110,0)');
    g.strokeStyle = '#a9c8ec'; g.lineWidth = 3;
    for (let y = 170; y < h; y += 62) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = '#f08d8d'; g.lineWidth = 4;
    const mx = side ? 210 : 150;
    g.beginPath(); g.moveTo(mx, 0); g.lineTo(mx, h); g.moveTo(mx + 9, 0); g.lineTo(mx + 9, h); g.stroke();
    g.fillStyle = sh; g.fillRect(0, 0, w, h);
    const p = pen(g, rnd, side ? '#3565cf' : '#d6453d', 6), q = pen(g, rnd, '#7a7f92', 5);
    const man = (x, y, s, f) => { p(arc(x, y, 17 * s)); p([[x, y + 17 * s], [x, y + 62 * s]]); p([[x, y + 62 * s], [x - 18 * s, y + 98 * s]]); p([[x, y + 62 * s], [x + 18 * s, y + 98 * s]]); p([[x - 24 * s * f, y + 48 * s], [x, y + 30 * s], [x + 34 * s * f, y + 22 * s]]); p([[x + 34 * s * f, y + 22 * s], [x + 60 * s * f, y - 26 * s]]); };
    const star = (x, y, r, k) => k(Array.from({ length: 6 }, (_, i) => { const a = (i * 4 * Math.PI) / 5 - Math.PI / 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }));
    // Top margin and bottom corners, clear of the fighting
    if (side) {
      man(1000, 50, 0.85, -1); man(1110, 56, 0.8, -1); star(700, 85, 42, p); star(800, 60, 24, p);
      p([[330, 60], [430, 60], [430, 30], [500, 85], [430, 140], [430, 110], [330, 110]], true);
      q(arc(1170, 1560, 60, 0, 17, 60).map(([x, y], i) => [1170 + (x - 1170) * (i / 60), 1560 + (y - 1560) * (i / 60)]));
      q([[70, 900], [70, 990]]); q([[110, 900], [110, 990]]); q([[40, 930], [140, 930]]); q([[40, 962], [140, 962]]); q(arc(55, 912, 10)); q([[82, 938], [98, 954]]); q([[98, 938], [82, 954]]);
    } else {
      man(330, 50, 0.85, 1); man(450, 56, 0.8, 1); star(640, 80, 42, p);
      p([[800, 140], [800, 60], [830, 85], [860, 45], [890, 85], [920, 60], [920, 140]], true);
      p(arc(1090, 80, 36, 2.6, 3.8 + Math.PI * 2 - 1.2, 12)); q(arc(85, 1000, 40)); q([[70, 990], [71, 996]]); q([[100, 990], [101, 996]]); q(arc(85, 1002, 22, 0.3, 2.8, 8));
      q([[230, 1580], [300, 1540], [370, 1590], [440, 1540], [510, 1590], [580, 1545]]);
    }
  });
}

function woodTexture(a, b, c) {
  return canvas(1024, 1024, (g, w, h) => {
    const rnd = random(77);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = `#${mixHex(a, b, rnd()).getHexString()}`; g.fillRect(0, (i * h) / 5, w, h / 5);
      for (let k = 0; k < 26; k++) {
        const y = (i * h) / 5 + rnd() * (h / 5), amp = 2 + rnd() * 6, ph = rnd() * 6;
        g.strokeStyle = c; g.globalAlpha = 0.05 + rnd() * 0.16; g.lineWidth = 1 + rnd() * 3; g.beginPath();
        for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin((x / w) * Math.PI * 4 + ph) * amp);
        g.stroke();
      }
      g.globalAlpha = 0.5; g.fillStyle = c; g.fillRect(0, (i * h) / 5, w, 3); g.globalAlpha = 1;
    }
  });
}

function sky(top, mid, low) {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new T.Color(top) }, b: { value: new T.Color(mid) }, c: { value: new T.Color(low) } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying float h; uniform vec3 a,b,c; void main(){ vec3 k = h>0. ? mix(b,a,smoothstep(0.,.55,h)) : mix(b,c,smoothstep(0.,.35,-h)); gl_FragColor = vec4(k,1.);\n#include <colorspace_fragment>\n}',
  });
  const s = new T.Mesh(new T.SphereGeometry(190, 24, 16), m); s.frustumCulled = false; s.renderOrder = -10;
  return s;
}

function pencil(b, x, y, z, yaw, len, r, color) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (d) => [x + c * d, y, z - s * d];
  const o = (d) => ({ p: at(d), r: [0, yaw, 0] });
  const lay = (g) => g.rotateZ(-Math.PI / 2);
  b.add(lay(tube(r, r, len, 6)), color, o(0)).add(lay(tube(r * 0.72, r * 0.72, len + 0.02, 6)), color, o(0))
    .add(lay(cone(r, r * 2.6, 6)), '#f3d6a4', o(len / 2 + r * 1.3)).add(lay(cone(r * 0.4, r * 1.05, 6)), '#262b45', o(len / 2 + r * 2.12))
    .add(lay(tube(r * 1.05, r * 1.05, r * 1.6, 12)), '#cfd6e2', o(-len / 2 - r * 0.8)).add(lay(tube(r * 0.95, r * 0.95, r * 1.6, 12)), '#f48fa0', o(-len / 2 - r * 2.2));
}

const builders = {
  notebook(map, g) {
    const wood = woodTexture('#c98d55', '#b87a45', '#6d4020'); wood.wrapS = wood.wrapT = T.RepeatWrapping; wood.repeat.set(3, 2);
    const desk = new T.Mesh(box(90, 3, 58), toon({ map: wood })); desk.position.y = -1.5; desk.receiveShadow = true; g.add(desk);
    const [PX, PZ] = map.page, b = new Build();
    b.add(box(PX * 2 + 1.4, 0.12, PZ * 2 + 1.4), '#22856f', { p: [0, 0.06, 0] });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.add(box(PX - 0.06 * i, 0.07, PZ * 2 - 0.1 * i), i % 2 ? '#dcd9ce' : '#f4f2ea', { p: [s * (PX - 0.06 * i) / 2, 0.14 + i * 0.06, 0] });
    for (const side of [0, 1]) {
      const n = 60, pos = [], uv = [], idx = [];
      for (let i = 0; i <= n; i++) { const a = (i / n) ** 1.7 * PX, x = side ? a : -a; for (const z of [-PZ, PZ]) { pos.push(x, map.height(x * 0.9999, 0) + 0.005, z); uv.push(side ? a / PX : 1 - a / PX, z > 0 ? 0 : 1); } }
      for (let i = 0; i < n; i++) { const k = i * 2; side ? idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) : idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); q.setIndex(idx); q.computeVertexNormals();
      const m = new T.Mesh(q, toon({ map: pageTexture(side) })); m.receiveShadow = true; g.add(m);
    }
    for (const s of map.solids) {
      if (s.kind === 'eraser') b.add(box(s.hx * 1.25, s.h, s.hz * 2), '#f58ea0', { p: [s.x + Math.cos(s.yaw) * s.hx * 0.37, s.base + s.h / 2, s.z - Math.sin(s.yaw) * s.hx * 0.37], r: [0, s.yaw, 0] }).add(box(s.hx * 1.0, s.h * 1.04, s.hz * 2.06), '#2a5bd0', { p: [s.x - Math.cos(s.yaw) * s.hx * 0.5, s.base + s.h / 2, s.z + Math.sin(s.yaw) * s.hx * 0.5], r: [0, s.yaw, 0] });
      if (s.kind === 'paperball') b.add(rock(s.r * 1.08, s.r + (s.twin ? 1 : 0)), '#f1efe6', { p: [s.x, s.base + s.r * 0.8, s.z] });
    }
    pencil(b, -4, 0.62, -21.5, 0.04, 30, 0.62, '#f7b52c');
    pencil(b, 33.5, 0.5, 9, 1.35, 17, 0.5, '#e8443a');
    pencil(b, -34.5, 0.5, 3, 1.75, 15, 0.5, '#2f6de0');
    // Mug
    b.add(lathe([[0, 0], [3.1, 0], [3.4, 0.3], [3.4, 6.4], [3.1, 6.6], [2.95, 6.4], [2.95, 5.4], [0, 5.4]], 28), '#f6f3ea', { p: [-35, 0, -19] }).add(tube(2.94, 2.94, 0.1, 28), '#5a3320', { p: [-35, 5.6, -19] })
      .add(new T.TorusGeometry(1.7, 0.42, 8, 18), '#f6f3ea', { p: [-31.3, 3.3, -18], r: [0, -0.3, 0] }).add(tube(3.43, 3.43, 0.7, 28), '#e8443a', { p: [-35, 4.4, -19] });
    // Stack of books along the back
    [['#d8483f', 15, 2.2, 8, 0.05], ['#3a8f86', 13.4, 1.8, 7.4, -0.08], ['#f3b63a', 12, 1.5, 7, 0.14]].reduce((y, [c, w, h, d, r]) => {
      b.add(box(w, h * 0.16, d), c, { p: [31, y + h * 0.08, -23], r: [0, r, 0] }).add(box(w * 0.96, h * 0.7, d * 0.94), '#f4f0e2', { p: [31, y + h / 2, -23.1], r: [0, r, 0] }).add(box(w, h * 0.16, d), c, { p: [31, y + h * 0.92, -23], r: [0, r, 0] }).add(box(w, h, 0.3), c, { p: [31 + Math.sin(r) * d / 2, y + h / 2, -23 + Math.cos(r) * d / 2], r: [0, r, 0] });
      return y + h;
    }, 0);
    // Sticky notes, dice, sharpener
    b.add(box(6, 0.8, 6), '#ffe14a', { p: [-34, 0.4, 19], r: [0, 0.2, 0] }).add(box(6, 0.06, 6), '#ffec86', { p: [-33.8, 0.84, 18.9], r: [0.02, 0.32, 0.03] });
    b.add(box(3, 1.8, 2.2), '#9aa5ba', { p: [35, 0.9, 20], r: [0, -0.5, 0] }).add(tube(0.55, 0.55, 0.1, 14), '#262b45', { p: [35.6, 0.9, 21.05], r: [Math.PI / 2, 0, 0.5] }).add(box(2, 0.08, 1), '#e8edf5', { p: [35, 1.84, 20], r: [0, -0.2, 0] });
    for (let i = 0; i < 9; i++) b.add(new T.TorusGeometry(0.5, 0.07, 4, 9, 4), i % 2 ? '#f3d6a4' : '#f7b52c', { p: [31.5 + (i % 3) * 0.8 + i * 0.1, 0.12, 17 + (i * 7 % 5) * 0.7], r: [1.3, i, i] });
    g.add(solid(b));
    // Ruler along the front edge
    const ruler = new T.Mesh(box(34, 0.24, 3.2), [0, 0, 1, 0, 0, 0].map((t) => toon(t ? { map: rulerTexture(34) } : { color: '#ef9f2e' }))); ruler.position.set(5, 0.12, 21.6); ruler.rotation.y = 0.03; ruler.castShadow = ruler.receiveShadow = true; g.add(ruler);
    const floor = new T.Mesh(new T.CircleGeometry(170, 40), new T.MeshBasicMaterial({ color: '#4d7f86' })); floor.rotation.x = -Math.PI / 2; floor.position.y = -45; g.add(floor);
    return { sky: ['#5fa3a8', '#a9d6d0', '#4d7f86'], fog: ['#a9d6d0', 70, 190], sun: ['#fff1d8', 2.75, [-16, 30, 14]], amb: ['#eaf6ff', '#c9a27c', 1.75], dust: '#e6e1d2', cam: { dist: 30, pitch: 0.62 } };
  },

  meadow(map, g) {
    const rnd = random(4);
    const m = terrain(map, 150, 130, 120, 104, (x, z, y) => {
      const n = Math.sin(x * 0.7 + z * 0.3) * Math.sin(z * 0.55 - x * 0.2) * 0.5 + 0.5, stripe = (Math.floor((z + 200) / 3.4) % 2) * 0.16;
      return mixHex('#4f9f4f', '#86bd52', clamp(0.25 + y * 0.12 + n * 0.3 + stripe, 0, 1));
    });
    m.receiveShadow = true; g.add(m);
    const b = new Build();
    for (const s of map.solids) {
      if (s.kind === 'tree') {
        const y = s.base, h = s.h, c = ['#2f8f4e', '#3fa652', '#57b34d'][Math.floor(s.v * 3)];
        b.add(tube(0.22, 0.38, h * 0.62, 7), '#8d5a34', { p: [s.x, y + h * 0.28, s.z] });
        b.add(rock(1.5, s.v), c, { p: [s.x, y + h * 0.78, s.z], s: [1, 0.95, 1] }).add(rock(1.05, s.v + 1), mixHex(c, '#ffffff', 0.1), { p: [s.x + 0.75, y + h * 0.95, s.z + 0.3] }).add(rock(0.95, s.v + 2), c, { p: [s.x - 0.75, y + h * 0.92, s.z - 0.25] });
      } else b.add(rock(s.r * 1.1, s.v), '#a9afb8', { p: [s.x, s.base + s.h * 0.35, s.z], s: [1, 0.85, 1] }).add(rock(s.r * 0.5, s.v + 1), '#8f96a3', { p: [s.x + s.r, s.base + 0.15, s.z + s.r * 0.5] });
    }
    for (let i = 0; i < 70; i++) { // flowers
      const x = (rnd() - 0.5) * 64, z = (rnd() - 0.5) * 46, y = map.height(x, z), c = ['#ffffff', '#ffd23f', '#ff8fb0', '#c79bff'][i % 4];
      b.add(tube(0.02, 0.02, 0.34, 4), '#3f8f3f', { p: [x, y + 0.17, z] }).add(new T.IcosahedronGeometry(0.1, 0), c, { p: [x, y + 0.38, z], s: [1.2, 0.7, 1.2] });
    }
    // Windmill on the far hill
    const wy = map.height(-24, -34);
    b.add(tube(1.5, 2.3, 7, 8), '#f5efe0', { p: [-24, wy + 3.2, -34] }).add(cone(2, 2, 8), '#d8483f', { p: [-24, wy + 7.6, -34] }).add(box(1, 1.8, 0.3), '#8d5a34', { p: [-24, wy + 0.8, -31.9] });
    g.add(solid(b));
    const sails = new Build(); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; sails.add(box(0.9, 4, 0.1), '#ffffff', { p: [Math.sin(a) * 2.6, Math.cos(a) * 2.6, 0], r: [0, 0, -a] }).add(box(0.16, 4.8, 0.16), '#8d5a34', { p: [Math.sin(a) * 2.4, Math.cos(a) * 2.4, 0.05], r: [0, 0, -a] }); }
    const wheel = solid(sails); wheel.position.set(-24, wy + 6.6, -31.8); g.add(wheel);
    const blades = new T.InstancedMesh(cone(0.05, 0.42, 3), toon({ color: '#7cc552' }), 900), M = new T.Matrix4();
    for (let i = 0; i < 900; i++) { const x = (rnd() - 0.5) * 80, z = (rnd() - 0.5) * 60; M.makeRotationZ((rnd() - 0.5) * 0.7).setPosition(x, map.height(x, z) + 0.13, z); blades.setMatrixAt(i, M); }
    blades.receiveShadow = true; g.add(blades);
    const clouds = new Build(); for (let i = 0; i < 12; i++) { const a = rnd() * 6.28, r = 95 + rnd() * 40, y = 26 + rnd() * 26; for (let k = 0; k < 4; k++) clouds.add(ball(3 + rnd() * 4, 9, 7), '#ffffff', { p: [Math.cos(a) * r + (k - 1.5) * 4.6, y + rnd() * 2, Math.sin(a) * r], s: [1.2, 0.7, 1] }); }
    const cl = new T.Mesh(clouds.done(), new T.MeshBasicMaterial({ color: '#ffffff', fog: false })); g.add(cl);
    return { sky: ['#3f9be8', '#bfe6ff', '#8fcf6a'], fog: ['#c8eaf7', 55, 150], sun: ['#fff0cc', 2.5, [-18, 28, 12]], amb: ['#d9ecff', '#8fae7a', 1.55], dust: '#cfe3a8', cam: { dist: 30, pitch: 0.55 },
      tick: (t, dt) => { wheel.rotation.z += dt * 0.6; cl.rotation.y += dt * 0.004; } };
  },

  bridge(map, g) {
    const { edge, z: bz, w, far, depth } = map.gap, b = new Build(), len = far - edge, floor = map.floor;
    const cols = [['#f4d3bd', '#d8483f', '#7a4fb5', '#f3b63a'], ['#c9d9ee', '#2f6de0', '#3aa695', '#f3b63a']];
    for (const s of [-1, 1]) {
      let y = 0;
      cols[s > 0 ? 1 : 0].forEach((c, i) => {
        const h = [4.6, 6, 5, 6.4][i], grow = i ? 0.7 + (i % 2) * 1.2 : 0, L = len + grow, D = depth * 2 + grow, cx = s * (edge + len / 2 + (i ? 0.7 * (i % 2 ? 1 : -0.3) : 0));
        b.add(box(L, 0.5, D), c, { p: [cx, y - 0.25, 0] }).add(box(L, 0.5, D), c, { p: [cx, y - h + 0.25, 0] }).add(box(0.5, h, D), c, { p: [cx + s * (L / 2 - 0.25), y - h / 2, 0] });
        for (let k = 0; k < 7; k++) b.add(box(L - 0.9 - (k % 2) * 0.12, (h - 1) / 7, D - 0.7 - (k % 2) * 0.12), k % 2 ? '#e4dfcf' : '#f7f3e6', { p: [cx - s * 0.1, y - 0.5 - ((k + 0.5) * (h - 1)) / 7, 0] });
        y -= h;
      });
      // Gilt frame printed on the cover
      for (const q of [-1, 1]) b.add(box(len - 3, 0.02, 0.16), s < 0 ? '#d8483f' : '#2f6de0', { p: [s * (edge + len / 2), 0.005, q * (depth - 1.4)] }).add(box(0.16, 0.02, depth * 2 - 2.8), s < 0 ? '#d8483f' : '#2f6de0', { p: [s * (edge + len / 2 + (q * (len - 3)) / 2), 0.005, 0] });
    }
    for (const s of map.solids) {
      b.add(new T.BoxGeometry(s.hx * 2, s.h, s.hz * 2), '#fbfaf5', { p: [s.x, s.base + s.h / 2, s.z], r: [0, s.yaw, 0] });
      const pip = (lx, ly, lz, r) => b.add(tube(0.15, 0.15, 0.04, 10), '#262b45', { p: [s.x + Math.cos(s.yaw) * lx + Math.sin(s.yaw) * lz, s.base + s.h / 2 + ly, s.z - Math.sin(s.yaw) * lx + Math.cos(s.yaw) * lz], r });
      for (const [x, z] of [[0, 0], [0.45, 0.45], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45]]) pip(x, s.h / 2, z, [0, 0, 0]);
      for (const x of [-0.4, 0, 0.4]) pip(x, x, s.hz, new T.Euler().setFromQuaternion(new T.Quaternion().setFromEuler(new T.Euler(0, s.yaw, 0)).multiply(new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, 0)))).toArray().slice(0, 3));
    }
    pencil(b, -14, floor + 0.9, 28, 0.5, 34, 0.9, '#f7b52c'); pencil(b, 20, floor + 0.8, -30, -0.2, 30, 0.8, '#3aa695');
    b.add(ball(5, 20, 14), '#f58a2e', { p: [2, floor + 5, -34] });
    g.add(solid(b));
    const tex = rulerTexture(16);
    for (const q of [-1, 1]) { const r = new T.Mesh(box(16.4, 0.16, w * 2), [0, 0, 1, 0, 0, 0].map((t) => toon(t ? { map: tex } : { color: '#ef9f2e' }))); r.position.set(0, 0.07, q * bz); if (q < 0) r.rotation.y = Math.PI; r.castShadow = r.receiveShadow = true; g.add(r); }
    const wood = woodTexture('#8a5a72', '#7b4e66', '#4a2c45'); wood.wrapS = wood.wrapT = T.RepeatWrapping; wood.repeat.set(4, 4);
    const desk = new T.Mesh(new T.CircleGeometry(150, 48), toon({ map: wood })); desk.rotation.x = -Math.PI / 2; desk.position.y = floor; desk.receiveShadow = true; g.add(desk);
    return { sky: ['#5b6fc0', '#ffc9a3', '#8a5a72'], fog: ['#f0b7a4', 60, 170], sun: ['#ffe2b8', 2.8, [-20, 26, 16]], amb: ['#ffe3e0', '#9a6a8a', 1.7], dust: '#f0dcc0', cam: { dist: 30, pitch: 0.66 } };
  },

  pond(map, g) {
    const rnd = random(9), [RX, RZ] = map.ice;
    g.add(terrain(map, 150, 130, 130, 112, (x, z, y) => mixHex('#dcebf8', '#ffffff', clamp(0.35 + y * 0.35 + Math.sin(x * 0.8) * Math.cos(z * 0.7) * 0.15, 0, 1))));
    const ice = canvas(1024, 1024, (c, w, h) => {
      const f = c.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w / 2); f.addColorStop(0, '#7cc3e8'); f.addColorStop(0.8, '#a5dbf3'); f.addColorStop(1, '#d5f0fb'); c.fillStyle = f; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#ffffff'; c.lineCap = 'round';
      for (let i = 0; i < 26; i++) { let x = rnd() * w, y = rnd() * h, a = rnd() * 6.28; c.lineWidth = 2 + rnd() * 4; c.globalAlpha = 0.35 + rnd() * 0.4; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 7; k++) { a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * 44; y += Math.sin(a) * 44; c.lineTo(x, y); } c.stroke(); }
      c.globalAlpha = 0.5; c.lineWidth = 3; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(rnd() * w, rnd() * h, 60 + rnd() * 160, rnd() * 6, rnd() * 6 + 1.4); c.stroke(); }
    });
    const disc = new T.CircleGeometry(1, 64); const top = new T.Mesh(disc, toon({ map: ice })); top.rotation.x = -Math.PI / 2; top.scale.set(RX * 1.03, RZ * 1.03, 1); top.position.y = 0.02; top.receiveShadow = true; g.add(top);
    const b = new Build();
    for (const s of map.solids) {
      if (s.kind === 'pine') {
        const y = s.base, h = s.h; b.add(tube(0.18, 0.3, h * 0.3, 7), '#7b4a30', { p: [s.x, y + h * 0.13, s.z] });
        for (let k = 0; k < 3; k++) b.add(cone(1.5 - k * 0.38, h * 0.42, 8), ['#2d7a6a', '#35897a', '#3f9886'][k], { p: [s.x, y + h * (0.4 + k * 0.23), s.z], r: [0, s.v * 6 + k, 0] }).add(cone((1.5 - k * 0.38) * 0.62, h * 0.27, 8), '#ffffff', { p: [s.x, y + h * (0.485 + k * 0.23), s.z], r: [0, s.v * 6 + k, 0] });
      } else {
        const y = s.base, f = Math.sign(-s.x);
        b.add(ball(0.9), '#ffffff', { p: [s.x, y + 0.7, s.z] }).add(ball(0.62), '#ffffff', { p: [s.x, y + 1.75, s.z] }).add(ball(0.44), '#ffffff', { p: [s.x, y + 2.55, s.z] }).add(cone(0.09, 0.5, 6), '#f58a2e', { p: [s.x + f * 0.6, y + 2.55, s.z], r: [0, 0, -f * Math.PI / 2] })
          .add(tube(0.3, 0.3, 0.45, 12), '#262b45', { p: [s.x, y + 3.1, s.z] }).add(tube(0.5, 0.5, 0.06, 12), '#262b45', { p: [s.x, y + 2.9, s.z] }).add(tube(0.5, 0.52, 0.16, 12), s.x < 0 ? '#e8332a' : '#1f63ea', { p: [s.x, y + 2.18, s.z] });
        for (const q of [-1, 1]) b.add(ball(0.06, 6, 5), '#262b45', { p: [s.x + f * 0.38, y + 2.7, s.z + q * 0.16] }).add(tube(0.04, 0.03, 1, 5), '#7b4a30', { p: [s.x, y + 2, s.z + q * 1], r: [q * 1.1, 0, 0] });
      }
    }
    for (let i = 0; i < 14; i++) { const a = rnd() * 6.28, e = 1.08 + rnd() * 0.12, x = Math.cos(a) * RX * e, z = Math.sin(a) * RZ * e; b.add(rock(0.35 + rnd() * 0.4, rnd()), '#b9c7d8', { p: [x, map.height(x, z) + 0.05, z], s: [1, 0.6, 1] }); }
    g.add(solid(b));
    const n = 700, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = (rnd() - 0.5) * 80; p[i * 3 + 1] = rnd() * 26; p[i * 3 + 2] = (rnd() - 0.5) * 70; }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(p, 3));
    const flakes = new T.Points(fg, new T.PointsMaterial({ color: '#ffffff', size: 0.16, transparent: true, opacity: 0.9 })); flakes.frustumCulled = false; g.add(flakes);
    return { sky: ['#6fa9df', '#e3f1fb', '#cfe2f2'], fog: ['#dcecf8', 45, 130], sun: ['#fff0dc', 1.95, [-18, 26, 14]], amb: ['#dfeaff', '#a9bfe0', 1.5], dust: '#ffffff', cam: { dist: 30, pitch: 0.58 },
      tick: (t, dt) => { for (let i = 0; i < n; i++) { p[i * 3 + 1] -= dt * 1.6; p[i * 3] += Math.sin(t + i) * dt * 0.5; if (p[i * 3 + 1] < 0) p[i * 3 + 1] = 26; } fg.attributes.position.needsUpdate = true; } };
  },
};

function rulerTexture(units) {
  return canvas(2048, 256, (g, w, h) => {
    g.fillStyle = '#ffc93d'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd96b'; g.fillRect(0, h * 0.4, w, h * 0.25);
    g.fillStyle = '#3a2c18'; const n = Math.round(units) * 4;
    for (let i = 1; i < n; i++) { const L = i % 4 === 0 ? 0.36 : i % 2 === 0 ? 0.24 : 0.14; g.fillRect((i / n) * w - 2, 0, 4, h * L); }
    g.font = '700 54px Arial, sans-serif'; g.textAlign = 'center'; for (let i = 1; i < n / 4; i++) g.fillText(String(i), ((i * 4) / n) * w, h * 0.62);
  });
}

export function buildScenery(map) {
  const group = new T.Group(), look = builders[map.id](map, group);
  look.dome = sky(...look.sky); group.add(look.dome);
  look.group = group;
  look.zones = zones(map); group.add(look.zones);
  return look;
}

// Pale red and blue washes showing where each side may deploy.
function zones(map) {
  const g = new T.Group(), { inner, outer, depth } = map.zone;
  for (const side of [0, 1]) {
    const nx = 40, nz = 30, pos = [], idx = [], al = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const a = inner + ((outer - inner) * i) / nx, x = side ? a : -a, z = (j / nz - 0.5) * 2 * depth;
      pos.push(x, map.height(x, z) + 0.06, z);
      al.push(i === 0 ? 1 : 0.3 * (1 - i / nx) + 0.12);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; side ? idx.push(a, b, a + 1, b, b + 1, a + 1) : idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); q.setAttribute('al', new T.Float32BufferAttribute(al, 1)); q.setIndex(idx);
    const m = new T.Mesh(q, new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { c: { value: new T.Color(side ? '#1f63ea' : '#e8332a') }, k: { value: map.id === 'meadow' ? 1.5 : 1 } },
      vertexShader: 'attribute float al; varying float v; varying vec3 p; void main(){ v = al; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying float v; varying vec3 p; uniform vec3 c; uniform float k; void main(){ float s = step(.5, fract((p.x + p.z) * .6)); gl_FragColor = vec4(c, (v * (.55 + .3 * s)) * .55 * k);\n#include <colorspace_fragment>\n}',
    }));
    m.renderOrder = 1; g.add(m);
  }
  return g;
}
