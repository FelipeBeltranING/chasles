// Módulo translator: traslaciones puras, 3 números [e01, e02, e03] con el escalar 1 implícito
// (docs/API.md §3): T = 1 + e01·t0 + e02·t1 + e03·t2. Trasladar por v da t = −v/2.
// Como e0i·e0j = 0, todo es exacto y barato: componer es sumar e invertir es cambiar el signo.
import type {
  Line,
  OutArray,
  Plane,
  Point,
  ReadonlyLine,
  ReadonlyPlane,
  ReadonlyPoint,
  ReadonlyTranslator,
  Translator,
  Vec3Like,
} from './types.js';

/** Default tolerance of `equals`. */
export const EPSILON = 1e-6;

/** Identity translator (moves nothing): [0, 0, 0]. */
export function create(): Translator {
  return new Float32Array(3) as Translator;
}

/** New copy of `a`. */
export function clone(a: ReadonlyTranslator): Translator {
  return new Float32Array(a) as Translator;
}

/** Copies `a` into `out`. */
export function copy(out: Translator, a: ReadonlyTranslator): Translator {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0);
}

/** New translator [e01, e02, e03] (careful: it is −v/2, not v; for v use `fromTranslation`). */
export function fromValues(e01: number, e02: number, e03: number): Translator {
  return set(new Float32Array(3) as Translator, e01, e02, e03);
}

/** Writes [e01, e02, e03] into `out`. */
export function set(out: Translator, e01: number, e02: number, e03: number): Translator {
  out[0] = e01;
  out[1] = e02;
  out[2] = e03;
  return out;
}

/** Sets `out` to the identity. */
export function identity(out: Translator): Translator {
  return set(out, 0, 0, 0);
}

/** Translation by the vector `v`: T = 1 − ½·v (like `motor.fromTranslation`). */
export function fromTranslation(out: Translator, v: Vec3Like): Translator {
  return set(out, -0.5 * (v[0] ?? 0), -0.5 * (v[1] ?? 0), -0.5 * (v[2] ?? 0));
}

/** The vector v it translates by: −2·t. */
export function getTranslation<T extends OutArray>(out: T, t: ReadonlyTranslator): T {
  out[0] = -2 * (t[0] ?? 0);
  out[1] = -2 * (t[1] ?? 0);
  out[2] = -2 * (t[2] ?? 0);
  return out;
}

/**
 * Composition: (1 + a)(1 + b) = 1 + a + b, because e0i·e0j = 0. It is a sum, so the order does not
 * matter (translating by u and then by v is the same as the other way round).
 */
export function mul(out: Translator, a: ReadonlyTranslator, b: ReadonlyTranslator): Translator {
  return set(out, (a[0] ?? 0) + (b[0] ?? 0), (a[1] ?? 0) + (b[1] ?? 0), (a[2] ?? 0) + (b[2] ?? 0));
}

/** The opposite translation: (1 + a)⁻¹ = 1 − a. */
export function invert(out: Translator, a: ReadonlyTranslator): Translator {
  return set(out, -(a[0] ?? 0), -(a[1] ?? 0), -(a[2] ?? 0));
}

/**
 * Linear interpolation: (1 − t)·a + t·b. For translations it is the exact interpolation (the same
 * as `motor.slerp`): it moves in a straight line at constant speed.
 */
export function lerp(
  out: Translator,
  a: ReadonlyTranslator,
  b: ReadonlyTranslator,
  t: number,
): Translator {
  const k = 1 - t;
  return set(
    out,
    k * (a[0] ?? 0) + t * (b[0] ?? 0),
    k * (a[1] ?? 0) + t * (b[1] ?? 0),
    k * (a[2] ?? 0) + t * (b[2] ?? 0),
  );
}

/** Sandwich T·P·T̃: x' = x + w·v (directions, with w = 0, do not move). */
export function sandwichPoint(out: Point, t: ReadonlyTranslator, p: ReadonlyPoint): Point {
  const w = p[3] ?? 0;
  const k = -2 * w;
  out[0] = (p[0] ?? 0) + k * (t[0] ?? 0);
  out[1] = (p[1] ?? 0) + k * (t[1] ?? 0);
  out[2] = (p[2] ?? 0) + k * (t[2] ?? 0);
  out[3] = w;
  return out;
}

/** Sandwich T·L·T̃: the direction stays and the moment becomes m + v × d. */
export function sandwichLine(out: Line, t: ReadonlyTranslator, l: ReadonlyLine): Line {
  const vx = -2 * (t[0] ?? 0);
  const vy = -2 * (t[1] ?? 0);
  const vz = -2 * (t[2] ?? 0);
  const dx = l[0] ?? 0;
  const dy = l[1] ?? 0;
  const dz = l[2] ?? 0;
  out[0] = dx;
  out[1] = dy;
  out[2] = dz;
  out[3] = (l[3] ?? 0) + vy * dz - vz * dy;
  out[4] = (l[4] ?? 0) + vz * dx - vx * dz;
  out[5] = (l[5] ?? 0) + vx * dy - vy * dx;
  return out;
}

/** Sandwich T·p·T̃: the normal stays and δ becomes δ − n·v. */
export function sandwichPlane(out: Plane, t: ReadonlyTranslator, p: ReadonlyPlane): Plane {
  const a = p[0] ?? 0;
  const b = p[1] ?? 0;
  const c = p[2] ?? 0;
  out[0] = a;
  out[1] = b;
  out[2] = c;
  out[3] = (p[3] ?? 0) + 2 * (a * (t[0] ?? 0) + b * (t[1] ?? 0) + c * (t[2] ?? 0));
  return out;
}

/** Do they match component by component, with a relative tolerance (like glMatrix)? */
export function equals(a: ReadonlyTranslator, b: ReadonlyTranslator, epsilon = EPSILON): boolean {
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** Are the three numbers exactly equal? */
export function exactEquals(a: ReadonlyTranslator, b: ReadonlyTranslator): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/** Readable text: "Translator(e01, e02, e03)". */
export function str(a: ReadonlyTranslator): string {
  return `Translator(${a[0]}, ${a[1]}, ${a[2]})`;
}
