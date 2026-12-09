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

/** Tolerancia por defecto de las comprobaciones (`isNormalized`, …), pensada para float32. */
export const EPSILON = 1e-6;

/** Motor identidad (no mueve nada): `1 + 0·e23 + … + 0·e0123`. */
export function create(): Motor {
  const out = new Float32Array(8) as Motor;
  out[0] = 1;
  return out;
}

/** Motor nuevo con los mismos componentes que `a`. */
export function clone(a: ReadonlyMotor): Motor {
  return new Float32Array(a) as Motor;
}

/** Copia `a` en `out` sin reservar memoria. */
export function copy(out: Motor, a: ReadonlyMotor): Motor {
  out.set(a);
  return out;
}

/** Escribe los 8 componentes en `out`, en el orden `s, e23, e31, e12, e01, e02, e03, e0123`. */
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

/** Motor nuevo a partir de sus 8 componentes, en el orden de `set`. */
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

/** ¿Coinciden componente a componente, con tolerancia relativa (como glMatrix)? */
export function equals(a: ReadonlyMotor, b: ReadonlyMotor, epsilon = EPSILON): boolean {
  for (let i = 0; i < 8; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** ¿Son exactamente iguales los ocho números? */
export function exactEquals(a: ReadonlyMotor, b: ReadonlyMotor): boolean {
  for (let i = 0; i < 8; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Texto legible: "Motor(s, e23, e31, e12 | e01, e02, e03, e0123)". */
export function str(a: ReadonlyMotor): string {
  return `Motor(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]} | ${a[4]}, ${a[5]}, ${a[6]}, ${a[7]})`;
}

/** Pone `out` a la identidad. */
export function identity(out: Motor): Motor {
  return set(out, 1, 0, 0, 0, 0, 0, 0, 0);
}

/**
 * Rotación de `angle` radianes alrededor de un eje que pasa por el origen.
 * El ángulo positivo sigue la regla de la mano derecha (como three.js y glMatrix).
 * `axis` debe ser unitario: no se normaliza aquí, por velocidad.
 *
 * R = cos(θ/2) − sin(θ/2)·(ax·e23 + ay·e31 + az·e12); en cuaternión, (a·sin(θ/2), cos(θ/2)).
 */
export function fromAxisAngle(out: Motor, axis: Vec3Like, angle: number): Motor {
  const h = angle * 0.5;
  const sn = Math.sin(h);
  return set(out, Math.cos(h), -sn * axis[0], -sn * axis[1], -sn * axis[2], 0, 0, 0, 0);
}

/**
 * Traslación por el vector `v`.
 *
 * T = 1 − ½·(vx·e01 + vy·e02 + vz·e03). Es exacta: (e01)² = 0, así que exp(·) se corta en 1 + x.
 */
export function fromTranslation(out: Motor, v: Vec3Like): Motor {
  return set(out, 1, 0, 0, 0, -0.5 * v[0], -0.5 * v[1], -0.5 * v[2], 0);
}

/**
 * Primero rota con el cuaternión unitario `q` = [x, y, z, w] y luego traslada por `v`
 * (como `mat4.fromRotationTranslation` de glMatrix).
 *
 * M = T·R: parte que rota = q; parte que traslada = t·q con t = (−v/2, 0).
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

/** Motor que solo gira: [r | 0, 0, 0, 0]. */
export function fromRotor(out: Motor, r: ReadonlyRotor): Motor {
  return set(out, r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, r[3] ?? 0, 0, 0, 0, 0);
}

/** Motor que solo traslada: [1, 0, 0, 0 | t, 0]. */
export function fromTranslator(out: Motor, t: ReadonlyTranslator): Motor {
  return set(out, 1, 0, 0, 0, t[0] ?? 0, t[1] ?? 0, t[2] ?? 0, 0);
}

/**
 * Composición de motores: `out = a·b`, que aplica primero `b` y luego `a` (como las matrices).
 * Admite que `out` sea el mismo array que `a` o que `b`.
 *
 * Como cuaterniones duales: parte que rota = pa·pb; parte que traslada = pa·qb + qa·pb.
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
 * Reverso M̃: cambia el signo de las 6 componentes bivectoriales.
 * Si el motor está normalizado, M̃ deshace el movimiento (es su inverso).
 */
export function reverse(out: Motor, a: ReadonlyMotor): Motor {
  return set(out, a[0], -a[1], -a[2], -a[3], -a[4], -a[5], -a[6], a[7]);
}

/**
 * Normaliza el motor: deja la parte que rota con tamaño 1 (|r| = 1) y quita de la parte que
 * traslada el residuo que no es un movimiento rígido (r·d = 0). No cambia cómo mueve los puntos.
 * Corrige la deriva que acumulan muchos `mul` seguidos. Con un motor nulo da NaN.
 *
 * r' = r/|r|,  d' = (d − k·r)/|r|  con k = (r·d)/|r|²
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

/** ¿Está normalizado? Comprueba |r|² = 1 y r·d = 0 con tolerancia `epsilon`. */
export function isNormalized(a: ReadonlyMotor, epsilon = EPSILON): boolean {
  const n2 = a[0] * a[0] + a[1] * a[1] + a[2] * a[2] + a[3] * a[3];
  const rd = a[0] * a[7] - a[1] * a[4] - a[2] * a[5] - a[3] * a[6];
  // Escrito con <= para que un NaN dé false (cualquier comparación con NaN es false).
  return Math.abs(n2 - 1) <= epsilon && Math.abs(rd) <= epsilon;
}

/**
 * Inverso M⁻¹: deshace el movimiento, también con motores sin normalizar.
 * Con un motor normalizado coincide con `reverse`. Con un motor nulo da NaN.
 *
 * M⁻¹ = M̃ / (M·M̃), con M·M̃ = a + b·I (a = |r|², b = 2·r·d) y 1/(a + b·I) = 1/a − (b/a²)·I.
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
 * Exponencial: de un bivector (una recta escalada, o una suma de recta y traslación) a un motor
 * normalizado. `exp(−θ/2 · L)` gira θ alrededor de la recta L; `exp(−½ · (t en e01, e02, e03))`
 * traslada por t. Es exacta también para ángulos 0 (traslaciones puras).
 *
 * Con B = u + v·I (u = (−B0, −B1, −B2), v = (B3, B4, B5)) y θ = |u|:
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
 * Logaritmo: de un motor normalizado al bivector B con exp(B) = M. Es la inversa de `exp`.
 * Devuelve la rama principal: como M y −M son el mismo movimiento, elige el giro más corto
 * (ángulo entre 0 y π). Funciona en ángulo 0 (traslación pura) y en ángulo π.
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
 * Interpolación helicoidal (ScLERP) entre dos motores normalizados: con t = 0 da `a`, con t = 1
 * da `b`, y en medio sigue el movimiento de tornillo que lleva de `a` a `b` a velocidad constante.
 * Toma el camino corto. Admite que `out` sea `a` o `b`.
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
 * Interpolación lineal y normalización: más barata que `slerp` (sin senos ni arcotangentes) y
 * con el mismo inicio y fin, pero no avanza a velocidad constante. Toma el camino corto.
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
 * Movimiento de tornillo (teorema de Chasles): gira `angle` radianes alrededor de la recta `axis`
 * y avanza `distance` a lo largo de ella. `axis` debe estar normalizada (dirección unitaria):
 * [dirección | momento], con momento = p × dirección para un punto p de la recta.
 *
 * M = exp(−θ/2 · L + d/2 · L·I), con L·I = [0, 0, 0, −L0, −L1, −L2].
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
 * Lo contrario de `fromScrew`: descompone un motor normalizado en su tornillo. Escribe la recta
 * del eje (normalizada) en `outAxis` y [ángulo, distancia] en `outParams`, con el ángulo entre
 * 0 y π. Una traslación pura da ángulo 0 y un eje por el origen en la dirección del avance; la
 * identidad da ángulo 0, distancia 0 y una recta nula.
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
 * Producto sándwich M·P·M̃: aplica el motor al punto `p` = [x, y, z, w].
 * Los puntos (w = 1) giran y se trasladan; las direcciones (w = 0) solo giran.
 * Con un motor sin normalizar el resultado sale escalado por n = |r|², igual que el sándwich.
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

/** Aplica el motor al punto euclidiano `v` = [x, y, z] y escribe [x', y', z'] en `out`. */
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
 * Matriz 4×4 por columnas (como three.js, glMatrix y WebGL) que hace lo mismo que `sandwichPoint`.
 * Con un motor normalizado es la matriz rígida habitual (última casilla = 1).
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
 * Gira la dirección `v` = [x, y, z] sin trasladarla (para direcciones y normales), como
 * `sandwichPoint` con w = 0. Divide entre |r|², así que no hace falta motor normalizado.
 */
export function sandwichDirection<T extends OutArray>(out: T, m: ReadonlyMotor, v: Vec3Like): T {
  const s = 1 / sandwichCore(m, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, 0);
  out[0] = core[0] * s;
  out[1] = core[1] * s;
  out[2] = core[2] * s;
  return out;
}

/**
 * Producto sándwich M·L·M̃: aplica el motor (normalizado) a la recta `l` = [d | m]. Si el motor
 * es x ↦ R·x + t, da d' = R·d y m' = R·m + t × d'. Admite que `out` sea `l`.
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
 * Producto sándwich M·p·M̃: aplica el motor (normalizado) al plano `p` = [n, δ]. Si el motor es
 * x ↦ R·x + t, da n' = R·n y δ' = δ − n'·t. Admite que `out` sea `p`.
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

/** Parte que gira del motor: sus 4 primeros números. Si M = T·R, es R. */
export function getRotor(out: Rotor, m: ReadonlyMotor): Rotor {
  out[0] = m[0];
  out[1] = m[1];
  out[2] = m[2];
  out[3] = m[3];
  return out;
}

/**
 * Traslación del motor: a dónde lleva el origen. Si M = T(v)·R, es v (la de
 * `fromRotationTranslation`). Divide entre |r|², así que no hace falta motor normalizado.
 */
export function getTranslation<T extends OutArray>(out: T, m: ReadonlyMotor): T {
  const s = 1 / sandwichCore(m, 0, 0, 0, 1);
  out[0] = core[0] * s;
  out[1] = core[1] * s;
  out[2] = core[2] * s;
  return out;
}

/**
 * Raíz cuadrada: el motor que, aplicado dos veces, da `m` (el "medio camino"; igual que
 * `slerp(identidad, m, 0.5)`, pero sin senos ni arcotangentes). Rama principal, como `log`.
 *
 * √M = normalize(1 + M) (3D PGA Cheat Sheet, "square root"). Vale para cualquier motor
 * normalizado, también tornillos: si M = exp(B), 1 + M = √M·(2cos a − 2b·sin a·I) es √M por un
 * número dual, y `normalize` quita justo ese factor. Admite que `out` sea `m`.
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

/**
 * Separa el motor en cuaternión [x, y, z, w] (el giro, que se aplica primero) y vector de
 * traslación (lo contrario de `fromRotationTranslation`). El cuaternión sale como esté el motor:
 * unitario si el motor está normalizado. La traslación divide entre |r|².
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
 * Matriz 3×4 por filas, 12 números [fila 0 | fila 1 | fila 2] con cada fila [R_i0, R_i1, R_i2, t_i]:
 * la `mat4` rígida sin su última fila, que siempre es [0, 0, 0, 1]. Es el formato compacto para
 * dibujar muchas instancias (cabe en 3 vec4). Divide entre |r|², así que da la matriz rígida
 * también con un motor sin normalizar.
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
 * Motor a partir de una matriz 4×4 por columnas (three.js, glMatrix, WebGL). Supone una matriz
 * rígida: giro + traslación, sin escala ni cizalla, y última fila [0, 0, 0, 1]; no lo comprueba.
 *
 * El cuaternión sale por el método de Shepperd, como `Quaternion.setFromRotationMatrix` de
 * three.js y `mat4.getRotation` de glMatrix: según la diagonal, elige la fórmula que no divide
 * entre un número pequeño (así funciona también con giros cercanos a 180°).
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
