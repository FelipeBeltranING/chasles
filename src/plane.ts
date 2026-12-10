// Módulo plane: planos como [a, b, c, d] = [e1, e2, e3, e0], el plano ax + by + cz + d = 0
// (docs/API.md §3). n = (a, b, c) es la normal; el plano "mira" hacia donde apunta n.
//
// Fórmulas de la "3D PGA Cheat Sheet" (Gunn y De Keninck, SIGGRAPH 2019); los tests las
// comparan con ganja.js.
import type {
  OutArray,
  Plane,
  ReadonlyLine,
  ReadonlyPlane,
  ReadonlyPoint,
  Vec3Like,
} from './types.js';

/** Default tolerance of `equals`. */
export const EPSILON = 1e-6;

/** Null vector [0, 0, 0, 0]. It is not a plane: fill it in. */
export function create(): Plane {
  return new Float32Array(4) as Plane;
}

/** New copy of `a`. */
export function clone(a: ReadonlyPlane): Plane {
  return new Float32Array(a) as Plane;
}

/** Copies `a` into `out`. */
export function copy(out: Plane, a: ReadonlyPlane): Plane {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0);
}

/** New plane ax + by + cz + d = 0. */
export function fromValues(a: number, b: number, c: number, d: number): Plane {
  return set(new Float32Array(4) as Plane, a, b, c, d);
}

/** Writes [a, b, c, d] into `out`. */
export function set(out: Plane, a: number, b: number, c: number, d: number): Plane {
  out[0] = a;
  out[1] = b;
  out[2] = c;
  out[3] = d;
  return out;
}

/** Plane with normal `n` through the point `p`: [n, −n·p]. */
export function fromNormalAndPoint(out: Plane, n: Vec3Like, p: Vec3Like): Plane {
  const nx = n[0] ?? 0;
  const ny = n[1] ?? 0;
  const nz = n[2] ?? 0;
  return set(out, nx, ny, nz, -(nx * (p[0] ?? 0) + ny * (p[1] ?? 0) + nz * (p[2] ?? 0)));
}

/**
 * Plane through the line `l` and the point `p`: `l ∨ P` (Cheat Sheet, "join line and point in
 * plane"). With the line [d | m] it gives [d × x + w·m, −m·x]: the normal is d × (x − q) for any
 * point q on the line; for example, the X axis and the point (0, 1, 0) give the plane z = 0 with
 * normal +Z. Not normalized; all 0 if the point is on the line.
 */
export function joinLinePoint(out: Plane, l: ReadonlyLine, p: ReadonlyPoint): Plane {
  const dx = l[0] ?? 0;
  const dy = l[1] ?? 0;
  const dz = l[2] ?? 0;
  const mx = l[3] ?? 0;
  const my = l[4] ?? 0;
  const mz = l[5] ?? 0;
  const x = p[0] ?? 0;
  const y = p[1] ?? 0;
  const z = p[2] ?? 0;
  const w = p[3] ?? 0;
  return set(
    out,
    dy * z - dz * y + w * mx,
    dz * x - dx * z + w * my,
    dx * y - dy * x + w * mz,
    -(mx * x + my * y + mz * z),
  );
}

/**
 * Plane through three points, with the normal by the right-hand rule: if you see a → b → c
 * counterclockwise, the normal points towards you (like three.js's `Plane.setFromCoplanarPoints`).
 * For points with w = 1 it is n = (b − a) × (c − a), d = −a·(b × c). It is `joinLinePoint(join(a,
 * b), c)`, that is `c ∨ b ∨ a` with our convention for ∨ (see `line.join`). Not normalized; all 0
 * if the points are collinear.
 */
export function join(out: Plane, a: ReadonlyPoint, b: ReadonlyPoint, c: ReadonlyPoint): Plane {
  const ax = a[0] ?? 0;
  const ay = a[1] ?? 0;
  const az = a[2] ?? 0;
  const aw = a[3] ?? 0;
  const bx = b[0] ?? 0;
  const by = b[1] ?? 0;
  const bz = b[2] ?? 0;
  const bw = b[3] ?? 0;
  // Recta de a a b (line.join).
  const dx = aw * bx - bw * ax;
  const dy = aw * by - bw * ay;
  const dz = aw * bz - bw * az;
  const mx = ay * bz - az * by;
  const my = az * bx - ax * bz;
  const mz = ax * by - ay * bx;
  const x = c[0] ?? 0;
  const y = c[1] ?? 0;
  const z = c[2] ?? 0;
  const w = c[3] ?? 0;
  return set(
    out,
    dy * z - dz * y + w * mx,
    dz * x - dx * z + w * my,
    dx * y - dy * x + w * mz,
    -(mx * x + my * y + mz * z),
  );
}

/**
 * Divides by |n| so that the normal is a unit vector. It is still the same plane, and
 * `signedDistance` and d become true distances. The ideal plane (n = 0) gives ±Infinity or NaN.
 */
export function normalize(out: Plane, p: ReadonlyPlane): Plane {
  const a = p[0] ?? 0;
  const b = p[1] ?? 0;
  const c = p[2] ?? 0;
  const inv = 1 / Math.hypot(a, b, c);
  return set(out, a * inv, b * inv, c * inv, (p[3] ?? 0) * inv);
}

/** The same plane facing the other way: [−a, −b, −c, −d]. */
export function flip(out: Plane, p: ReadonlyPlane): Plane {
  return set(out, -(p[0] ?? 0), -(p[1] ?? 0), -(p[2] ?? 0), -(p[3] ?? 0));
}

/** Normal n = [a, b, c] (not normalized). */
export function getNormal<T extends OutArray>(out: T, p: ReadonlyPlane): T {
  out[0] = p[0] ?? 0;
  out[1] = p[1] ?? 0;
  out[2] = p[2] ?? 0;
  return out;
}

/**
 * Signed distance from the point to the plane: positive on the side the normal points to. It is the
 * Cheat Sheet's `P̂ ∨ p̂` ("oriented distance P to p"). Accepts a plane and a point that are not
 * normalized: (n·x + d·w) / (w·|n|). An ideal point gives ±Infinity or NaN.
 */
export function signedDistance(p: ReadonlyPlane, pt: ReadonlyPoint): number {
  const a = p[0] ?? 0;
  const b = p[1] ?? 0;
  const c = p[2] ?? 0;
  const w = pt[3] ?? 0;
  return (
    (a * (pt[0] ?? 0) + b * (pt[1] ?? 0) + c * (pt[2] ?? 0) + (p[3] ?? 0) * w) /
    (w * Math.hypot(a, b, c))
  );
}

/** Do they match component by component, with a relative tolerance (like glMatrix)? */
export function equals(a: ReadonlyPlane, b: ReadonlyPlane, epsilon = EPSILON): boolean {
  for (let i = 0; i < 4; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** Are the four numbers exactly equal? */
export function exactEquals(a: ReadonlyPlane, b: ReadonlyPlane): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

/** Readable text: "Plane(a, b, c, d)". */
export function str(a: ReadonlyPlane): string {
  return `Plane(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]})`;
}
