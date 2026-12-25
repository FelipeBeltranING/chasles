// Módulo motor: movimientos rígidos (rotación + traslación) como motores de PGA.
//
// Orden de componentes (docs/API.md §3):
//   índice: 0  1    2    3    4    5    6    7
//   base:   s  e23  e31  e12  e01  e02  e03  e0123
//
// Truco de implementación: por dentro, un motor es un cuaternión dual M = p + q·I,
// con I = e0123 (I·I = 0):
//   p = (x, y, z, w) = (−e23, −e31, −e12, s)       parte que rota
//   q = (x, y, z, w) = ( e01,  e02,  e03, e0123)   parte que traslada (mezclada con la rotación)
// Así, el producto de motores es (p₁ + q₁I)(p₂ + q₂I) = p₁p₂ + (p₁q₂ + q₁p₂)·I.
import type {
  Line,
  Mat4Like,
  Motor,
  OutArray,
  Plane,
  Point,
  QuatLike,
  ReadonlyLine,
  ReadonlyMotor,
  ReadonlyPlane,
  ReadonlyPoint,
  ReadonlyRotor,
  ReadonlyTranslator,
  Rotor,
  Vec3Like,
} from './types.js';

/** Default tolerance of the checks (`isNormalized`, …), chosen for float32. */
export const EPSILON = 1e-6;

/** Identity motor (moves nothing): `1 + 0·e23 + … + 0·e0123`. */
export function create(): Motor {
  const out = new Float32Array(8) as Motor;
  out[0] = 1;
  return out;
}

/** New motor with the same components as `a`. */
export function clone(a: ReadonlyMotor): Motor {
  return new Float32Array(a) as Motor;
}

/** Copies `a` into `out` without allocating. */
export function copy(out: Motor, a: ReadonlyMotor): Motor {
  out.set(a);
  return out;
}

/** Writes the 8 components into `out`, in the order `s, e23, e31, e12, e01, e02, e03, e0123`. */
export function set(
  out: Motor,
  s: number,
  e23: number,
  e31: number,
  e12: number,
  e01: number,
  e02: number,
  e03: number,
  e0123: number,
): Motor {
  out[0] = s;
  out[1] = e23;
  out[2] = e31;
  out[3] = e12;
  out[4] = e01;
  out[5] = e02;
  out[6] = e03;
  out[7] = e0123;
  return out;
}

/** New motor from its 8 components, in the order of `set`. */
export function fromValues(
  s: number,
  e23: number,
  e31: number,
  e12: number,
  e01: number,
  e02: number,
  e03: number,
  e0123: number,
): Motor {
  return set(new Float32Array(8) as Motor, s, e23, e31, e12, e01, e02, e03, e0123);
}

/** Do they match component by component, with a relative tolerance (like glMatrix)? */
export function equals(a: ReadonlyMotor, b: ReadonlyMotor, epsilon = EPSILON): boolean {
  for (let i = 0; i < 8; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** Are the eight numbers exactly equal? */
export function exactEquals(a: ReadonlyMotor, b: ReadonlyMotor): boolean {
  for (let i = 0; i < 8; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Readable text: "Motor(s, e23, e31, e12 | e01, e02, e03, e0123)". */
export function str(a: ReadonlyMotor): string {
  return `Motor(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]} | ${a[4]}, ${a[5]}, ${a[6]}, ${a[7]})`;
}

/** Sets `out` to the identity. */
export function identity(out: Motor): Motor {
  return set(out, 1, 0, 0, 0, 0, 0, 0, 0);
}

/**
 * Rotation by `angle` radians about an axis through the origin. A positive angle follows the
 * right-hand rule (like three.js and glMatrix). `axis` must be a unit vector: it is not normalized
 * here, for speed.
 *
 * R = cos(θ/2) − sin(θ/2)·(ax·e23 + ay·e31 + az·e12); as a quaternion, (a·sin(θ/2), cos(θ/2)).
 */
export function fromAxisAngle(out: Motor, axis: Vec3Like, angle: number): Motor {
  const h = angle * 0.5;
  const sn = Math.sin(h);
  return set(out, Math.cos(h), -sn * axis[0], -sn * axis[1], -sn * axis[2], 0, 0, 0, 0);
}

/**
 * Translation by the vector `v`.
 *
 * T = 1 − ½·(vx·e01 + vy·e02 + vz·e03). It is exact: (e01)² = 0, so exp(·) stops at 1 + x.
 */
export function fromTranslation(out: Motor, v: Vec3Like): Motor {
  return set(out, 1, 0, 0, 0, -0.5 * v[0], -0.5 * v[1], -0.5 * v[2], 0);
}

/**
 * Rotates by the unit quaternion `q` = [x, y, z, w] first, then translates by `v` (like glMatrix's
 * `mat4.fromRotationTranslation`).
 *
 * M = T·R: rotating part = q; translating part = t·q with t = (−v/2, 0).
 */
export function fromRotationTranslation(out: Motor, q: QuatLike, v: Vec3Like): Motor {
  const qx = q[0];
  const qy = q[1];
  const qz = q[2];
  const qw = q[3];
  const tx = -0.5 * v[0];
  const ty = -0.5 * v[1];
  const tz = -0.5 * v[2];
  return set(
    out,
    qw,
    -qx,
    -qy,
    -qz,
    tx * qw + ty * qz - tz * qy, // x de t·q
    -tx * qz + ty * qw + tz * qx, // y de t·q
    tx * qy - ty * qx + tz * qw, // z de t·q
    -(tx * qx + ty * qy + tz * qz), // w de t·q
  );
}

/** Motor that only rotates: [r | 0, 0, 0, 0]. */
export function fromRotor(out: Motor, r: ReadonlyRotor): Motor {
  return set(out, r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, r[3] ?? 0, 0, 0, 0, 0);
}

/** Motor that only translates: [1, 0, 0, 0 | t, 0]. */
export function fromTranslator(out: Motor, t: ReadonlyTranslator): Motor {
  return set(out, 1, 0, 0, 0, t[0] ?? 0, t[1] ?? 0, t[2] ?? 0, 0);
}

/**
 * Composition of motors: `out = a·b`, which applies `b` first and then `a` (like matrices). `out`
 * may be the same array as `a` or `b`.
 *
 * As dual quaternions: rotating part = pa·pb; translating part = pa·qb + qa·pb.
 */
export function mul(out: Motor, a: ReadonlyMotor, b: ReadonlyMotor): Motor {
  // Se leen todas las entradas antes de escribir en `out` (por si out === a u out === b).
  const ax = -a[1];
  const ay = -a[2];
  const az = -a[3];
  const aw = a[0];
  const adx = a[4];
  const ady = a[5];
  const adz = a[6];
  const adw = a[7];
  const bx = -b[1];
  const by = -b[2];
  const bz = -b[3];
  const bw = b[0];
  const bdx = b[4];
  const bdy = b[5];
  const bdz = b[6];
  const bdw = b[7];

  // Parte que rota: pa·pb
  const px = aw * bx + ax * bw + ay * bz - az * by;
  const py = aw * by - ax * bz + ay * bw + az * bx;
  const pz = aw * bz + ax * by - ay * bx + az * bw;
  const pw = aw * bw - ax * bx - ay * by - az * bz;

  // Parte que traslada: pa·qb + qa·pb
  const qx =
    aw * bdx + ax * bdw + ay * bdz - az * bdy + (adw * bx + adx * bw + ady * bz - adz * by);
  const qy =
    aw * bdy - ax * bdz + ay * bdw + az * bdx + (adw * by - adx * bz + ady * bw + adz * bx);
  const qz =
    aw * bdz + ax * bdy - ay * bdx + az * bdw + (adw * bz + adx * by - ady * bx + adz * bw);
  const qw =
    aw * bdw - ax * bdx - ay * bdy - az * bdz + (adw * bw - adx * bx - ady * by - adz * bz);

  return set(out, pw, -px, -py, -pz, qx, qy, qz, qw);
}

/**
 * Reverse M̃: flips the sign of the 6 bivector components. If the motor is normalized, M̃ undoes
 * the motion (it is its inverse).
 */
export function reverse(out: Motor, a: ReadonlyMotor): Motor {
  return set(out, a[0], -a[1], -a[2], -a[3], -a[4], -a[5], -a[6], a[7]);
}

/**
 * Normalizes the motor: scales the rotating part to size 1 (|r| = 1) and removes from the
 * translating part the residue that is not a rigid motion (r·d = 0). It does not change how points
 * move. Fixes the drift that many `mul` in a row build up. A null motor gives NaN.
 *
 * r' = r/|r|,  d' = (d − k·r)/|r|  with k = (r·d)/|r|²
 */
export function normalize(out: Motor, a: ReadonlyMotor): Motor {
  const s = a[0];
  const e23 = a[1];
  const e31 = a[2];
  const e12 = a[3];
  const e01 = a[4];
  const e02 = a[5];
  const e03 = a[6];
  const e0123 = a[7];
  // Con r = (−e23, −e31, −e12, s) y d = (e01, e02, e03, e0123):
  const n2 = s * s + e23 * e23 + e31 * e31 + e12 * e12; // |r|²
  const rd = s * e0123 - e23 * e01 - e31 * e02 - e12 * e03; // r·d
  const inv = 1 / Math.sqrt(n2);
  const k = rd / n2;
  return set(
    out,
    s * inv,
    e23 * inv,
    e31 * inv,
    e12 * inv,
    (e01 + k * e23) * inv,
    (e02 + k * e31) * inv,
    (e03 + k * e12) * inv,
    (e0123 - k * s) * inv,
  );
}

/** Is it normalized? Checks |r|² = 1 and r·d = 0 within `epsilon`. */
export function isNormalized(a: ReadonlyMotor, epsilon = EPSILON): boolean {
  const n2 = a[0] * a[0] + a[1] * a[1] + a[2] * a[2] + a[3] * a[3];
  const rd = a[0] * a[7] - a[1] * a[4] - a[2] * a[5] - a[3] * a[6];
  // Escrito con <= para que un NaN dé false (cualquier comparación con NaN es false).
  return Math.abs(n2 - 1) <= epsilon && Math.abs(rd) <= epsilon;
}

/**
 * Inverse M⁻¹: undoes the motion, also for motors that are not normalized. With a normalized motor
 * it equals `reverse`. A null motor gives NaN.
 *
 * M⁻¹ = M̃ / (M·M̃), with M·M̃ = a + b·I (a = |r|², b = 2·r·d) and 1/(a + b·I) = 1/a − (b/a²)·I.
 */
export function invert(out: Motor, a: ReadonlyMotor): Motor {
  const s = a[0];
  const e23 = a[1];
  const e31 = a[2];
  const e12 = a[3];
  const e01 = a[4];
  const e02 = a[5];
  const e03 = a[6];
  const e0123 = a[7];
  const n2 = s * s + e23 * e23 + e31 * e31 + e12 * e12; // a = |r|²
  const rd = s * e0123 - e23 * e01 - e31 * e02 - e12 * e03; // r·d
  const u = 1 / n2;
  const v = (-2 * rd) / (n2 * n2);
  // M̃ = conj(r) + conj(d)·I, así que M⁻¹ = conj(r)·u + (conj(d)·u + conj(r)·v)·I.
  return set(
    out,
    s * u,
    -e23 * u,
    -e31 * u,
    -e12 * u,
    -e01 * u + e23 * v,
    -e02 * u + e31 * v,
    -e03 * u + e12 * v,
    e0123 * u + s * v,
  );
}

/** sin(t)/t, con serie de Taylor cerca de 0 para no dividir entre 0. */
function sinc(t: number): number {
  return t < 1e-3 ? 1 - (t * t) / 6 : Math.sin(t) / t;
}

/** (cos(t) − sin(t)/t)/t², con serie de Taylor cerca de 0. */
function cosc(t: number): number {
  return t < 1e-3 ? -1 / 3 + (t * t) / 30 : (Math.cos(t) - Math.sin(t) / t) / (t * t);
}

/**
 * Exponential: from a bivector (a scaled line, or a sum of a line and a translation) to a
 * normalized motor. `exp(−θ/2 · L)` rotates by θ about the line L; `exp(−½ · (t in e01, e02, e03))`
 * translates by t. It is exact at angle 0 too (pure translations).
 *
 * With B = u + v·I (u = (−B0, −B1, −B2), v = (B3, B4, B5)) and θ = |u|:
 *   exp(B) = (u·sinθ/θ, cos θ) + ((v·sinθ/θ + u·(u·v)·(cos θ − sinθ/θ)/θ²), −(u·v)·sinθ/θ)·I
 */
export function exp(out: Motor, b: ReadonlyLine): Motor {
  const ux = -b[0];
  const uy = -b[1];
  const uz = -b[2];
  const vx = b[3];
  const vy = b[4];
  const vz = b[5];
  const theta = Math.sqrt(ux * ux + uy * uy + uz * uz);
  const uv = ux * vx + uy * vy + uz * vz;
  const s = sinc(theta);
  const c2 = cosc(theta);
  return set(
    out,
    Math.cos(theta),
    -ux * s,
    -uy * s,
    -uz * s,
    vx * s + ux * uv * c2,
    vy * s + uy * uv * c2,
    vz * s + uz * uv * c2,
    -uv * s,
  );
}

/**
 * Logarithm: from a normalized motor to the bivector B with exp(B) = M. It is the inverse of `exp`.
 * Returns the principal branch: since M and −M are the same motion, it picks the shorter turn
 * (angle between 0 and π). Works at angle 0 (pure translation) and at angle π.
 */
export function log(out: Line, m: ReadonlyMotor): Line {
  // M y −M son el mismo movimiento: se usa el de escalar ≥ 0 (giro más corto).
  const sign = m[0] < 0 ? -1 : 1;
  const rx = -m[1] * sign;
  const ry = -m[2] * sign;
  const rz = -m[3] * sign;
  const rw = m[0] * sign;
  const dx = m[4] * sign;
  const dy = m[5] * sign;
  const dz = m[6] * sign;
  const dw = m[7] * sign;
  // Mismas fórmulas que exp, despejadas: r = (u·s, cos θ) y d = (v·s + u·(u·v)·c2, −(u·v)·s).
  const theta = Math.atan2(Math.sqrt(rx * rx + ry * ry + rz * rz), rw);
  const s = sinc(theta);
  const c2 = cosc(theta);
  const ux = rx / s;
  const uy = ry / s;
  const uz = rz / s;
  const k = (-dw / s) * c2; // (u·v)·c2
  out[0] = -ux;
  out[1] = -uy;
  out[2] = -uz;
  out[3] = (dx - ux * k) / s;
  out[4] = (dy - uy * k) / s;
  out[5] = (dz - uz * k) / s;
  return out;
}

// Memoria temporal privada, reservada una sola vez para no crear objetos en cada llamada.
const tmpMotor = /* @__PURE__ */ create();
const tmpLine = /* @__PURE__ */ new Float32Array(6) as Line;

/**
 * Screw interpolation (ScLERP) between two normalized motors: t = 0 gives `a`, t = 1 gives `b`, and
 * in between it follows the screw motion that takes `a` to `b`, at constant speed. Takes the short
 * way. `out` may be `a` or `b`.
 *
 * slerp(a, b, t) = a · exp(t · log(ã · b))
 */
export function slerp(out: Motor, a: ReadonlyMotor, b: ReadonlyMotor, t: number): Motor {
  mul(tmpMotor, reverse(tmpMotor, a), b); // el movimiento que falta para ir de a a b
  log(tmpLine, tmpMotor); // ...como eje + cuánto
  for (let i = 0; i < 6; i++) tmpLine[i] = (tmpLine[i] ?? 0) * t; // ...solo una fracción t
  exp(tmpMotor, tmpLine);
  return mul(out, a, tmpMotor);
}

/**
 * Linear interpolation, then normalization: cheaper than `slerp` (no sines or arctangents), with
 * the same start and end, but it does not move at constant speed. Takes the short way.
 */
export function nlerp(out: Motor, a: ReadonlyMotor, b: ReadonlyMotor, t: number): Motor {
  // Si las partes que rotan apuntan en sentidos opuestos, se usa −b (mismo movimiento, camino corto).
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const ta = 1 - t;
  const tb = dot < 0 ? -t : t;
  for (let i = 0; i < 8; i++) out[i] = ta * (a[i] ?? 0) + tb * (b[i] ?? 0);
  return normalize(out, out);
}

/**
 * Screw motion (Chasles' theorem): rotates by `angle` radians about the line `axis` and advances
 * `distance` along it. `axis` must be normalized (unit direction): [direction | moment], with
 * moment = p × direction for a point p on the line.
 *
 * M = exp(−θ/2 · L + d/2 · L·I), with L·I = [0, 0, 0, −L0, −L1, −L2].
 */
export function fromScrew(out: Motor, axis: ReadonlyLine, angle: number, distance: number): Motor {
  const h = -0.5 * angle;
  const e = 0.5 * distance;
  tmpLine[0] = h * axis[0];
  tmpLine[1] = h * axis[1];
  tmpLine[2] = h * axis[2];
  tmpLine[3] = h * axis[3] - e * axis[0];
  tmpLine[4] = h * axis[4] - e * axis[1];
  tmpLine[5] = h * axis[5] - e * axis[2];
  return exp(out, tmpLine);
}

/**
 * The opposite of `fromScrew`: breaks a normalized motor into its screw. Writes the axis line
 * (normalized) into `outAxis` and [angle, distance] into `outParams`, with the angle between 0 and
 * π. A pure translation gives angle 0 and an axis through the origin in the direction of travel;
 * the identity gives angle 0, distance 0 and a null line.
 */
export function getScrew(outAxis: Line, outParams: OutArray, m: ReadonlyMotor): Line {
  log(tmpLine, m); // B = −θ/2 · L + d/2 · L·I
  const bx = tmpLine[0] ?? 0;
  const by = tmpLine[1] ?? 0;
  const bz = tmpLine[2] ?? 0;
  const ix = tmpLine[3] ?? 0;
  const iy = tmpLine[4] ?? 0;
  const iz = tmpLine[5] ?? 0;
  const half = Math.sqrt(bx * bx + by * by + bz * bz); // θ/2
  if (half > 1e-7) {
    // Hay giro: dirección del eje = −(parte euclidiana)/(θ/2); el avance sale de la parte ideal.
    const lx = -bx / half;
    const ly = -by / half;
    const lz = -bz / half;
    const d = -2 * (ix * lx + iy * ly + iz * lz);
    outAxis[0] = lx;
    outAxis[1] = ly;
    outAxis[2] = lz;
    outAxis[3] = -(ix + 0.5 * d * lx) / half;
    outAxis[4] = -(iy + 0.5 * d * ly) / half;
    outAxis[5] = -(iz + 0.5 * d * lz) / half;
    outParams[0] = 2 * half;
    outParams[1] = d;
    return outAxis;
  }
  // Sin giro: traslación pura (o identidad). El eje pasa por el origen en la dirección del avance.
  const halfD = Math.sqrt(ix * ix + iy * iy + iz * iz); // d/2
  const k = halfD > 1e-7 ? -1 / halfD : 0;
  outAxis[0] = ix * k;
  outAxis[1] = iy * k;
  outAxis[2] = iz * k;
  outAxis[3] = 0;
  outAxis[4] = 0;
  outAxis[5] = 0;
  outParams[0] = 0;
  outParams[1] = 2 * halfD;
  return outAxis;
}

/**
 * Resultado de `sandwichCore`. Es siempre el mismo Float64Array: así el núcleo solo escribe en
 * un tipo de array y V8 lo mantiene optimizado. Si escribiera directamente en el `out` de cada
 * función pública (Float32Array, arrays normales, con desplazamiento...), en cuanto una
 * aplicación usa varias de ellas el núcleo se vuelve polimórfico y todo va varias veces más lento
 * (medido: mover un punto pasaba de ~40 a ~100 ns).
 */
const core = new Float64Array(3);

/**
 * Núcleo privado del sándwich M·P·M̃ para el punto homogéneo (x, y, z, w).
 * Deja en `core` x', y', z' sin dividir y devuelve n = |r|² (1 si M está normalizado); el w' del
 * sándwich es n·w, así que el punto euclidiano es core / n. Es el sándwich exacto también para
 * motores sin normalizar.
 */
function sandwichCore(m: ReadonlyMotor, x: number, y: number, z: number, w: number): number {
  // Mitad que rota (cuaternión r) y mitad que traslada (cuaternión d) del motor.
  const rx = -m[1];
  const ry = -m[2];
  const rz = -m[3];
  const rw = m[0];
  const dx = m[4];
  const dy = m[5];
  const dz = m[6];
  const dw = m[7];

  // Giro de v = (x, y, z): (rw² − |r|²)·v + 2(r·v)·r + 2rw·(r × v). Da n·R(v).
  const k = rw * rw - rx * rx - ry * ry - rz * rz;
  const rv2 = 2 * (rx * x + ry * y + rz * z);
  const cx = ry * z - rz * y;
  const cy = rz * x - rx * z;
  const cz = rx * y - ry * x;

  // Traslación multiplicada por n: t = −2·vec(d·conj(r)). Las direcciones (w = 0) solo giran.
  const tx = -2 * (dx * rw - dw * rx + dz * ry - dy * rz);
  const ty = -2 * (dy * rw - dw * ry + dx * rz - dz * rx);
  const tz = -2 * (dz * rw - dw * rz + dy * rx - dx * ry);

  core[0] = k * x + rv2 * rx + 2 * rw * cx + w * tx;
  core[1] = k * y + rv2 * ry + 2 * rw * cy + w * ty;
  core[2] = k * z + rv2 * rz + 2 * rw * cz + w * tz;
  return rw * rw + rx * rx + ry * ry + rz * rz;
}

/**
 * Sandwich product M·P·M̃: applies the motor to the point `p` = [x, y, z, w]. Points (w = 1) rotate
 * and translate; directions (w = 0) only rotate. With a motor that is not normalized the result is
 * scaled by n = |r|², exactly like the sandwich.
 */
export function sandwichPoint(out: Point, m: ReadonlyMotor, p: ReadonlyPoint): Point {
  // La misma cuenta que `sandwichCore`, escrita aquí por ser de las más usadas (como sandwichVec3).
  const rx = -m[1];
  const ry = -m[2];
  const rz = -m[3];
  const rw = m[0];
  const dx = m[4];
  const dy = m[5];
  const dz = m[6];
  const dw = m[7];
  const x = p[0];
  const y = p[1];
  const z = p[2];
  const w = p[3];
  const k = rw * rw - rx * rx - ry * ry - rz * rz;
  const rv2 = 2 * (rx * x + ry * y + rz * z);
  const cx = ry * z - rz * y;
  const cy = rz * x - rx * z;
  const cz = rx * y - ry * x;
  out[0] = k * x + rv2 * rx + 2 * rw * cx - 2 * w * (dx * rw - dw * rx + dz * ry - dy * rz);
  out[1] = k * y + rv2 * ry + 2 * rw * cy - 2 * w * (dy * rw - dw * ry + dx * rz - dz * rx);
  out[2] = k * z + rv2 * rz + 2 * rw * cz - 2 * w * (dz * rw - dw * rz + dy * rx - dx * ry);
  out[3] = (rw * rw + rx * rx + ry * ry + rz * rz) * w;
  return out;
}

/** Applies the motor to the Euclidean point `v` = [x, y, z] and writes [x', y', z'] into `out`. */
export function sandwichVec3<T extends OutArray>(out: T, m: ReadonlyMotor, v: Vec3Like): T {
  // La misma cuenta que `sandwichCore` con w = 1, escrita aquí porque es la operación más usada:
  // sin el paso por `core` tarda bastante menos (ver docs/BENCHMARKS.md).
  const rx = -m[1];
  const ry = -m[2];
  const rz = -m[3];
  const rw = m[0];
  const dx = m[4];
  const dy = m[5];
  const dz = m[6];
  const dw = m[7];
  const x = v[0];
  const y = v[1];
  const z = v[2];
  const k = rw * rw - rx * rx - ry * ry - rz * rz;
  const rv2 = 2 * (rx * x + ry * y + rz * z);
  const cx = ry * z - rz * y;
  const cy = rz * x - rx * z;
  const cz = rx * y - ry * x;
  const s = 1 / (rw * rw + rx * rx + ry * ry + rz * rz);
  out[0] = (k * x + rv2 * rx + 2 * rw * cx - 2 * (dx * rw - dw * rx + dz * ry - dy * rz)) * s;
  out[1] = (k * y + rv2 * ry + 2 * rw * cy - 2 * (dy * rw - dw * ry + dx * rz - dz * rx)) * s;
  out[2] = (k * z + rv2 * rz + 2 * rw * cz - 2 * (dz * rw - dw * rz + dy * rx - dx * ry)) * s;
  return out;
}

/**
 * Column-major 4×4 matrix (like three.js, glMatrix and WebGL) that does the same as
 * `sandwichPoint`. With a normalized motor it is the usual rigid matrix (last entry = 1).
 */
export function toMat4<T extends OutArray>(out: T, m: ReadonlyMotor): T {
  const x = -m[1];
  const y = -m[2];
  const z = -m[3];
  const w = m[0];
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const ww = w * w;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;

  // Columna 0, 1 y 2: el giro (cuaternión → matriz de rotación, sin suponer |r| = 1).
  out[0] = ww + xx - yy - zz;
  out[1] = 2 * (xy + wz);
  out[2] = 2 * (xz - wy);
  out[3] = 0;
  out[4] = 2 * (xy - wz);
  out[5] = ww - xx + yy - zz;
  out[6] = 2 * (yz + wx);
  out[7] = 0;
  out[8] = 2 * (xz + wy);
  out[9] = 2 * (yz - wx);
  out[10] = ww - xx - yy + zz;
  out[11] = 0;
  // Columna 3: la traslación es lo que le pasa al origen (0, 0, 0, 1).
  out[15] = sandwichCore(m, 0, 0, 0, 1);
  out[12] = core[0];
  out[13] = core[1];
  out[14] = core[2];
  return out;
}

const tmpVec: number[] = [0, 0, 0]; // en doble precisión: es un paso intermedio

/**
 * Rotates the direction `v` = [x, y, z] without translating it (for directions and normals), like
 * `sandwichPoint` with w = 0. Divides by |r|², so the motor need not be normalized.
 */
export function sandwichDirection<T extends OutArray>(out: T, m: ReadonlyMotor, v: Vec3Like): T {
  const s = 1 / sandwichCore(m, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, 0);
  out[0] = core[0] * s;
  out[1] = core[1] * s;
  out[2] = core[2] * s;
  return out;
}

/**
 * Sandwich product M·L·M̃: applies the (normalized) motor to the line `l` = [d | m]. If the motor
 * is x ↦ R·x + t, it gives d' = R·d and m' = R·m + t × d'. `out` may be `l`.
 */
export function sandwichLine(out: Line, m: ReadonlyMotor, l: ReadonlyLine): Line {
  const dx = l[0] ?? 0;
  const dy = l[1] ?? 0;
  const dz = l[2] ?? 0;
  const mx = l[3] ?? 0;
  const my = l[4] ?? 0;
  const mz = l[5] ?? 0;
  const s = 1 / sandwichCore(m, 0, 0, 0, 1); // t: a dónde va el origen
  const tx = core[0] * s;
  const ty = core[1] * s;
  const tz = core[2] * s;
  sandwichCore(m, dx, dy, dz, 0);
  const ex = core[0];
  const ey = core[1];
  const ez = core[2];
  sandwichCore(m, mx, my, mz, 0);
  out[0] = ex;
  out[1] = ey;
  out[2] = ez;
  out[3] = core[0] + ty * ez - tz * ey;
  out[4] = core[1] + tz * ex - tx * ez;
  out[5] = core[2] + tx * ey - ty * ex;
  return out;
}

/**
 * Sandwich product M·p·M̃: applies the (normalized) motor to the plane `p` = [n, δ]. If the motor
 * is x ↦ R·x + t, it gives n' = R·n and δ' = δ − n'·t. `out` may be `p`.
 */
export function sandwichPlane(out: Plane, m: ReadonlyMotor, p: ReadonlyPlane): Plane {
  const a = p[0] ?? 0;
  const b = p[1] ?? 0;
  const c = p[2] ?? 0;
  const delta = p[3] ?? 0;
  const s = 1 / sandwichCore(m, 0, 0, 0, 1);
  const tx = core[0] * s;
  const ty = core[1] * s;
  const tz = core[2] * s;
  sandwichCore(m, a, b, c, 0);
  out[0] = core[0];
  out[1] = core[1];
  out[2] = core[2];
  out[3] = delta - (core[0] * tx + core[1] * ty + core[2] * tz);
  return out;
}

/** The rotating part of the motor: its first 4 numbers. If M = T·R, it is R. */
export function getRotor(out: Rotor, m: ReadonlyMotor): Rotor {
  out[0] = m[0];
  out[1] = m[1];
  out[2] = m[2];
  out[3] = m[3];
  return out;
}

/**
 * The motor's translation: where it takes the origin. If M = T(v)·R, it is v (the one of
 * `fromRotationTranslation`). Divides by |r|², so the motor need not be normalized.
 */
export function getTranslation<T extends OutArray>(out: T, m: ReadonlyMotor): T {
  const s = 1 / sandwichCore(m, 0, 0, 0, 1);
  out[0] = core[0] * s;
  out[1] = core[1] * s;
  out[2] = core[2] * s;
  return out;
}

/**
 * Square root: the motor that, applied twice, gives `m` ("halfway"; the same as `slerp(identity, m,
 * 0.5)`, but without sines or arctangents). Principal branch, like `log`.
 *
 * √M = normalize(1 + M) (3D PGA Cheat Sheet, "square root"). It holds for any normalized motor,
 * screws included: if M = exp(B), 1 + M = √M·(2cos a − 2b·sin a·I) is √M times a dual number, and
 * `normalize` removes exactly that factor. `out` may be `m`.
 */
export function sqrt(out: Motor, m: ReadonlyMotor): Motor {
  const sign = m[0] < 0 ? -1 : 1; // M y −M son el mismo movimiento: rama principal
  set(
    out,
    1 + sign * m[0],
    sign * m[1],
    sign * m[2],
    sign * m[3],
    sign * m[4],
    sign * m[5],
    sign * m[6],
    sign * m[7],
  );
  return normalize(out, out);
}

// Motor que lleva un elemento a otro (docs/API.md §4.2): √(b/a) = normalize(1 + b a⁻¹). Con el
// factor |a||b| en lugar del 1, a y b no tienen que estar normalizados (aquí se divide todo entre
// |a||b|, para que quepa en Float32 sea cual sea el tamaño de a y b).

/** Por debajo de 1 + cos θ = 1,5e-6 (a menos de 0,1° de la orientación opuesta) se da media vuelta antes. */
const OPPOSITE = 1.5e-6;

const tmpHalfTurn = /* @__PURE__ */ create();

/**
 * `tmpHalfTurn` = media vuelta alrededor de una recta perpendicular a u que pasa por P/|u|²
 * (−L, con L la recta normalizada).
 */
function setHalfTurn(ux: number, uy: number, uz: number, px: number, py: number, pz: number): void {
  // v = u × x, o u × y si u se parece más al eje x (así |v| nunca es pequeño).
  let vx = 0;
  let vy = uz;
  let vz = -uy;
  if (ux * ux > uy * uy + uz * uz) {
    vx = -uz;
    vy = 0;
    vz = ux;
  }
  const inv = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz);
  vx *= inv;
  vy *= inv;
  vz *= inv;
  const k = 1 / (ux * ux + uy * uy + uz * uz);
  set(
    tmpHalfTurn,
    0,
    -vx,
    -vy,
    -vz,
    (pz * vy - py * vz) * k,
    (px * vz - pz * vx) * k,
    (py * vx - px * vy) * k,
    0,
  );
}

/** Compone la corrección que hay en `out` con `tmpHalfTurn`, y deja s ≥ 0. */
function afterHalfTurn(out: Motor): Motor {
  mul(out, out, tmpHalfTurn);
  if (out[0] < 0) for (let i = 0; i < 8; i++) out[i] = -(out[i] ?? 0);
  return out;
}

/**
 * The translation that takes the point `a` to the point `b`: `sandwichPoint(M, a)` is `b`. The
 * points may have any weight other than 0 (not directions).
 */
export function betweenPoints(out: Motor, a: ReadonlyPoint, b: ReadonlyPoint): Motor {
  const ia = 1 / a[3];
  const ib = 1 / b[3];
  return set(
    out,
    1,
    0,
    0,
    0,
    -0.5 * (b[0] * ib - a[0] * ia),
    -0.5 * (b[1] * ib - a[1] * ia),
    -0.5 * (b[2] * ib - a[2] * ia),
    0,
  );
}

/**
 * The simplest motion that takes the line `a` onto the line `b`, direction included:
 * `sandwichLine(M, a)` is `b`. It is the screw about their common perpendicular: it turns by the
 * angle between the directions and slides by the distance between the lines. For parallel lines with the same
 * direction, it is the translation perpendicular to them. The result is normalized, with `s ≥ 0`.
 *
 * The lines need not be normalized (`a` keeps its own length), but they must be real lines
 * (direction · moment = 0). For opposite directions there is no single answer. Within 0.1° of that,
 * it makes a half turn about some perpendicular of `a` and then whatever is left to reach `b`: it
 * still arrives at `b`, but the motion jumps when crossing that margin.
 */
export function betweenLines(out: Motor, a: ReadonlyLine, b: ReadonlyLine): Motor {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const amx = a[3];
  const amy = a[4];
  const amz = a[5];
  const bx = b[0];
  const by = b[1];
  const bz = b[2];
  const bmx = b[3];
  const bmy = b[4];
  const bmz = b[5];
  const n = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz));
  const c = ax * bx + ay * by + az * bz;
  const flip = n + c < OPPOSITE * n;
  const s = (flip ? -1 : 1) / n; // con media vuelta, queda por recorrer de −a a b
  set(
    out,
    1 + s * c,
    s * (by * az - bz * ay),
    s * (bz * ax - bx * az),
    s * (bx * ay - by * ax),
    s * (by * amz - bz * amy + bmy * az - bmz * ay),
    s * (bz * amx - bx * amz + bmz * ax - bmx * az),
    s * (bx * amy - by * amx + bmx * ay - bmy * ax),
    -s * (bx * amx + by * amy + bz * amz + bmx * ax + bmy * ay + bmz * az),
  );
  normalize(out, out);
  if (!flip) return out;
  // Punto de a más cercano al origen: u × m / |u|².
  setHalfTurn(ax, ay, az, ay * amz - az * amy, az * amx - ax * amz, ax * amy - ay * amx);
  return afterHalfTurn(out);
}

/**
 * The simplest motion that takes the plane `a` onto the plane `b`, orientation included:
 * `sandwichPlane(M, a)` is `b`. For planes that intersect it is the rotation about their common
 * line by the angle between the normals; for parallel planes with the same orientation, the
 * translation along the normal. The result is normalized, with `s ≥ 0`.
 *
 * The planes need not be normalized (`a` keeps its own length). For opposite orientations there is
 * no single answer. Within 0.1° of that, it makes a half turn about some line of `a` and then
 * whatever is left to reach `b`: it still arrives at `b`, but the motion jumps when crossing that
 * margin.
 */
export function betweenPlanes(out: Motor, a: ReadonlyPlane, b: ReadonlyPlane): Motor {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const ad = a[3];
  const bx = b[0];
  const by = b[1];
  const bz = b[2];
  const bd = b[3];
  const n = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz));
  const c = ax * bx + ay * by + az * bz;
  const flip = n + c < OPPOSITE * n;
  const s = (flip ? -1 : 1) / n; // con media vuelta, queda por recorrer de −a a b
  set(
    out,
    1 + s * c,
    s * (by * az - bz * ay),
    s * (bz * ax - bx * az),
    s * (bx * ay - by * ax),
    s * (bd * ax - ad * bx),
    s * (bd * ay - ad * by),
    s * (bd * az - ad * bz),
    0,
  );
  normalize(out, out);
  if (!flip) return out;
  // Punto de a más cercano al origen: −δ n / |n|².
  setHalfTurn(ax, ay, az, -ad * ax, -ad * ay, -ad * az);
  return afterHalfTurn(out);
}

/**
 * Splits the motor into a quaternion [x, y, z, w] (the rotation, applied first) and a translation
 * vector (the opposite of `fromRotationTranslation`). The quaternion comes out as the motor is:
 * unit if the motor is normalized. The translation divides by |r|².
 */
export function toRotationTranslation(outQ: OutArray, outV: OutArray, m: ReadonlyMotor): void {
  const s = 1 / sandwichCore(m, 0, 0, 0, 1);
  outV[0] = core[0] * s;
  outV[1] = core[1] * s;
  outV[2] = core[2] * s;
  outQ[0] = -m[1];
  outQ[1] = -m[2];
  outQ[2] = -m[3];
  outQ[3] = m[0];
}

const tmpMat: number[] = new Array(16).fill(0);

/**
 * Row-major 3×4 matrix, 12 numbers [row 0 | row 1 | row 2] with each row [R_i0, R_i1, R_i2, t_i]:
 * the rigid `mat4` without its last row, which is always [0, 0, 0, 1]. It is the compact format for
 * drawing many instances (it fits in 3 vec4). Divides by |r|², so it gives the rigid matrix also
 * for a motor that is not normalized.
 */
export function toMat3x4<T extends OutArray>(out: T, m: ReadonlyMotor): T {
  toMat4(tmpMat, m);
  const inv = 1 / (tmpMat[15] ?? 1);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      out[row * 4 + col] = (tmpMat[col * 4 + row] ?? 0) * inv;
    }
  }
  return out;
}

/**
 * Motor from a column-major 4×4 matrix (three.js, glMatrix, WebGL). Assumes a rigid matrix:
 * rotation + translation, no scale or shear, and last row [0, 0, 0, 1]; it does not check.
 *
 * The quaternion comes from Shepperd's method, like three.js's `Quaternion.setFromRotationMatrix`
 * and glMatrix's `mat4.getRotation`: depending on the diagonal, it picks the formula that does not
 * divide by a small number (so it also works for rotations close to 180°).
 */
export function fromMat4(out: Motor, mat: Mat4Like): Motor {
  const m00 = mat[0] ?? 0;
  const m10 = mat[1] ?? 0;
  const m20 = mat[2] ?? 0;
  const m01 = mat[4] ?? 0;
  const m11 = mat[5] ?? 0;
  const m21 = mat[6] ?? 0;
  const m02 = mat[8] ?? 0;
  const m12 = mat[9] ?? 0;
  const m22 = mat[10] ?? 0;
  const trace = m00 + m11 + m22;
  let x: number;
  let y: number;
  let z: number;
  let w: number;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  tmpVec[0] = mat[12] ?? 0;
  tmpVec[1] = mat[13] ?? 0;
  tmpVec[2] = mat[14] ?? 0;
  return fromRotationTranslation(out, [x, y, z, w], tmpVec);
}
