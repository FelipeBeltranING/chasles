// Módulo point: puntos de PGA como [x, y, z, w] (bases e032, e013, e021, e123; docs/API.md §3).
// Con w = 1 es un punto normal; con w = 0 es un punto ideal (una dirección).
//
// Las construcciones siguen la "3D PGA Cheat Sheet" (Gunn y De Keninck, SIGGRAPH 2019) y
// "A Guided Tour to the Plane-Based Geometric Algebra PGA" (Dorst y De Keninck, 2022, §5.4).
// Cada función dice qué fórmula de PGA calcula; los tests las comparan con ganja.js.
import type {
  OutArray,
  Point,
  ReadonlyLine,
  ReadonlyPlane,
  ReadonlyPoint,
  Vec3Like,
} from './types.js';

/** Default tolerance of `equals` and `isIdeal`. */
export const EPSILON = 1e-6;

/** Point at the origin: [0, 0, 0, 1]. */
export function create(): Point {
  const out = new Float32Array(4) as Point;
  out[3] = 1;
  return out;
}

/** New copy of `a`. */
export function clone(a: ReadonlyPoint): Point {
  return new Float32Array(a) as Point;
}

/** Copies `a` into `out`. */
export function copy(out: Point, a: ReadonlyPoint): Point {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0);
}

/** New point [x, y, z, w]. With w = 1 it is an ordinary point; with w = 0, a direction. */
export function fromValues(x: number, y: number, z: number, w: number): Point {
  return set(new Float32Array(4) as Point, x, y, z, w);
}

/** Writes [x, y, z, w] into `out`. */
export function set(out: Point, x: number, y: number, z: number, w: number): Point {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
}

/** Ordinary point at the position `v`: [vx, vy, vz, 1]. */
export function fromVec3(out: Point, v: Vec3Like): Point {
  return set(out, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, 1);
}

/** Ideal point: the direction (x, y, z), "the point at infinity" that way. Gives [x, y, z, 0]. */
export function direction(out: Point, x: number, y: number, z: number): Point {
  return set(out, x, y, z, 0);
}

/**
 * Euclidean position [x/w, y/w, z/w]. An ideal point (w = 0) gives ±Infinity or NaN without
 * throwing: check `isIdeal` first if it matters.
 */
export function toVec3<T extends OutArray>(out: T, p: ReadonlyPoint): T {
  const inv = 1 / (p[3] ?? 0);
  out[0] = (p[0] ?? 0) * inv;
  out[1] = (p[1] ?? 0) * inv;
  out[2] = (p[2] ?? 0) * inv;
  return out;
}

/**
 * Divides by w so that w = 1, like Klein's `point::normalize`. It is still the same point. An ideal
 * point (w = 0) gives ±Infinity or NaN.
 */
export function normalize(out: Point, p: ReadonlyPoint): Point {
  const inv = 1 / (p[3] ?? 0);
  return set(out, (p[0] ?? 0) * inv, (p[1] ?? 0) * inv, (p[2] ?? 0) * inv, 1);
}

/**
 * Is it an ideal point (a direction)? True if |w| is negligible next to x, y, z: `|w| <= epsilon ·
 * max(|x|, |y|, |z|)`. The comparison is relative because [kx, ky, kz, kw] is the same point for
 * any k ≠ 0.
 */
export function isIdeal(p: ReadonlyPoint, epsilon = EPSILON): boolean {
  const m = Math.max(Math.abs(p[0] ?? 0), Math.abs(p[1] ?? 0), Math.abs(p[2] ?? 0));
  return Math.abs(p[3] ?? 0) <= epsilon * m;
}

/**
 * Do they match component by component, with a relative tolerance (like glMatrix)? It compares
 * numbers, not points: [2, 4, 6, 2] and [1, 2, 3, 1] are the same point but are not `equals`;
 * normalize first to compare them as points.
 */
export function equals(a: ReadonlyPoint, b: ReadonlyPoint, epsilon = EPSILON): boolean {
  for (let i = 0; i < 4; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** Are the four numbers exactly equal? */
export function exactEquals(a: ReadonlyPoint, b: ReadonlyPoint): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

/** Readable text: "Point(x, y, z, w)". */
export function str(a: ReadonlyPoint): string {
  return `Point(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]})`;
}

/**
 * Intersection of three planes: `a ∧ b ∧ c` (Cheat Sheet, "meet planes in point"). With normals n
 * and distances d it gives [−(d_a·n_b×n_c + d_b·n_c×n_a + d_c·n_a×n_b), n_a·(n_b×n_c)]: the usual
 * Cramer's rule. Not normalized: w may be negative, and it is 0 if the three planes are parallel to
 * one line (the intersection is an ideal point, or does not exist if everything is 0).
 */
export function meet(out: Point, a: ReadonlyPlane, b: ReadonlyPlane, c: ReadonlyPlane): Point {
  const a1 = a[0] ?? 0;
  const a2 = a[1] ?? 0;
  const a3 = a[2] ?? 0;
  const a0 = a[3] ?? 0;
  const b1 = b[0] ?? 0;
  const b2 = b[1] ?? 0;
  const b3 = b[2] ?? 0;
  const b0 = b[3] ?? 0;
  const c1 = c[0] ?? 0;
  const c2 = c[1] ?? 0;
  const c3 = c[2] ?? 0;
  const c0 = c[3] ?? 0;
  // Productos vectoriales de las normales, dos a dos.
  const bcx = b2 * c3 - b3 * c2;
  const bcy = b3 * c1 - b1 * c3;
  const bcz = b1 * c2 - b2 * c1;
  const cax = c2 * a3 - c3 * a2;
  const cay = c3 * a1 - c1 * a3;
  const caz = c1 * a2 - c2 * a1;
  const abx = a2 * b3 - a3 * b2;
  const aby = a3 * b1 - a1 * b3;
  const abz = a1 * b2 - a2 * b1;
  return set(
    out,
    -(a0 * bcx + b0 * cax + c0 * abx),
    -(a0 * bcy + b0 * cay + c0 * aby),
    -(a0 * bcz + b0 * caz + c0 * abz),
    a1 * bcx + a2 * bcy + a3 * bcz,
  );
}

/**
 * Intersection of a line and a plane: `l ∧ p` (Cheat Sheet, "meet line and plane in point"). With
 * the line [d | m] and the plane [n, δ] it gives [n × m − δ·d, n·d]. Not normalized; w = 0 if the
 * line is parallel to the plane (the intersection is the ideal point of its direction, or all 0 if
 * the line lies in the plane).
 */
export function meetLinePlane(out: Point, l: ReadonlyLine, p: ReadonlyPlane): Point {
  const dx = l[0] ?? 0;
  const dy = l[1] ?? 0;
  const dz = l[2] ?? 0;
  const mx = l[3] ?? 0;
  const my = l[4] ?? 0;
  const mz = l[5] ?? 0;
  const nx = p[0] ?? 0;
  const ny = p[1] ?? 0;
  const nz = p[2] ?? 0;
  const delta = p[3] ?? 0;
  return set(
    out,
    ny * mz - nz * my - delta * dx,
    nz * mx - nx * mz - delta * dy,
    nx * my - ny * mx - delta * dz,
    nx * dx + ny * dy + nz * dz,
  );
}

/**
 * Orthogonal projection of a point onto a plane: `p⁻¹ (p ⌋ P)` (Guided Tour §5.4; the Cheat Sheet
 * writes `(p · P) p` for a normalized plane). The plane need not be normalized, and the result
 * keeps the input's weight w: x' = x − (n·x + δ·w)/|n|² · n. An ideal point projects to a direction
 * parallel to the plane.
 */
export function projectOntoPlane(out: Point, pt: ReadonlyPoint, plane: ReadonlyPlane): Point {
  const x = pt[0] ?? 0;
  const y = pt[1] ?? 0;
  const z = pt[2] ?? 0;
  const w = pt[3] ?? 0;
  const nx = plane[0] ?? 0;
  const ny = plane[1] ?? 0;
  const nz = plane[2] ?? 0;
  const k = (nx * x + ny * y + nz * z + (plane[3] ?? 0) * w) / (nx * nx + ny * ny + nz * nz);
  return set(out, x - k * nx, y - k * ny, z - k * nz, w);
}

/**
 * Orthogonal projection of a point onto a line: `L⁻¹ (L ⌋ P)` (the same pattern as
 * `projectOntoPlane`; the Cheat Sheet writes `(L · P) L` for a normalized line). The line need not
 * be normalized, and the result keeps the weight w: with the line [d | m], x' = (w·(d × m) +
 * (x·d)·d) / |d|². An ideal point projects to the direction of the line.
 */
export function projectOntoLine(out: Point, pt: ReadonlyPoint, l: ReadonlyLine): Point {
  const x = pt[0] ?? 0;
  const y = pt[1] ?? 0;
  const z = pt[2] ?? 0;
  const w = pt[3] ?? 0;
  const dx = l[0] ?? 0;
  const dy = l[1] ?? 0;
  const dz = l[2] ?? 0;
  const mx = l[3] ?? 0;
  const my = l[4] ?? 0;
  const mz = l[5] ?? 0;
  const inv = 1 / (dx * dx + dy * dy + dz * dz);
  const s = x * dx + y * dy + z * dz;
  return set(
    out,
    (w * (dy * mz - dz * my) + s * dx) * inv,
    (w * (dz * mx - dx * mz) + s * dy) * inv,
    (w * (dx * my - dy * mx) + s * dz) * inv,
    w,
  );
}

/**
 * Euclidean distance between two points: `‖P̂₁ ∨ P̂₂‖` (Cheat Sheet, with normalized points).
 * Accepts points that are not normalized: |w_b·x_a − w_a·x_b| / |w_a·w_b|. With an ideal point it
 * gives Infinity (or NaN if both are ideal).
 */
export function distance(a: ReadonlyPoint, b: ReadonlyPoint): number {
  const aw = a[3] ?? 0;
  const bw = b[3] ?? 0;
  return (
    Math.hypot(
      (a[0] ?? 0) * bw - (b[0] ?? 0) * aw,
      (a[1] ?? 0) * bw - (b[1] ?? 0) * aw,
      (a[2] ?? 0) * bw - (b[2] ?? 0) * aw,
    ) / Math.abs(aw * bw)
  );
}
