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

/** Tolerancia por defecto de `equals` e `isIdeal`. */
export const EPSILON = 1e-6;

/** Punto en el origen: [0, 0, 0, 1]. */
export function create(): Point {
  const out = new Float32Array(4) as Point;
  out[3] = 1;
  return out;
}

/** Copia nueva de `a`. */
export function clone(a: ReadonlyPoint): Point {
  return new Float32Array(a) as Point;
}

/** Copia `a` en `out`. */
export function copy(out: Point, a: ReadonlyPoint): Point {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0);
}

/** Punto nuevo [x, y, z, w]. Con w = 1 es un punto normal; con w = 0, una dirección. */
export function fromValues(x: number, y: number, z: number, w: number): Point {
  return set(new Float32Array(4) as Point, x, y, z, w);
}

/** Escribe [x, y, z, w] en `out`. */
export function set(out: Point, x: number, y: number, z: number, w: number): Point {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
}

/** Punto normal en la posición `v`: [vx, vy, vz, 1]. */
export function fromVec3(out: Point, v: Vec3Like): Point {
  return set(out, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, 1);
}

/** Punto ideal: la dirección (x, y, z), "el punto en el infinito" hacia allí. Da [x, y, z, 0]. */
export function direction(out: Point, x: number, y: number, z: number): Point {
  return set(out, x, y, z, 0);
}

/**
 * Posición euclídea [x/w, y/w, z/w]. Con un punto ideal (w = 0) da ±Infinity o NaN sin
 * lanzar: usa `isIdeal` antes si importa.
 */
export function toVec3<T extends OutArray>(out: T, p: ReadonlyPoint): T {
  const inv = 1 / (p[3] ?? 0);
  out[0] = (p[0] ?? 0) * inv;
  out[1] = (p[1] ?? 0) * inv;
  out[2] = (p[2] ?? 0) * inv;
  return out;
}

/**
 * Divide entre w para que w = 1, como `point::normalize` de Klein. Sigue siendo el mismo
 * punto. Un punto ideal (w = 0) da ±Infinity o NaN.
 */
export function normalize(out: Point, p: ReadonlyPoint): Point {
  const inv = 1 / (p[3] ?? 0);
  return set(out, (p[0] ?? 0) * inv, (p[1] ?? 0) * inv, (p[2] ?? 0) * inv, 1);
}

/**
 * ¿Es un punto ideal (una dirección)? Cierto si |w| es despreciable frente a x, y, z:
 * `|w| <= epsilon · max(|x|, |y|, |z|)`. La comparación es relativa porque [kx, ky, kz, kw]
 * es el mismo punto para cualquier k ≠ 0.
 */
export function isIdeal(p: ReadonlyPoint, epsilon = EPSILON): boolean {
  const m = Math.max(Math.abs(p[0] ?? 0), Math.abs(p[1] ?? 0), Math.abs(p[2] ?? 0));
  return Math.abs(p[3] ?? 0) <= epsilon * m;
}

/**
 * ¿Coinciden componente a componente, con tolerancia relativa (como glMatrix)?
 * Compara números, no puntos: [2, 4, 6, 2] y [1, 2, 3, 1] son el mismo punto pero no son
 * `equals`; normaliza antes si quieres compararlos como puntos.
 */
export function equals(a: ReadonlyPoint, b: ReadonlyPoint, epsilon = EPSILON): boolean {
  for (let i = 0; i < 4; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** ¿Son exactamente iguales los cuatro números? */
export function exactEquals(a: ReadonlyPoint, b: ReadonlyPoint): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

/** Texto legible: "Point(x, y, z, w)". */
export function str(a: ReadonlyPoint): string {
  return `Point(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]})`;
}

/**
 * Intersección de tres planos: `a ∧ b ∧ c` (Cheat Sheet, "meet planes in point").
 * Con normales n y distancias d da
 * [−(d_a·n_b×n_c + d_b·n_c×n_a + d_c·n_a×n_b), n_a·(n_b×n_c)]: la regla de Cramer de siempre.
 * No está normalizado: w puede ser negativo, y vale 0 si los tres planos son paralelos a una
 * misma recta (el corte es un punto ideal, o no existe si todo da 0).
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
 * Intersección de una recta y un plano: `l ∧ p` (Cheat Sheet, "meet line and plane in point").
 * Con la recta [d | m] y el plano [n, δ] da [n × m − δ·d, n·d]. No está normalizado; w = 0 si
 * la recta es paralela al plano (el corte es el punto ideal de su dirección, o todo 0 si la
 * recta está dentro del plano).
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
 * Proyección ortogonal de un punto sobre un plano: `p⁻¹ (p ⌋ P)` (Guided Tour §5.4; la Cheat
 * Sheet la escribe `(p · P) p` para un plano normalizado). No hace falta normalizar el plano,
 * y el resultado conserva el peso w de la entrada: x' = x − (n·x + δ·w)/|n|² · n.
 * Un punto ideal se proyecta a una dirección paralela al plano.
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
 * Proyección ortogonal de un punto sobre una recta: `L⁻¹ (L ⌋ P)` (mismo patrón que
 * `projectOntoPlane`; la Cheat Sheet la escribe `(L · P) L` para una recta normalizada).
 * No hace falta normalizar la recta, y el resultado conserva el peso w: con la recta [d | m],
 * x' = (w·(d × m) + (x·d)·d) / |d|². Un punto ideal se proyecta a la dirección de la recta.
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
 * Distancia euclídea entre dos puntos: `‖P̂₁ ∨ P̂₂‖` (Cheat Sheet, con puntos normalizados).
 * Acepta puntos sin normalizar: |w_b·x_a − w_a·x_b| / |w_a·w_b|. Con un punto ideal da
 * Infinity (o NaN si los dos son ideales).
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
