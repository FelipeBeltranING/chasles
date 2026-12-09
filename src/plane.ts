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

/** Tolerancia por defecto de `equals`. */
export const EPSILON = 1e-6;

/** Vector nulo [0, 0, 0, 0]. No es un plano: rellénalo. */
export function create(): Plane {
  return new Float32Array(4) as Plane;
}

/** Copia nueva de `a`. */
export function clone(a: ReadonlyPlane): Plane {
  return new Float32Array(a) as Plane;
}

/** Copia `a` en `out`. */
export function copy(out: Plane, a: ReadonlyPlane): Plane {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0);
}

/** Plano nuevo ax + by + cz + d = 0. */
export function fromValues(a: number, b: number, c: number, d: number): Plane {
  return set(new Float32Array(4) as Plane, a, b, c, d);
}

/** Escribe [a, b, c, d] en `out`. */
export function set(out: Plane, a: number, b: number, c: number, d: number): Plane {
  out[0] = a;
  out[1] = b;
  out[2] = c;
  out[3] = d;
  return out;
}

/** Plano con normal `n` que pasa por el punto `p`: [n, −n·p]. */
export function fromNormalAndPoint(out: Plane, n: Vec3Like, p: Vec3Like): Plane {
  const nx = n[0] ?? 0;
  const ny = n[1] ?? 0;
  const nz = n[2] ?? 0;
  return set(out, nx, ny, nz, -(nx * (p[0] ?? 0) + ny * (p[1] ?? 0) + nz * (p[2] ?? 0)));
}

/**
 * Plano que pasa por la recta `l` y el punto `p`: `l ∨ P` (Cheat Sheet, "join line and point
 * in plane"). Con la recta [d | m] da [d × x + w·m, −m·x]: la normal es d × (x − q) para
 * cualquier punto q de la recta; por ejemplo, el eje X y el punto (0, 1, 0) dan el plano z = 0
 * con normal +Z. Sin normalizar; todo 0 si el punto está en la recta.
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
 * Plano por tres puntos, con la normal por la regla de la mano derecha: si ves a → b → c en
 * sentido antihorario, la normal apunta hacia ti (como `Plane.setFromCoplanarPoints` de
 * three.js). Para puntos con w = 1 es n = (b − a) × (c − a), d = −a·(b × c).
 * Es `joinLinePoint(join(a, b), c)`, es decir `c ∨ b ∨ a` con nuestra convención de ∨
 * (ver `line.join`). Sin normalizar; todo 0 si los puntos están alineados.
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
 * Divide entre |n| para que la normal sea unitaria. Sigue siendo el mismo plano, y así
 * `signedDistance` y d son distancias de verdad. El plano ideal (n = 0) da ±Infinity o NaN.
 */
export function normalize(out: Plane, p: ReadonlyPlane): Plane {
  const a = p[0] ?? 0;
  const b = p[1] ?? 0;
  const c = p[2] ?? 0;
  const inv = 1 / Math.hypot(a, b, c);
  return set(out, a * inv, b * inv, c * inv, (p[3] ?? 0) * inv);
}

/** El mismo plano mirando al otro lado: [−a, −b, −c, −d]. */
export function flip(out: Plane, p: ReadonlyPlane): Plane {
  return set(out, -(p[0] ?? 0), -(p[1] ?? 0), -(p[2] ?? 0), -(p[3] ?? 0));
}

/** Normal n = [a, b, c] (sin normalizar). */
export function getNormal<T extends OutArray>(out: T, p: ReadonlyPlane): T {
  out[0] = p[0] ?? 0;
  out[1] = p[1] ?? 0;
  out[2] = p[2] ?? 0;
  return out;
}

/**
 * Distancia con signo del punto al plano: positiva en el lado hacia el que apunta la normal.
 * Es `P̂ ∨ p̂` de la Cheat Sheet ("oriented distance P to p"). Acepta plano y punto sin
 * normalizar: (n·x + d·w) / (w·|n|). Con un punto ideal da ±Infinity o NaN.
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

/** ¿Coinciden componente a componente, con tolerancia relativa (como glMatrix)? */
export function equals(a: ReadonlyPlane, b: ReadonlyPlane, epsilon = EPSILON): boolean {
  for (let i = 0; i < 4; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** ¿Son exactamente iguales los cuatro números? */
export function exactEquals(a: ReadonlyPlane, b: ReadonlyPlane): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

/** Texto legible: "Plane(a, b, c, d)". */
export function str(a: ReadonlyPlane): string {
  return `Plane(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]})`;
}
