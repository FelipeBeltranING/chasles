// Módulo line: rectas (y bivectores en general) como [d | m] = [e23, e31, e12 | e01, e02, e03]
// (docs/API.md §3). d es la dirección y m el momento: m = q × d para cualquier punto q de la
// recta (coordenadas de Plücker). Una recta cumple d·m = 0; un bivector cualquiera, no.
//
// Fórmulas de la "3D PGA Cheat Sheet" (Gunn y De Keninck, SIGGRAPH 2019); los tests las
// comparan con ganja.js.
import type {
  Line,
  OutArray,
  ReadonlyLine,
  ReadonlyPlane,
  ReadonlyPoint,
  Vec3Like,
} from './types.js';

/** Default tolerance of `equals`. */
export const EPSILON = 1e-6;

/**
 * Null bivector [0, 0, 0 | 0, 0, 0]: the neutral element of `add`. It is not a line: fill it in.
 */
export function create(): Line {
  return new Float32Array(6) as Line;
}

/** New copy of `a`. */
export function clone(a: ReadonlyLine): Line {
  return new Float32Array(a) as Line;
}

/** Copies `a` into `out`. */
export function copy(out: Line, a: ReadonlyLine): Line {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0, a[4] ?? 0, a[5] ?? 0);
}

/** New line [dx, dy, dz | mx, my, mz]. */
export function fromValues(
  dx: number,
  dy: number,
  dz: number,
  mx: number,
  my: number,
  mz: number,
): Line {
  return set(new Float32Array(6) as Line, dx, dy, dz, mx, my, mz);
}

/** Writes [dx, dy, dz | mx, my, mz] into `out`. */
export function set(
  out: Line,
  dx: number,
  dy: number,
  dz: number,
  mx: number,
  my: number,
  mz: number,
): Line {
  out[0] = dx;
  out[1] = dy;
  out[2] = dz;
  out[3] = mx;
  out[4] = my;
  out[5] = mz;
  return out;
}

/**
 * Line through `a` and `b`, oriented from `a` towards `b`: d = w_a·b − w_b·a, m = a × b (with x, y,
 * z not divided by w). It is the Cheat Sheet's `b ∨ a`: the sign of ∨ is a convention, and with
 * ours `a ∨ b` would point from b towards a. If `b` is an ideal point, it gives the line leaving
 * `a` in that direction. Not normalized: |d| = distance · |w_a·w_b|.
 */
export function join(out: Line, a: ReadonlyPoint, b: ReadonlyPoint): Line {
  const ax = a[0] ?? 0;
  const ay = a[1] ?? 0;
  const az = a[2] ?? 0;
  const aw = a[3] ?? 0;
  const bx = b[0] ?? 0;
  const by = b[1] ?? 0;
  const bz = b[2] ?? 0;
  const bw = b[3] ?? 0;
  return set(
    out,
    aw * bx - bw * ax,
    aw * by - bw * ay,
    aw * bz - bw * az,
    ay * bz - az * by,
    az * bx - ax * bz,
    ax * by - ay * bx,
  );
}

/**
 * Line where two planes cross: `a ∧ b` (Cheat Sheet, "meet planes in line"). With the planes [n, δ]
 * it gives d = n_a × n_b and m = δ_a·n_b − δ_b·n_a. If the planes are parallel, d = 0: it is an
 * ideal line (their common horizon).
 */
export function meet(out: Line, a: ReadonlyPlane, b: ReadonlyPlane): Line {
  const a1 = a[0] ?? 0;
  const a2 = a[1] ?? 0;
  const a3 = a[2] ?? 0;
  const a0 = a[3] ?? 0;
  const b1 = b[0] ?? 0;
  const b2 = b[1] ?? 0;
  const b3 = b[2] ?? 0;
  const b0 = b[3] ?? 0;
  return set(
    out,
    a2 * b3 - a3 * b2,
    a3 * b1 - a1 * b3,
    a1 * b2 - a2 * b1,
    a0 * b1 - b0 * a1,
    a0 * b2 - b0 * a2,
    a0 * b3 - b0 * a3,
  );
}

/**
 * Line through `p` with direction `dir`: [dir | (p/w) × dir]. The same as `join(p, direction(dir))`
 * but with p normalized, so |d| = |dir|.
 */
export function fromPointDirection(out: Line, p: ReadonlyPoint, dir: Vec3Like): Line {
  const inv = 1 / (p[3] ?? 0);
  const px = (p[0] ?? 0) * inv;
  const py = (p[1] ?? 0) * inv;
  const pz = (p[2] ?? 0) * inv;
  const dx = dir[0] ?? 0;
  const dy = dir[1] ?? 0;
  const dz = dir[2] ?? 0;
  return set(out, dx, dy, dz, py * dz - pz * dy, pz * dx - px * dz, px * dy - py * dx);
}

/** X axis through the origin, towards +X: [1, 0, 0 | 0, 0, 0] (= e23). */
export function axisX(out: Line): Line {
  return set(out, 1, 0, 0, 0, 0, 0);
}

/** Y axis through the origin, towards +Y: [0, 1, 0 | 0, 0, 0] (= e31). */
export function axisY(out: Line): Line {
  return set(out, 0, 1, 0, 0, 0, 0);
}

/** Z axis through the origin, towards +Z: [0, 0, 1 | 0, 0, 0] (= e12). */
export function axisZ(out: Line): Line {
  return set(out, 0, 0, 1, 0, 0, 0);
}

/**
 * Divides by |d| so that the direction is a unit vector (the Cheat Sheet's "normalize line"). It is
 * still the same line. An ideal line (d = 0) gives ±Infinity or NaN.
 */
export function normalize(out: Line, l: ReadonlyLine): Line {
  const inv = 1 / Math.hypot(l[0] ?? 0, l[1] ?? 0, l[2] ?? 0);
  return scale(out, l, inv);
}

/** Direction d = [e23, e31, e12]. */
export function getDirection<T extends OutArray>(out: T, l: ReadonlyLine): T {
  out[0] = l[0] ?? 0;
  out[1] = l[1] ?? 0;
  out[2] = l[2] ?? 0;
  return out;
}

/** Moment m = [e01, e02, e03] (= q × d for any point q on the line). */
export function getMoment<T extends OutArray>(out: T, l: ReadonlyLine): T {
  out[0] = l[3] ?? 0;
  out[1] = l[4] ?? 0;
  out[2] = l[5] ?? 0;
  return out;
}

/** Multiplies the six numbers by `s`. Useful for `motor.exp`: exp(scale(L, −θ/2)). */
export function scale(out: Line, l: ReadonlyLine, s: number): Line {
  return set(
    out,
    (l[0] ?? 0) * s,
    (l[1] ?? 0) * s,
    (l[2] ?? 0) * s,
    (l[3] ?? 0) * s,
    (l[4] ?? 0) * s,
    (l[5] ?? 0) * s,
  );
}

/**
 * Sum of bivectors. Careful: the sum of two lines is not a line in general (d·m ≠ 0) but a screw;
 * it is meant for `motor.exp`.
 */
export function add(out: Line, a: ReadonlyLine, b: ReadonlyLine): Line {
  return set(
    out,
    (a[0] ?? 0) + (b[0] ?? 0),
    (a[1] ?? 0) + (b[1] ?? 0),
    (a[2] ?? 0) + (b[2] ?? 0),
    (a[3] ?? 0) + (b[3] ?? 0),
    (a[4] ?? 0) + (b[4] ?? 0),
    (a[5] ?? 0) + (b[5] ?? 0),
  );
}

/**
 * Distance from a point to the line: `‖P̂ ∨ L̂‖` (the norm of the plane that joins them, Cheat
 * Sheet). Accepts a line and a point that are not normalized: |x × d − w·m| / (|w|·|d|). Always ≥
 * 0.
 */
export function distanceToPoint(l: ReadonlyLine, p: ReadonlyPoint): number {
  const dx = l[0] ?? 0;
  const dy = l[1] ?? 0;
  const dz = l[2] ?? 0;
  const x = p[0] ?? 0;
  const y = p[1] ?? 0;
  const z = p[2] ?? 0;
  const w = p[3] ?? 0;
  return (
    Math.hypot(
      y * dz - z * dy - w * (l[3] ?? 0),
      z * dx - x * dz - w * (l[4] ?? 0),
      x * dy - y * dx - w * (l[5] ?? 0),
    ) /
    (Math.abs(w) * Math.hypot(dx, dy, dz))
  );
}

/**
 * Angle between the directions of two lines, from 0 to π (0 if they point the same way, π if
 * opposite). It is the Cheat Sheet's: cos θ = −L̂₁·L̂₂, with the minus sign because a normalized
 * line satisfies L̂² = −1. Computed with atan2 so as not to lose precision near 0 and π. It ignores
 * where the lines are: two skew lines also have an angle.
 */
export function angle(a: ReadonlyLine, b: ReadonlyLine): number {
  const ax = a[0] ?? 0;
  const ay = a[1] ?? 0;
  const az = a[2] ?? 0;
  const bx = b[0] ?? 0;
  const by = b[1] ?? 0;
  const bz = b[2] ?? 0;
  return Math.atan2(
    Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx),
    ax * bx + ay * by + az * bz,
  );
}

/** Do they match component by component, with a relative tolerance (like glMatrix)? */
export function equals(a: ReadonlyLine, b: ReadonlyLine, epsilon = EPSILON): boolean {
  for (let i = 0; i < 6; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** Are the six numbers exactly equal? */
export function exactEquals(a: ReadonlyLine, b: ReadonlyLine): boolean {
  for (let i = 0; i < 6; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Readable text: "Line(dx, dy, dz | mx, my, mz)". */
export function str(a: ReadonlyLine): string {
  return `Line(${a[0]}, ${a[1]}, ${a[2]} | ${a[3]}, ${a[4]}, ${a[5]})`;
}
