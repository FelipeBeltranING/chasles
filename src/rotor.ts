// Módulo rotor: rotaciones alrededor de rectas que pasan por el origen. Es la parte que gira de
// un motor, 4 números [s, e23, e31, e12] (docs/API.md §3), y como cuaternión
// q = (x, y, z, w) = (−e23, −e31, −e12, s). Hace lo mismo que un motor sin traslación, pero
// con la mitad de números y menos cuentas.
import type {
  Line,
  OutArray,
  Plane,
  Point,
  QuatLike,
  ReadonlyLine,
  ReadonlyPlane,
  ReadonlyPoint,
  ReadonlyRotor,
  Rotor,
  Vec3Like,
} from './types.js';

/** Default tolerance of `equals`. */
export const EPSILON = 1e-6;

/** Identity rotor (no rotation): [1, 0, 0, 0]. */
export function create(): Rotor {
  const out = new Float32Array(4) as Rotor;
  out[0] = 1;
  return out;
}

/** New copy of `a`. */
export function clone(a: ReadonlyRotor): Rotor {
  return new Float32Array(a) as Rotor;
}

/** Copies `a` into `out`. */
export function copy(out: Rotor, a: ReadonlyRotor): Rotor {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0);
}

/** New rotor [s, e23, e31, e12]. */
export function fromValues(s: number, e23: number, e31: number, e12: number): Rotor {
  return set(new Float32Array(4) as Rotor, s, e23, e31, e12);
}

/** Writes [s, e23, e31, e12] into `out`. */
export function set(out: Rotor, s: number, e23: number, e31: number, e12: number): Rotor {
  out[0] = s;
  out[1] = e23;
  out[2] = e31;
  out[3] = e12;
  return out;
}

/** Sets `out` to the identity. */
export function identity(out: Rotor): Rotor {
  return set(out, 1, 0, 0, 0);
}

/**
 * Rotation by `angle` radians about an axis through the origin, with the right-hand rule (like
 * `motor.fromAxisAngle`). `axis` must be a unit vector.
 *
 * R = cos(θ/2) − sin(θ/2)·(ax·e23 + ay·e31 + az·e12).
 */
export function fromAxisAngle(out: Rotor, axis: Vec3Like, angle: number): Rotor {
  const h = angle * 0.5;
  const sn = Math.sin(h);
  return set(out, Math.cos(h), -sn * (axis[0] ?? 0), -sn * (axis[1] ?? 0), -sn * (axis[2] ?? 0));
}

/** From a quaternion [x, y, z, w] (three.js, glMatrix): [w, −x, −y, −z]. */
export function fromQuat(out: Rotor, q: QuatLike): Rotor {
  return set(out, q[3] ?? 0, -(q[0] ?? 0), -(q[1] ?? 0), -(q[2] ?? 0));
}

/** To a quaternion [x, y, z, w] (three.js, glMatrix): [−e23, −e31, −e12, s]. */
export function toQuat<T extends OutArray>(out: T, r: ReadonlyRotor): T {
  const s = r[0] ?? 0;
  out[0] = -(r[1] ?? 0);
  out[1] = -(r[2] ?? 0);
  out[2] = -(r[3] ?? 0);
  out[3] = s;
  return out;
}

/**
 * Composition: `out = a·b`, which rotates by `b` first and then by `a` (like `motor.mul`). It is
 * the quaternion product. `out` may be `a` or `b`.
 */
export function mul(out: Rotor, a: ReadonlyRotor, b: ReadonlyRotor): Rotor {
  const ax = -(a[1] ?? 0);
  const ay = -(a[2] ?? 0);
  const az = -(a[3] ?? 0);
  const aw = a[0] ?? 0;
  const bx = -(b[1] ?? 0);
  const by = -(b[2] ?? 0);
  const bz = -(b[3] ?? 0);
  const bw = b[0] ?? 0;
  return set(
    out,
    aw * bw - ax * bx - ay * by - az * bz,
    -(aw * bx + ax * bw + ay * bz - az * by),
    -(aw * by - ax * bz + ay * bw + az * bx),
    -(aw * bz + ax * by - ay * bx + az * bw),
  );
}

/** Reverse R̃ = [s, −e23, −e31, −e12]: the opposite rotation if the rotor is normalized. */
export function reverse(out: Rotor, a: ReadonlyRotor): Rotor {
  return set(out, a[0] ?? 0, -(a[1] ?? 0), -(a[2] ?? 0), -(a[3] ?? 0));
}

/** Divides by the norm so that |R| = 1. The null rotor gives NaN. */
export function normalize(out: Rotor, a: ReadonlyRotor): Rotor {
  const s = a[0] ?? 0;
  const x = a[1] ?? 0;
  const y = a[2] ?? 0;
  const z = a[3] ?? 0;
  const inv = 1 / Math.sqrt(s * s + x * x + y * y + z * z);
  return set(out, s * inv, x * inv, y * inv, z * inv);
}

/** sin(t)/t, con serie de Taylor cerca de 0 (como en motor). */
function sinc(t: number): number {
  return t < 1e-3 ? 1 - (t * t) / 6 : Math.sin(t) / t;
}

/**
 * Exponential of a bivector: uses only its Euclidean part b = [b0, b1, b2] and ignores the moment.
 * With θ = |b|: exp(b) = cos θ + b·sin θ/θ. `exp(−θ/2 · axis)` rotates by θ about the axis. It
 * matches `motor.exp` when the moment is 0.
 */
export function exp(out: Rotor, b: ReadonlyLine): Rotor {
  const x = b[0] ?? 0;
  const y = b[1] ?? 0;
  const z = b[2] ?? 0;
  const theta = Math.sqrt(x * x + y * y + z * z);
  const s = sinc(theta);
  return set(out, Math.cos(theta), x * s, y * s, z * s);
}

/**
 * Logarithm of a normalized rotor: the line through the origin B = [b | 0, 0, 0] with exp(B) = R.
 * Principal branch (the shorter turn: R and −R are the same rotation). Works at 0 and at π.
 */
export function log(out: Line, r: ReadonlyRotor): Line {
  const sign = (r[0] ?? 0) < 0 ? -1 : 1;
  const x = (r[1] ?? 0) * sign;
  const y = (r[2] ?? 0) * sign;
  const z = (r[3] ?? 0) * sign;
  const theta = Math.atan2(Math.sqrt(x * x + y * y + z * z), (r[0] ?? 0) * sign);
  const inv = 1 / sinc(theta);
  out[0] = x * inv;
  out[1] = y * inv;
  out[2] = z * inv;
  out[3] = 0;
  out[4] = 0;
  out[5] = 0;
  return out;
}

/**
 * Spherical interpolation between two normalized rotors, at constant angular speed and the short
 * way (the usual quaternion slerp, like glMatrix's `quat.slerp`). It gives the same as `a · exp(t ·
 * log(ã · b))`. `out` may be `a` or `b`.
 */
export function slerp(out: Rotor, a: ReadonlyRotor, b: ReadonlyRotor, t: number): Rotor {
  const a0 = a[0] ?? 0;
  const a1 = a[1] ?? 0;
  const a2 = a[2] ?? 0;
  const a3 = a[3] ?? 0;
  let b0 = b[0] ?? 0;
  let b1 = b[1] ?? 0;
  let b2 = b[2] ?? 0;
  let b3 = b[3] ?? 0;
  let cos = a0 * b0 + a1 * b1 + a2 * b2 + a3 * b3;
  if (cos < 0) {
    // −b es el mismo giro: se usa para ir por el camino corto.
    cos = -cos;
    b0 = -b0;
    b1 = -b1;
    b2 = -b2;
    b3 = -b3;
  }
  let ka = 1 - t;
  let kb = t;
  if (cos < 1 - 1e-6) {
    const omega = Math.acos(cos);
    const inv = 1 / Math.sin(omega);
    ka = Math.sin((1 - t) * omega) * inv;
    kb = Math.sin(t * omega) * inv;
  }
  return set(out, ka * a0 + kb * b0, ka * a1 + kb * b1, ka * a2 + kb * b2, ka * a3 + kb * b3);
}

/**
 * Resultado de `rotateCore`: siempre el mismo Float64Array, para que el núcleo escriba en un solo
 * tipo de array y V8 lo mantenga optimizado (como `core` en motor.ts).
 */
const core = new Float64Array(3);

/**
 * Núcleo privado: deja n·R(v) en `core` para v = (x, y, z) y devuelve n = |R|².
 * (s² − |r|²)·v + 2(r·v)·r + 2s·(r × v), con el cuaternión r = (−e23, −e31, −e12).
 */
function rotateCore(r: ReadonlyRotor, x: number, y: number, z: number): number {
  const rx = -(r[1] ?? 0);
  const ry = -(r[2] ?? 0);
  const rz = -(r[3] ?? 0);
  const rw = r[0] ?? 0;
  const k = rw * rw - rx * rx - ry * ry - rz * rz;
  const rv2 = 2 * (rx * x + ry * y + rz * z);
  core[0] = k * x + rv2 * rx + 2 * rw * (ry * z - rz * y);
  core[1] = k * y + rv2 * ry + 2 * rw * (rz * x - rx * z);
  core[2] = k * z + rv2 * rz + 2 * rw * (rx * y - ry * x);
  return rw * rw + rx * rx + ry * ry + rz * rz;
}

/**
 * Sandwich R·P·R̃: rotates the point. It is the exact sandwich even when not normalized: the result
 * is the rotated point with weight |R|²·w, the same point. `out` may be `p`.
 */
export function sandwichPoint(out: Point, r: ReadonlyRotor, p: ReadonlyPoint): Point {
  const w = p[3] ?? 0;
  const n = rotateCore(r, p[0] ?? 0, p[1] ?? 0, p[2] ?? 0);
  out[0] = core[0];
  out[1] = core[1];
  out[2] = core[2];
  out[3] = n * w;
  return out;
}

/** Rotates the vector `v` = [x, y, z]. Divides by |R|², so there is no need to normalize. */
export function sandwichVec3<T extends OutArray>(out: T, r: ReadonlyRotor, v: Vec3Like): T {
  const inv = 1 / rotateCore(r, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
  out[0] = core[0] * inv;
  out[1] = core[1] * inv;
  out[2] = core[2] * inv;
  return out;
}

/**
 * Sandwich R·L·R̃: rotates the line (the direction and the moment alike). Exact also when not
 * normalized (the result is multiplied by |R|²). `out` may be `l`.
 */
export function sandwichLine(out: Line, r: ReadonlyRotor, l: ReadonlyLine): Line {
  const mx = l[3] ?? 0;
  const my = l[4] ?? 0;
  const mz = l[5] ?? 0;
  rotateCore(r, l[0] ?? 0, l[1] ?? 0, l[2] ?? 0);
  out[0] = core[0];
  out[1] = core[1];
  out[2] = core[2];
  rotateCore(r, mx, my, mz);
  out[3] = core[0];
  out[4] = core[1];
  out[5] = core[2];
  return out;
}

/**
 * Sandwich R·p·R̃: rotates the plane (the normal rotates and the distance to the origin stays).
 * Exact also when not normalized (the result is multiplied by |R|²). `out` may be `p`.
 */
export function sandwichPlane(out: Plane, r: ReadonlyRotor, p: ReadonlyPlane): Plane {
  const delta = p[3] ?? 0;
  const n = rotateCore(r, p[0] ?? 0, p[1] ?? 0, p[2] ?? 0);
  out[0] = core[0];
  out[1] = core[1];
  out[2] = core[2];
  out[3] = n * delta;
  return out;
}

/**
 * Column-major 4×4 matrix that does the same as `sandwichPoint` (the usual rotation matrix if the
 * rotor is normalized; last entry = |R|²).
 */
export function toMat4<T extends OutArray>(out: T, r: ReadonlyRotor): T {
  const x = -(r[1] ?? 0);
  const y = -(r[2] ?? 0);
  const z = -(r[3] ?? 0);
  const w = r[0] ?? 0;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const ww = w * w;
  out[0] = ww + xx - yy - zz;
  out[1] = 2 * (x * y + w * z);
  out[2] = 2 * (x * z - w * y);
  out[3] = 0;
  out[4] = 2 * (x * y - w * z);
  out[5] = ww - xx + yy - zz;
  out[6] = 2 * (y * z + w * x);
  out[7] = 0;
  out[8] = 2 * (x * z + w * y);
  out[9] = 2 * (y * z - w * x);
  out[10] = ww - xx - yy + zz;
  out[11] = 0;
  out[12] = 0;
  out[13] = 0;
  out[14] = 0;
  out[15] = ww + xx + yy + zz;
  return out;
}

/** Do they match component by component, with a relative tolerance (like glMatrix)? */
export function equals(a: ReadonlyRotor, b: ReadonlyRotor, epsilon = EPSILON): boolean {
  for (let i = 0; i < 4; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** Are the four numbers exactly equal? */
export function exactEquals(a: ReadonlyRotor, b: ReadonlyRotor): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

/** Readable text: "Rotor(s, e23, e31, e12)". */
export function str(a: ReadonlyRotor): string {
  return `Rotor(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]})`;
}
