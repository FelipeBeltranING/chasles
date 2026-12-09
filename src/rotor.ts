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

/** Tolerancia por defecto de `equals`. */
export const EPSILON = 1e-6;

/** Rotor identidad (no gira): [1, 0, 0, 0]. */
export function create(): Rotor {
  const out = new Float32Array(4) as Rotor;
  out[0] = 1;
  return out;
}

/** Copia nueva de `a`. */
export function clone(a: ReadonlyRotor): Rotor {
  return new Float32Array(a) as Rotor;
}

/** Copia `a` en `out`. */
export function copy(out: Rotor, a: ReadonlyRotor): Rotor {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0);
}

/** Rotor nuevo [s, e23, e31, e12]. */
export function fromValues(s: number, e23: number, e31: number, e12: number): Rotor {
  return set(new Float32Array(4) as Rotor, s, e23, e31, e12);
}

/** Escribe [s, e23, e31, e12] en `out`. */
export function set(out: Rotor, s: number, e23: number, e31: number, e12: number): Rotor {
  out[0] = s;
  out[1] = e23;
  out[2] = e31;
  out[3] = e12;
  return out;
}

/** Pone `out` a la identidad. */
export function identity(out: Rotor): Rotor {
  return set(out, 1, 0, 0, 0);
}

/**
 * Rotación de `angle` radianes alrededor de un eje por el origen, con la regla de la mano
 * derecha (como `motor.fromAxisAngle`). `axis` debe ser unitario.
 * R = cos(θ/2) − sin(θ/2)·(ax·e23 + ay·e31 + az·e12).
 */
export function fromAxisAngle(out: Rotor, axis: Vec3Like, angle: number): Rotor {
  const h = angle * 0.5;
  const sn = Math.sin(h);
  return set(out, Math.cos(h), -sn * (axis[0] ?? 0), -sn * (axis[1] ?? 0), -sn * (axis[2] ?? 0));
}

/** Desde un cuaternión [x, y, z, w] (three.js, glMatrix): [w, −x, −y, −z]. */
export function fromQuat(out: Rotor, q: QuatLike): Rotor {
  return set(out, q[3] ?? 0, -(q[0] ?? 0), -(q[1] ?? 0), -(q[2] ?? 0));
}

/** A cuaternión [x, y, z, w] (three.js, glMatrix): [−e23, −e31, −e12, s]. */
export function toQuat<T extends OutArray>(out: T, r: ReadonlyRotor): T {
  const s = r[0] ?? 0;
  out[0] = -(r[1] ?? 0);
  out[1] = -(r[2] ?? 0);
  out[2] = -(r[3] ?? 0);
  out[3] = s;
  return out;
}

/**
 * Composición: `out = a·b`, que gira primero con `b` y luego con `a` (como `motor.mul`).
 * Es el producto de cuaterniones. Admite que `out` sea `a` o `b`.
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

/** Reverso R̃ = [s, −e23, −e31, −e12]: el giro contrario si el rotor está normalizado. */
export function reverse(out: Rotor, a: ReadonlyRotor): Rotor {
  return set(out, a[0] ?? 0, -(a[1] ?? 0), -(a[2] ?? 0), -(a[3] ?? 0));
}

/** Divide entre la norma para que |R| = 1. El rotor nulo da NaN. */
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
 * Exponencial de un bivector: usa solo su parte euclidiana b = [b0, b1, b2] e ignora el momento.
 * Con θ = |b|: exp(b) = cos θ + b·sin θ/θ. `exp(−θ/2 · eje)` gira θ alrededor del eje.
 * Coincide con `motor.exp` cuando el momento es 0.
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
 * Logaritmo de un rotor normalizado: la recta por el origen B = [b | 0, 0, 0] con exp(B) = R.
 * Rama principal (giro más corto: R y −R son el mismo giro). Funciona en 0 y en π.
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
 * Interpolación esférica entre dos rotores normalizados, a velocidad angular constante y por
 * el camino corto (el slerp de cuaterniones de siempre, como `quat.slerp` de glMatrix). Da lo
 * mismo que `a · exp(t · log(ã · b))`. Admite que `out` sea `a` o `b`.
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
 * Sándwich R·P·R̃: gira el punto. Es el sándwich exacto también sin normalizar: sale el punto
 * girado con peso |R|²·w, el mismo punto. Admite que `out` sea `p`.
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

/** Gira el vector `v` = [x, y, z]. Divide entre |R|², así que no hace falta normalizar. */
export function sandwichVec3<T extends OutArray>(out: T, r: ReadonlyRotor, v: Vec3Like): T {
  const inv = 1 / rotateCore(r, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
  out[0] = core[0] * inv;
  out[1] = core[1] * inv;
  out[2] = core[2] * inv;
  return out;
}

/**
 * Sándwich R·L·R̃: gira la recta (la dirección y el momento por igual). Exacto también sin
 * normalizar (sale multiplicada por |R|²). Admite que `out` sea `l`.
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
 * Sándwich R·p·R̃: gira el plano (la normal gira y la distancia al origen no cambia). Exacto
 * también sin normalizar (sale multiplicado por |R|²). Admite que `out` sea `p`.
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
 * Matriz 4×4 por columnas que hace lo mismo que `sandwichPoint` (la de rotación de siempre si
 * el rotor está normalizado; última casilla = |R|²).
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

/** ¿Coinciden componente a componente, con tolerancia relativa (como glMatrix)? */
export function equals(a: ReadonlyRotor, b: ReadonlyRotor, epsilon = EPSILON): boolean {
  for (let i = 0; i < 4; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** ¿Son exactamente iguales los cuatro números? */
export function exactEquals(a: ReadonlyRotor, b: ReadonlyRotor): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

/** Texto legible: "Rotor(s, e23, e31, e12)". */
export function str(a: ReadonlyRotor): string {
  return `Rotor(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]})`;
}
