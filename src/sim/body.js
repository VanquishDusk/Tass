// The stickman skeleton: 11 body points plus up to two weapon tips, joined by
// rigid sticks. Everything in the simulation is one of these points.
export const HEAD = 0, NECK = 1, HIP = 2;
export const ELB_L = 3, HAND_L = 4, ELB_R = 5, HAND_R = 6;
export const KNEE_L = 7, FOOT_L = 8, KNEE_R = 9, FOOT_R = 10;
export const TIP_R = 11, TIP_L = 12;
export const N = 13;

// Pairs of points, in the order their lengths are stored on a unit.
export const BONES = [
  [HEAD, NECK], [NECK, HIP],
  [NECK, ELB_L], [ELB_L, HAND_L], [NECK, ELB_R], [ELB_R, HAND_R],
  [HIP, KNEE_L], [KNEE_L, FOOT_L], [HIP, KNEE_R], [KNEE_R, FOOT_R],
  [HAND_R, TIP_R], [HAND_L, TIP_L],
];
export const LENGTHS = [0.32, 0.5, 0.33, 0.33, 0.33, 0.33, 0.44, 0.44, 0.44, 0.44];
export const STAND = 0.83; // hip height when standing, a touch under full leg length

export const MASS = [0.1, 0.24, 0.26, 0.035, 0.035, 0.035, 0.035, 0.05, 0.05, 0.05, 0.05];
export const RADIUS = [0.22, 0.11, 0.1, 0.06, 0.07, 0.06, 0.07, 0.06, 0.06, 0.06, 0.06, 0.05, 0.05];

// Capsules that can be struck: [from, to, radius, damage multiplier]
export const HITBOXES = [
  [HEAD, HEAD, 0.24, 1.5],
  [NECK, HIP, 0.15, 1],
  [HIP, FOOT_L, 0.1, 0.65],
  [HIP, FOOT_R, 0.1, 0.65],
  [NECK, HAND_L, 0.08, 0.5],
  [NECK, HAND_R, 0.08, 0.5],
];

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
export const wrap = (a) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Closest approach of segments p1-q1 and p2-q2. Fills `out` with
// [distance squared, s, t] where s and t run 0..1 along each segment.
export function segments(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z, out) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z;
  const d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s, t;
  if (a < 1e-9 && e < 1e-9) { s = 0; t = 0; }
  else if (a < 1e-9) { s = 0; t = clamp(f / e, 0, 1); }
  else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e < 1e-9) { t = 0; s = clamp(-c / a, 0, 1); }
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const den = a * e - b * b;
      s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  const x = rx + d1x * s - d2x * t, y = ry + d1y * s - d2y * t, z = rz + d1z * s - d2z * t;
  out[0] = x * x + y * y + z * z; out[1] = s; out[2] = t;
}
