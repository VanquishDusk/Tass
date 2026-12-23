// Every weapon, hat and prop is built from simple shapes at load time.
// Weapons run up the Y axis from the hand; hats sit around the head's centre
// with Z facing forward. Sizes are for a normal-sized stickman.
import * as T from '../../vendor/three.module.js';

const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3(), P = new T.Vector3(), C = new T.Color();

export class Build {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.tint = []; }
  // o: { p: position, r: rotation, s: scale, tint: 0..1 share of team colour }
  add(geo, color, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const s = o.s === undefined ? [1, 1, 1] : Array.isArray(o.s) ? o.s : [o.s, o.s, o.s];
    M.compose(P.set(...(o.p || [0, 0, 0])), Q.setFromEuler(E.set(...(o.r || [0, 0, 0]))), S.set(...s));
    const m = g.clone().applyMatrix4(M), a = m.attributes;
    C.set(color);
    for (let i = 0; i < a.position.count; i++) {
      this.pos.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
      this.nor.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
      this.col.push(C.r, C.g, C.b); this.tint.push(o.tint || 0);
    }
    return this;
  }
  done() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aTint', new T.Float32BufferAttribute(this.tint, 1));
    return soften(g);
  }
}

// Averaged normals, so ink outlines don't split open at hard edges.
export function soften(g) {
  const p = g.attributes.position, n = g.attributes.normal, sum = new Map(), out = new Float32Array(p.count * 3);
  const key = (i) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i), v = sum.get(k) || [0, 0, 0];
    v[0] += n.getX(i); v[1] += n.getY(i); v[2] += n.getZ(i); sum.set(k, v);
  }
  for (let i = 0; i < p.count; i++) {
    const v = sum.get(key(i)), l = Math.hypot(...v) || 1;
    out[i * 3] = v[0] / l; out[i * 3 + 1] = v[1] / l; out[i * 3 + 2] = v[2] / l;
  }
  g.setAttribute('aSoft', new T.BufferAttribute(out, 3));
  return g;
}

const box = (x, y, z) => new T.BoxGeometry(x, y, z);
const tube = (a, b, h, n = 8) => new T.CylinderGeometry(a, b, h, n);
const cone = (r, h, n = 8) => new T.ConeGeometry(r, h, n);
const ball = (r, w = 10, h = 7) => new T.SphereGeometry(r, w, h);
const ring = (r, t, arc = Math.PI * 2, n = 14) => new T.TorusGeometry(r, t, 5, n, arc);
const dome = (r, cut = Math.PI / 2, n = 12) => new T.SphereGeometry(r, n, 6, 0, Math.PI * 2, 0, cut);
const lathe = (pts, n = 12) => new T.LatheGeometry(pts.map((p) => new T.Vector2(...p)), n);
const flat = (pts, d) => new T.ExtrudeGeometry(new T.Shape(pts.map((p) => new T.Vector2(...p))), { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);

const WOOD = '#b9783f', DARK = '#7b4a26', STEEL = '#d5dde8', IRON = '#66708a', GOLD = '#f5b81f', INK = '#232949', WHITE = '#ffffff', STRAW = '#ecc667', LEATHER = '#8a5730';

const blade = (b, len, w, at, t = 0.03) => b
  .add(flat([[-w, at], [w, at], [w * 0.92, len * 0.86], [0, len], [-w * 0.92, len * 0.86]], t), STEEL, { r: [0, Math.PI / 2, 0] })
  .add(flat([[-w * 0.25, at], [w * 0.25, at], [w * 0.2, len * 0.8], [-w * 0.2, len * 0.8]], t * 1.5), '#aeb9cb', { r: [0, Math.PI / 2, 0] });

const makers = {
  club: (b) => b.add(tube(0.045, 0.035, 0.36), DARK, { p: [0, 0.1, 0] }).add(lathe([[0, 0.74], [0.09, 0.72], [0.12, 0.6], [0.1, 0.4], [0.045, 0.2], [0, 0.2]], 8), WOOD)
    .add(cone(0.03, 0.09, 5), STEEL, { p: [0.12, 0.6, 0], r: [0, 0, -Math.PI / 2] }).add(cone(0.03, 0.09, 5), STEEL, { p: [-0.12, 0.56, 0], r: [0, 0, Math.PI / 2] })
    .add(cone(0.03, 0.09, 5), STEEL, { p: [0, 0.5, 0.12], r: [Math.PI / 2, 0, 0] }).add(cone(0.03, 0.09, 5), STEEL, { p: [0, 0.62, -0.12], r: [-Math.PI / 2, 0, 0] }),
  spear: (b) => b.add(tube(0.025, 0.025, 1.85, 6), WOOD, { p: [0, 0.3, 0] }).add(cone(0.075, 0.28, 4), STEEL, { p: [0, 1.32, 0], s: [1, 1, 0.45] })
    .add(tube(0.045, 0.045, 0.1, 6), WHITE, { p: [0, 1.15, 0], tint: 1 }),
  sword: (b) => blade(b, 0.86, 0.055, 0.1).add(box(0.05, 0.045, 0.3), GOLD, { p: [0, 0.1, 0] }).add(tube(0.03, 0.03, 0.18, 6), LEATHER, { p: [0, 0, 0] }).add(ball(0.042, 6, 5), GOLD, { p: [0, -0.1, 0] }),
  shortsword: (b) => blade(b, 0.56, 0.06, 0.08).add(box(0.05, 0.045, 0.22), IRON, { p: [0, 0.08, 0] }).add(tube(0.03, 0.03, 0.16, 6), LEATHER),
  greatsword: (b) => blade(b, 1.28, 0.085, 0.24, 0.04).add(box(0.07, 0.06, 0.48), IRON, { p: [0, 0.23, 0] }).add(tube(0.032, 0.032, 0.46, 6), LEATHER, { p: [0, 0.02, 0] }).add(ball(0.055, 6, 5), WHITE, { p: [0, -0.23, 0], tint: 1 }),
  kingsword: (b) => blade(b, 1.36, 0.1, 0.24, 0.05).add(box(0.08, 0.08, 0.5), GOLD, { p: [0, 0.23, 0] }).add(ball(0.07, 6, 5), WHITE, { p: [0, 0.23, 0], tint: 1 }).add(tube(0.034, 0.034, 0.44, 6), LEATHER, { p: [0, 0.02, 0] }).add(ball(0.065, 6, 5), GOLD, { p: [0, -0.24, 0] }),
  axe: (b) => b.add(tube(0.025, 0.028, 0.78, 6), WOOD, { p: [0, 0.25, 0] }).add(flat([[0.02, 0.42], [0.2, 0.34], [0.25, 0.5], [0.2, 0.68], [0.02, 0.58]], 0.045), STEEL, { r: [0, -Math.PI / 2, 0] }).add(box(0.06, 0.16, 0.07), IRON, { p: [0, 0.5, -0.02] }),
  trunk: (b) => b.add(tube(0.1, 0.045, 0.95, 7), DARK, { p: [0, 0.42, 0] }).add(tube(0.13, 0.1, 0.3, 7), DARK, { p: [0, 0.95, 0] }).add(tube(0.115, 0.115, 0.02, 7), STRAW, { p: [0, 1.105, 0] })
    .add(tube(0.02, 0.035, 0.22, 5), DARK, { p: [0.12, 0.72, 0], r: [0, 0, -0.9] }).add(ball(0.09, 6, 5), '#4f9d45', { p: [0.22, 0.8, 0] }).add(tube(0.015, 0.03, 0.18, 5), DARK, { p: [-0.09, 0.5, 0.04], r: [0.3, 0, 0.9] }),
  musket: (b) => b.add(box(0.05, 0.3, 0.1), DARK, { p: [0, -0.18, -0.05], r: [-0.22, 0, 0] }).add(box(0.05, 0.62, 0.06), WOOD, { p: [0, 0.24, 0] }).add(tube(0.026, 0.026, 0.95, 7), IRON, { p: [0, 0.55, 0.035] }).add(box(0.03, 0.08, 0.05), GOLD, { p: [0, 0.03, 0.06] }),
  cannon: (b) => b.add(lathe([[0, -0.38], [0.1, -0.36], [0.17, -0.25], [0.17, 0], [0.135, 0.5], [0.13, 0.74], [0.17, 0.78], [0.17, 0.88], [0.1, 0.88], [0.1, 0.6], [0, 0.6]], 12), IRON)
    .add(ring(0.17, 0.022), GOLD, { p: [0, 0, 0], r: [Math.PI / 2, 0, 0] }).add(ring(0.145, 0.02), GOLD, { p: [0, 0.4, 0], r: [Math.PI / 2, 0, 0] }).add(ball(0.05, 6, 5), GOLD, { p: [0, -0.42, 0] }),
  healstaff: (b) => b.add(tube(0.025, 0.028, 1.15, 6), WHITE, { p: [0, 0.05, 0] }).add(box(0.09, 0.28, 0.08), '#39c26d', { p: [0, 0.74, 0] }).add(box(0.28, 0.09, 0.08), '#39c26d', { p: [0, 0.74, 0] }),
  windstaff: (b) => b.add(tube(0.022, 0.032, 1.2, 6), DARK, { p: [0, 0.02, 0] }).add(ring(0.12, 0.024, 5, 12), DARK, { p: [0, 0.74, 0], r: [0, Math.PI / 2, 0.4] }).add(ball(0.08, 9, 7), '#7fe8f2', { p: [0, 0.74, 0] }),
  lance: (b) => b.add(lathe([[0, 1.78], [0.02, 1.7], [0.055, 0.3], [0.05, 0.16], [0, 0.16]], 8), WHITE, { tint: 0 }).add(cone(0.12, 0.16, 10), WHITE, { p: [0, 0.17, 0], tint: 1 }).add(tube(0.035, 0.035, 0.5, 6), WOOD, { p: [0, -0.06, 0] })
    .add(tube(0.045, 0.049, 0.18, 8), WHITE, { p: [0, 0.75, 0], tint: 1 }).add(tube(0.035, 0.039, 0.18, 8), WHITE, { p: [0, 1.2, 0], tint: 1 }),
  pan: (b) => b.add(tube(0.028, 0.022, 0.42, 6), DARK, { p: [0, 0.12, 0] }).add(tube(0.2, 0.16, 0.07, 14), '#4a5068', { p: [0, 0.5, 0], r: [Math.PI / 2, 0, 0] }).add(tube(0.165, 0.165, 0.015, 14), '#2f3448', { p: [0, 0.5, 0.036], r: [Math.PI / 2, 0, 0] }),
  drumstick: (b) => b.add(tube(0.016, 0.02, 0.44, 6), STRAW, { p: [0, 0.14, 0] }).add(ball(0.04, 7, 6), WHITE, { p: [0, 0.36, 0] }),
  katana: (b) => b.add(flat([[-0.035, 0.1], [0.035, 0.1], [0.05, 0.6], [0.09, 1.0], [0.01, 0.9], [-0.025, 0.55]], 0.026), STEEL, { r: [0, -Math.PI / 2, 0] }).add(tube(0.08, 0.08, 0.025, 10), GOLD, { p: [0, 0.1, 0] }).add(tube(0.028, 0.028, 0.34, 6), WHITE, { p: [0, -0.07, 0], tint: 1 }),
  hammer: (b) => b.add(tube(0.03, 0.034, 1.35, 6), WOOD, { p: [0, 0.38, 0] }).add(box(0.24, 0.24, 0.46), IRON, { p: [0, 1.04, 0] }).add(box(0.27, 0.27, 0.08), STEEL, { p: [0, 1.04, 0.22] }).add(box(0.27, 0.27, 0.08), STEEL, { p: [0, 1.04, -0.22] }).add(tube(0.045, 0.045, 0.08, 6), WHITE, { p: [0, 0.82, 0], tint: 1 }),
  peagun: (b) => b.add(tube(0.045, 0.045, 0.62, 8), '#3f9a55', { p: [0, 0.5, 0] }).add(tube(0.07, 0.06, 0.09, 8), '#2c7540', { p: [0, 0.82, 0] }).add(box(0.1, 0.36, 0.13), '#2c7540', { p: [0, 0.1, 0] }).add(box(0.05, 0.12, 0.16), DARK, { p: [0, -0.02, -0.12] })
    .add(ball(0.13, 9, 7), '#8fdc5b', { p: [0, 0.18, 0.16] }).add(tube(0.05, 0.09, 0.06, 8), WHITE, { p: [0, 0.18, 0.29], r: [Math.PI / 2, 0, 0], tint: 1 }),
  launcher: (b) => b.add(tube(0.115, 0.115, 1.0, 10), WHITE, { p: [0, 0.2, 0], tint: 1 }).add(tube(0.16, 0.115, 0.14, 10), GOLD, { p: [0, 0.75, 0] }).add(tube(0.115, 0.15, 0.12, 10), GOLD, { p: [0, -0.34, 0] }).add(tube(0.12, 0.12, 0.07, 10), GOLD, { p: [0, 0.2, 0] }).add(cone(0.09, 0.16, 8), '#ff8a1f', { p: [0, 0.87, 0] }),
  pencil: (b) => b.add(tube(0.055, 0.055, 1.35, 6), '#ffc531', { p: [0, 0.2, 0] }).add(cone(0.056, 0.2, 6), '#f4d7a6', { p: [0, 0.97, 0] }).add(cone(0.022, 0.08, 6), INK, { p: [0, 1.04, 0] }).add(tube(0.06, 0.06, 0.09, 8), STEEL, { p: [0, -0.5, 0] }).add(tube(0.056, 0.056, 0.1, 8), '#f48fa6', { p: [0, -0.59, 0] }),
  // Worn on the body: Y runs from hips to neck, Z faces forward.
  drum: (b) => b.add(tube(0.21, 0.21, 0.26, 14), WHITE, { p: [0, 0.06, 0.33], tint: 1 }).add(tube(0.2, 0.2, 0.28, 14), '#fff5dd', { p: [0, 0.06, 0.33] }).add(ring(0.212, 0.022), GOLD, { p: [0, 0.19, 0.33], r: [Math.PI / 2, 0, 0] }).add(ring(0.212, 0.022), GOLD, { p: [0, -0.07, 0.33], r: [Math.PI / 2, 0, 0] })
    .add(box(0.05, 0.58, 0.03), WHITE, { p: [0.05, 0.3, 0.1], r: [-0.3, 0, 0.3] }),
  cape: (b) => b.add(flat([[-0.1, 0.52], [0.1, 0.52], [0.24, 0.3], [0.33, -0.42], [0.17, -0.34], [0, -0.44], [-0.17, -0.34], [-0.33, -0.42], [-0.24, 0.3]], 0.03), '#2a2342', { p: [0, 0, -0.17], r: [0.12, 0, 0] }).add(flat([[-0.08, 0.46], [0.08, 0.46], [0.2, 0.28], [0.27, -0.32], [-0.27, -0.32], [-0.2, 0.28]], 0.02), WHITE, { p: [0, 0, -0.145], r: [0.12, 0, 0], tint: 1 })
    .add(cone(0.1, 0.24, 4), '#2a2342', { p: [0.14, 0.58, -0.08], r: [0, 0, -0.35] }).add(cone(0.1, 0.24, 4), '#2a2342', { p: [-0.14, 0.58, -0.08], r: [0, 0, 0.35] }),
  belly: (b) => b.add(ball(0.27, 14, 10), WHITE, { p: [0, 0.16, 0.05], s: [1.05, 1, 1.05], tint: 1 }).add(ring(0.235, 0.05, Math.PI * 2, 16), WHITE, { p: [0, -0.02, 0.03], r: [Math.PI / 2, 0, 0] }).add(box(0.16, 0.2, 0.05), WHITE, { p: [0, -0.12, 0.25] }),
  // Shots fly along +Y.
  plane: (b) => b.add(flat([[0, 0.26], [0.17, -0.2], [0, -0.13], [-0.17, -0.2]], 0.014), WHITE).add(flat([[0, 0.26], [0.1, -0.16], [0, -0.13]], 0.014), '#cfdcf0', { r: [0, Math.PI / 2, 0] }).add(flat([[0.02, 0.2], [0.15, -0.17], [0.09, -0.16]], 0.02), WHITE, { tint: 1 }).add(flat([[-0.02, 0.2], [-0.15, -0.17], [-0.09, -0.16]], 0.02), WHITE, { tint: 1 }),
  pea: (b) => b.add(ball(0.07, 8, 6), '#7fd23f'),
  rocket: (b) => b.add(tube(0.075, 0.075, 0.34, 9), WHITE, { tint: 1 }).add(cone(0.1, 0.17, 9), GOLD, { p: [0, 0.25, 0] }).add(tube(0.078, 0.078, 0.05, 9), WHITE, { p: [0, 0.02, 0] }).add(tube(0.014, 0.014, 0.55, 5), WOOD, { p: [0.08, -0.28, 0] }),
  // Shields face +Z, held at their centre.
  round: (b) => b.add(lathe([[0, 0.1], [0.12, 0.085], [0.3, 0.03], [0.34, 0], [0.3, -0.02], [0, 0.03]], 16), WHITE, { r: [Math.PI / 2, 0, 0], tint: 1 }).add(ring(0.33, 0.028, Math.PI * 2, 18), STEEL).add(ball(0.09, 8, 6), STEEL, { p: [0, 0, 0.08] }),
  tower: (b) => b.add(box(0.62, 1.05, 0.06), WHITE, { p: [0, -0.12, 0], tint: 1 }).add(box(0.68, 0.07, 0.1), STEEL, { p: [0, 0.4, 0] }).add(box(0.68, 0.07, 0.1), STEEL, { p: [0, -0.64, 0] }).add(box(0.07, 1.05, 0.09), STEEL, { p: [0, -0.12, 0] }).add(ball(0.09, 8, 6), GOLD, { p: [0, -0.12, 0.04] }),
  bow: (b) => { // string side faces -Z
    for (const s of [1, -1]) b.add(tube(0.018, 0.026, 0.34, 6), WOOD, { p: [0, 0.16 * s, -0.02], r: [-0.28 * s, 0, 0] }).add(tube(0.012, 0.018, 0.3, 6), WOOD, { p: [0, 0.44 * s, -0.13], r: [-0.62 * s, 0, 0] });
    return b.add(tube(0.034, 0.034, 0.16, 6), WHITE, { tint: 1 });
  },
  arrow: (b) => b.add(tube(0.014, 0.014, 0.72, 5), WOOD, { p: [0, -0.3, 0] }).add(cone(0.035, 0.1, 4), IRON, { p: [0, 0.08, 0] }).add(box(0.1, 0.15, 0.008), WHITE, { p: [0, -0.6, 0], tint: 1 }).add(box(0.008, 0.15, 0.1), WHITE, { p: [0, -0.6, 0], tint: 1 }),
  star: (b) => b.add(box(0.26, 0.055, 0.03), IRON).add(box(0.055, 0.26, 0.03), IRON).add(box(0.15, 0.15, 0.035), STEEL, { r: [0, 0, Math.PI / 4] }),
  ball: (b) => b.add(ball(0.075, 8, 6), INK),
  cannonball: (b) => b.add(ball(0.23, 12, 9), INK),
  bomb: (b) => b.add(ball(0.17, 12, 9), INK).add(tube(0.055, 0.055, 0.07, 8), IRON, { p: [0, 0.18, 0] }).add(tube(0.014, 0.014, 0.12, 5), STRAW, { p: [0.02, 0.26, 0], r: [0, 0, -0.4] }).add(ball(0.035, 6, 5), '#ff8a1f', { p: [0.045, 0.33, 0] }),
  // Hobby horse: runs along +Z from the rider, head at the front.
  horse: (b) => b.add(tube(0.035, 0.035, 1.7, 7), WOOD, { p: [0, -0.02, -0.05], r: [Math.PI / 2, 0, 0] })
    .add(tube(0.1, 0.15, 0.5, 9), WHITE, { p: [0, 0.2, 0.78], r: [0.35, 0, 0] }).add(ball(0.145, 10, 8), WHITE, { p: [0, 0.44, 0.9] }).add(tube(0.085, 0.125, 0.3, 9), WHITE, { p: [0, 0.36, 1.06], r: [1.95, 0, 0] })
    .add(cone(0.045, 0.15, 5), WHITE, { p: [0.07, 0.62, 0.84] }).add(cone(0.045, 0.15, 5), WHITE, { p: [-0.07, 0.62, 0.84] })
    .add(box(0.05, 0.62, 0.14), LEATHER, { p: [0, 0.36, 0.7], r: [0.35, 0, 0] }).add(ring(0.12, 0.022), WHITE, { p: [0, 0.38, 1.03], r: [0.35, 0, 0], tint: 1 })
    .add(ball(0.028, 6, 5), INK, { p: [0.125, 0.48, 0.96] }).add(ball(0.028, 6, 5), INK, { p: [-0.125, 0.48, 0.96] })
    .add(ring(0.09, 0.03, Math.PI * 2, 10), LEATHER, { p: [0.06, -0.02, -0.88], r: [0, Math.PI / 2, 0] }).add(ring(0.09, 0.03, Math.PI * 2, 10), LEATHER, { p: [-0.06, -0.02, -0.88], r: [0, Math.PI / 2, 0] }),
  glove: (b) => b.add(ball(0.125, 10, 8), WHITE, { p: [0, 0.04, 0], s: [1, 1.15, 1], tint: 1 }).add(tube(0.075, 0.085, 0.08, 9), WHITE, { p: [0, -0.1, 0] }),
  plate: (b) => b.add(lathe([[0.1, -0.02], [0.17, 0.08], [0.2, 0.3], [0.17, 0.46], [0.09, 0.52], [0, 0.52]], 10), STEEL).add(tube(0.182, 0.17, 0.06, 10), WHITE, { p: [0, 0.1, 0], tint: 1 }),

  'hat:propeller': (b) => b.add(dome(0.245), WHITE, { p: [0, 0.03, 0], tint: 1 }).add(tube(0.012, 0.012, 0.12, 5), INK, { p: [0, 0.32, 0] }).add(box(0.36, 0.015, 0.06), GOLD, { p: [0, 0.38, 0] }).add(box(0.2, 0.025, 0.14), GOLD, { p: [0, 0.05, 0.27], r: [0.2, 0, 0] }),
  'hat:headband': (b) => b.add(tube(0.232, 0.232, 0.075, 14), WHITE, { p: [0, 0.1, 0] }).add(box(0.05, 0.22, 0.02), WHITE, { p: [0.05, 0, -0.26], r: [-0.4, 0, 0.25] }).add(box(0.05, 0.18, 0.02), WHITE, { p: [-0.04, 0.02, -0.26], r: [-0.5, 0, -0.3] }),
  'hat:bone': (b) => b.add(tube(0.035, 0.035, 0.5, 6), '#fff5dd', { p: [0, 0.23, 0], r: [0, 0, Math.PI / 2] }).add(ball(0.055, 6, 5), '#fff5dd', { p: [0.26, 0.26, 0] }).add(ball(0.055, 6, 5), '#fff5dd', { p: [0.26, 0.19, 0] }).add(ball(0.055, 6, 5), '#fff5dd', { p: [-0.26, 0.26, 0] }).add(ball(0.055, 6, 5), '#fff5dd', { p: [-0.26, 0.19, 0] }).add(ball(0.17, 8, 6), DARK, { p: [0, 0.17, -0.04], s: [1.1, 0.7, 1.1] }),
  'hat:straw': (b) => b.add(cone(0.44, 0.24, 14), STRAW, { p: [0, 0.22, 0] }).add(tube(0.2, 0.235, 0.03, 12), WHITE, { p: [0, 0.2, 0], tint: 1 }),
  'hat:nasal': (b) => b.add(dome(0.255), STEEL, { p: [0, 0.02, 0], s: [1, 1.2, 1] }).add(box(0.045, 0.2, 0.03), STEEL, { p: [0, -0.02, 0.25] }).add(tube(0.262, 0.262, 0.045, 14), IRON, { p: [0, 0.04, 0] }),
  'hat:bucket': (b) => b.add(tube(0.25, 0.28, 0.4, 12), STEEL, { p: [0, 0.06, -0.01] }).add(box(0.36, 0.055, 0.06), INK, { p: [0, 0.03, 0.255] }).add(box(0.05, 0.3, 0.05), GOLD, { p: [0, 0, 0.27] }),
  'hat:horns': (b) => b.add(dome(0.255), IRON, { p: [0, 0.02, 0] }).add(tube(0.262, 0.262, 0.05, 14), LEATHER, { p: [0, 0.04, 0] })
    .add(tube(0.035, 0.06, 0.18, 7), '#fff5dd', { p: [0.29, 0.14, 0], r: [0, 0, -1.15] }).add(cone(0.036, 0.2, 7), '#fff5dd', { p: [0.39, 0.27, 0], r: [0, 0, -0.15] })
    .add(tube(0.035, 0.06, 0.18, 7), '#fff5dd', { p: [-0.29, 0.14, 0], r: [0, 0, 1.15] }).add(cone(0.036, 0.2, 7), '#fff5dd', { p: [-0.39, 0.27, 0], r: [0, 0, 0.15] }),
  'hat:helm': (b) => b.add(dome(0.27, 2, 12), STEEL, { p: [0, 0.01, 0] }).add(box(0.3, 0.05, 0.05), INK, { p: [0, 0.02, 0.25] }).add(flat([[-0.22, 0], [0.2, 0.02], [0.12, 0.26], [-0.12, 0.3], [-0.3, 0.16]], 0.06), WHITE, { p: [0, 0.2, 0], r: [0, -Math.PI / 2, 0], tint: 1 }),
  'hat:feather': (b) => b.add(cone(0.31, 0.36, 12), '#3f9a55', { p: [0, 0.25, -0.03], r: [-0.18, 0, 0] }).add(cone(0.33, 0.14, 12), '#35864a', { p: [0, 0.13, 0.05], s: [1, 1, 1.3] }).add(box(0.02, 0.32, 0.07), WHITE, { p: [0.17, 0.3, -0.1], r: [-0.7, 0, -0.2], tint: 1 }),
  'hat:ninja': (b) => b.add(tube(0.234, 0.234, 0.09, 14), INK, { p: [0, 0.12, 0] }).add(new T.SphereGeometry(0.236, 14, 6, 0, Math.PI * 2, 1.75, 1), INK).add(box(0.05, 0.26, 0.02), INK, { p: [0.06, 0.04, -0.27], r: [-0.5, 0, 0.3] }).add(box(0.05, 0.22, 0.02), INK, { p: [-0.04, 0.04, -0.27], r: [-0.6, 0, -0.35] }),
  'hat:goggles': (b) => b.add(dome(0.25), LEATHER, { p: [0, 0.03, 0] }).add(tube(0.258, 0.258, 0.05, 14), INK, { p: [0, 0.1, 0] }).add(tube(0.075, 0.075, 0.07, 10), GOLD, { p: [0.09, 0.15, 0.2], r: [1.35, 0, 0] }).add(tube(0.075, 0.075, 0.07, 10), GOLD, { p: [-0.09, 0.15, 0.2], r: [1.35, 0, 0] }).add(tube(0.055, 0.055, 0.075, 10), '#8fe3ef', { p: [0.09, 0.152, 0.205], r: [1.35, 0, 0] }).add(tube(0.055, 0.055, 0.075, 10), '#8fe3ef', { p: [-0.09, 0.152, 0.205], r: [1.35, 0, 0] }),
  'hat:tricorne': (b) => b.add(tube(0.36, 0.2, 0.13, 3), INK, { p: [0, 0.2, 0] }).add(dome(0.21), INK, { p: [0, 0.18, 0] }).add(tube(0.375, 0.36, 0.025, 3), GOLD, { p: [0, 0.27, 0] }).add(ball(0.05, 6, 5), WHITE, { p: [-0.14, 0.24, 0.16], tint: 1 }),
  'hat:bicorne': (b) => b.add(flat([[-0.42, 0.02], [0.42, 0.02], [0.3, 0.2], [0, 0.34], [-0.3, 0.2]], 0.17), INK, { p: [0, 0.12, 0] }).add(box(0.09, 0.14, 0.03), WHITE, { p: [0, 0.3, 0.09], tint: 1 }).add(ball(0.035, 6, 5), GOLD, { p: [0, 0.24, 0.1] }),
  'hat:nurse': (b) => b.add(tube(0.25, 0.225, 0.16, 12), WHITE, { p: [0, 0.2, -0.02] }).add(box(0.13, 0.045, 0.03), '#39c26d', { p: [0, 0.21, 0.225] }).add(box(0.045, 0.13, 0.03), '#39c26d', { p: [0, 0.21, 0.225] }),
  'hat:plume': (b) => b.add(dome(0.265, 1.9, 12), STEEL, { p: [0, 0.01, 0] }).add(box(0.32, 0.05, 0.05), INK, { p: [0, 0.03, 0.245] }).add(ball(0.09, 7, 5), WHITE, { p: [0, 0.34, -0.06], s: [0.7, 1.3, 1], tint: 1 }).add(ball(0.09, 7, 5), WHITE, { p: [0, 0.36, -0.2], s: [0.7, 1, 1.5], tint: 1 }).add(ball(0.07, 7, 5), WHITE, { p: [0, 0.27, -0.33], s: [0.7, 1.4, 1], tint: 1 }),
  'hat:wizard': (b) => b.add(tube(0.42, 0.42, 0.03, 16), '#5a3fb0', { p: [0, 0.12, 0] }).add(cone(0.24, 0.42, 12), '#5a3fb0', { p: [0, 0.33, 0] }).add(cone(0.11, 0.26, 9), '#5a3fb0', { p: [0, 0.58, -0.07], r: [-0.55, 0, 0] }).add(tube(0.215, 0.24, 0.06, 12), WHITE, { p: [0, 0.17, 0], tint: 1 }).add(cone(0.15, 0.3, 8), '#f4f4fb', { p: [0, -0.24, 0.16], r: [Math.PI - 0.25, 0, 0] }),
  'hat:tuft': (b) => b.add(cone(0.07, 0.26, 5), DARK, { p: [0, 0.28, 0] }).add(cone(0.06, 0.22, 5), DARK, { p: [0.08, 0.25, 0], r: [0, 0, -0.5] }).add(cone(0.06, 0.22, 5), DARK, { p: [-0.08, 0.25, 0], r: [0, 0, 0.5] }).add(cone(0.13, 0.26, 7), DARK, { p: [0, -0.24, 0.12], r: [Math.PI - 0.2, 0, 0] }),
  'hat:toque': (b) => b.add(tube(0.235, 0.235, 0.15, 14), WHITE, { p: [0, 0.17, 0] }).add(ball(0.17, 9, 7), WHITE, { p: [0.1, 0.33, 0] }).add(ball(0.17, 9, 7), WHITE, { p: [-0.1, 0.33, 0.03] }).add(ball(0.17, 9, 7), WHITE, { p: [0, 0.36, -0.08] }).add(tube(0.24, 0.24, 0.045, 14), WHITE, { p: [0, 0.12, 0], tint: 1 }),
  'hat:shako': (b) => b.add(tube(0.21, 0.24, 0.34, 14), WHITE, { p: [0, 0.27, 0], tint: 1 }).add(tube(0.245, 0.245, 0.05, 14), GOLD, { p: [0, 0.13, 0] }).add(tube(0.225, 0.225, 0.04, 14), GOLD, { p: [0, 0.44, 0] }).add(box(0.26, 0.025, 0.14), INK, { p: [0, 0.1, 0.26], r: [0.25, 0, 0] }).add(ball(0.075, 7, 6), WHITE, { p: [0, 0.56, 0.12], s: [0.8, 1.5, 0.8] }).add(ball(0.05, 6, 5), GOLD, { p: [0, 0.3, 0.22] }),
  'hat:kabuto': (b) => b.add(dome(0.262), WHITE, { p: [0, 0.04, 0], tint: 1 }).add(lathe([[0.25, 0.08], [0.36, -0.06], [0.34, -0.08], [0.24, 0.05]], 14), INK, { p: [0, 0, -0.03] }).add(cone(0.035, 0.34, 5), GOLD, { p: [0.13, 0.34, 0.2], r: [0.15, 0, -0.5] }).add(cone(0.035, 0.34, 5), GOLD, { p: [-0.13, 0.34, 0.2], r: [0.15, 0, 0.5] }).add(ball(0.06, 7, 5), GOLD, { p: [0, 0.2, 0.23] }),
  'hat:hardhat': (b) => b.add(dome(0.262), '#ffc531', { p: [0, 0.07, 0] }).add(tube(0.3, 0.31, 0.03, 16), '#ffc531', { p: [0, 0.08, 0.03] }).add(box(0.06, 0.05, 0.44), '#f0a900', { p: [0, 0.32, 0] }).add(tube(0.066, 0.066, 0.02, 9), WHITE, { p: [0, 0.2, 0.245], r: [1.2, 0, 0], tint: 1 }),
  'hat:paper': (b) => b.add(flat([[-0.36, 0.06], [0.36, 0.06], [0.28, 0.17], [0, 0.48], [-0.28, 0.17]], 0.15), WHITE, { p: [0, 0.06, 0] }).add(flat([[-0.36, 0.06], [0.36, 0.06], [0.28, 0.17], [-0.28, 0.17]], 0.19), '#dfe8f5', { p: [0, 0.06, 0] }).add(flat([[-0.07, 0.24], [0.07, 0.24], [0, 0.34]], 0.17), WHITE, { p: [0, 0.06, 0], tint: 1 }),
  'hat:tin': (b) => b.add(dome(0.26), '#4f8a4f', { p: [0, 0.06, 0] }).add(tube(0.33, 0.35, 0.03, 16), '#4f8a4f', { p: [0, 0.08, 0] }).add(tube(0.264, 0.264, 0.04, 14), WHITE, { p: [0, 0.12, 0], tint: 1 }).add(ball(0.045, 6, 5), '#8fdc5b', { p: [0.05, 0.16, 0.24] }).add(ball(0.045, 6, 5), '#8fdc5b', { p: [-0.03, 0.17, 0.245] }),
  'hat:party': (b) => b.add(cone(0.19, 0.46, 12), WHITE, { p: [0, 0.38, 0], tint: 1 }).add(tube(0.115, 0.135, 0.05, 12), GOLD, { p: [0, 0.33, 0] }).add(tube(0.17, 0.19, 0.05, 12), GOLD, { p: [0, 0.19, 0] }).add(ball(0.07, 8, 6), GOLD, { p: [0, 0.62, 0] }),
  'hat:fangs': (b) => b.add(dome(0.25, 1.25), INK, { p: [0, 0.02, -0.03], r: [-0.3, 0, 0] }).add(cone(0.06, 0.13, 4), INK, { p: [0, 0.14, 0.215], r: [Math.PI - 0.2, 0, 0] }).add(cone(0.065, 0.2, 5), WHITE, { p: [0.24, 0.12, 0], r: [0, 0, -0.5], tint: 1 }).add(cone(0.065, 0.2, 5), WHITE, { p: [-0.24, 0.12, 0], r: [0, 0, 0.5], tint: 1 }).add(cone(0.022, 0.08, 4), WHITE, { p: [0.05, -0.11, 0.21], r: [Math.PI, 0, 0] }).add(cone(0.022, 0.08, 4), WHITE, { p: [-0.05, -0.11, 0.21], r: [Math.PI, 0, 0] }),
  'hat:topknot': (b) => b.add(dome(0.247, 1.2), INK, { p: [0, 0.01, -0.02], r: [-0.2, 0, 0] }).add(ball(0.085, 8, 6), INK, { p: [0, 0.29, -0.06], s: [1, 0.8, 1.4] }).add(tube(0.05, 0.05, 0.05, 8), WHITE, { p: [0, 0.25, -0.05], tint: 1 }),
  'hat:beret': (b) => b.add(ball(0.27, 12, 8), WHITE, { p: [0.06, 0.19, -0.02], s: [1.1, 0.42, 1.1], r: [0, 0, -0.22], tint: 1 }).add(tube(0.235, 0.24, 0.05, 14), INK, { p: [0, 0.12, 0] }).add(tube(0.015, 0.02, 0.08, 5), INK, { p: [0.09, 0.33, -0.02] }).add(box(0.12, 0.03, 0.04), INK, { p: [0.06, -0.07, 0.225], r: [0, 0, 0.25] }).add(box(0.12, 0.03, 0.04), INK, { p: [-0.06, -0.07, 0.225], r: [0, 0, -0.25] }),
  'hat:crown': (b) => {
    b.add(tube(0.25, 0.235, 0.12, 12), GOLD, { p: [0, 0.2, 0] });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.add(cone(0.06, 0.16, 4), GOLD, { p: [Math.sin(a) * 0.215, 0.33, Math.cos(a) * 0.215] }).add(ball(0.03, 5, 4), WHITE, { p: [Math.sin(a) * 0.215, 0.42, Math.cos(a) * 0.215], tint: 1 }); }
    return b.add(box(0.2, 0.05, 0.06), '#f4f4fb', { p: [0.09, -0.08, 0.22], r: [0, 0.3, -0.35] }).add(box(0.2, 0.05, 0.06), '#f4f4fb', { p: [-0.09, -0.08, 0.22], r: [0, -0.3, 0.35] });
  },
};

const cache = {};
export const gear = (id) => (cache[id] = cache[id] || makers[id](new Build()).done());
export const GEAR_IDS = Object.keys(makers);
