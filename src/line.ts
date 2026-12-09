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

/** Tolerancia por defecto de `equals`. */
export const EPSILON = 1e-6;

/** Bivector nulo [0, 0, 0 | 0, 0, 0]: el neutro de `add`. No es una recta: rellénalo. */
export function create(): Line {
  return new Float32Array(6) as Line;
}

/** Copia nueva de `a`. */
export function clone(a: ReadonlyLine): Line {
  return new Float32Array(a) as Line;
}

/** Copia `a` en `out`. */
export function copy(out: Line, a: ReadonlyLine): Line {
  return set(out, a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0, a[4] ?? 0, a[5] ?? 0);
}

/** Recta nueva [dx, dy, dz | mx, my, mz]. */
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

/** Escribe [dx, dy, dz | mx, my, mz] en `out`. */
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
 * Recta que pasa por `a` y por `b`, orientada de `a` hacia `b`: d = w_a·b − w_b·a, m = a × b
 * (con los x, y, z sin dividir). Es `b ∨ a` de la Cheat Sheet: el signo de ∨ es una
 * convención, y con la nuestra `a ∨ b` apuntaría de b hacia a. Si `b` es un punto ideal, da
 * la recta que sale de `a` en esa dirección. Sin normalizar: |d| = distancia · |w_a·w_b|.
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
 * Recta donde se cortan dos planos: `a ∧ b` (Cheat Sheet, "meet planes in line").
 * Con los planos [n, δ] da d = n_a × n_b y m = δ_a·n_b − δ_b·n_a. Si los planos son paralelos,
 * d = 0: es una recta ideal (la del horizonte común).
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
 * Recta que pasa por `p` con dirección `dir`: [dir | (p/w) × dir]. Igual que
 * `join(p, direction(dir))` pero con p normalizado, así que |d| = |dir|.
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

/** Eje X por el origen, hacia +X: [1, 0, 0 | 0, 0, 0] (= e23). */
export function axisX(out: Line): Line {
  return set(out, 1, 0, 0, 0, 0, 0);
}

/** Eje Y por el origen, hacia +Y: [0, 1, 0 | 0, 0, 0] (= e31). */
export function axisY(out: Line): Line {
  return set(out, 0, 1, 0, 0, 0, 0);
}

/** Eje Z por el origen, hacia +Z: [0, 0, 1 | 0, 0, 0] (= e12). */
export function axisZ(out: Line): Line {
  return set(out, 0, 0, 1, 0, 0, 0);
}

/**
 * Divide entre |d| para que la dirección sea unitaria (la "normalize line" de la Cheat Sheet).
 * Sigue siendo la misma recta. Una recta ideal (d = 0) da ±Infinity o NaN.
 */
export function normalize(out: Line, l: ReadonlyLine): Line {
  const inv = 1 / Math.hypot(l[0] ?? 0, l[1] ?? 0, l[2] ?? 0);
  return scale(out, l, inv);
}

/** Dirección d = [e23, e31, e12]. */
export function getDirection<T extends OutArray>(out: T, l: ReadonlyLine): T {
  out[0] = l[0] ?? 0;
  out[1] = l[1] ?? 0;
  out[2] = l[2] ?? 0;
  return out;
}

/** Momento m = [e01, e02, e03] (= q × d para cualquier punto q de la recta). */
export function getMoment<T extends OutArray>(out: T, l: ReadonlyLine): T {
  out[0] = l[3] ?? 0;
  out[1] = l[4] ?? 0;
  out[2] = l[5] ?? 0;
  return out;
}

/** Multiplica los seis números por `s`. Útil para `motor.exp`: exp(scale(L, −θ/2)). */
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
 * Suma de bivectores. Ojo: la suma de dos rectas en general no es una recta (d·m ≠ 0), sino
 * un tornillo; sirve para `motor.exp`.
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
 * Distancia de un punto a la recta: `‖P̂ ∨ L̂‖` (la norma del plano que los une, Cheat Sheet).
 * Acepta recta y punto sin normalizar: |x × d − w·m| / (|w|·|d|). Siempre ≥ 0.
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
 * Ángulo entre las direcciones de dos rectas, de 0 a π (0 si apuntan igual, π si al revés).
 * Es el de la Cheat Sheet: cos θ = −L̂₁·L̂₂, con el signo − porque una recta normalizada cumple
 * L̂² = −1. Se calcula con atan2 para no perder precisión cerca de 0 y de π. No mira dónde
 * están las rectas: dos rectas que se cruzan sin cortarse también tienen ángulo.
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

/** ¿Coinciden componente a componente, con tolerancia relativa (como glMatrix)? */
export function equals(a: ReadonlyLine, b: ReadonlyLine, epsilon = EPSILON): boolean {
  for (let i = 0; i < 6; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (!(Math.abs(x - y) <= epsilon * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/** ¿Son exactamente iguales los seis números? */
export function exactEquals(a: ReadonlyLine, b: ReadonlyLine): boolean {
  for (let i = 0; i < 6; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Texto legible: "Line(dx, dy, dz | mx, my, mz)". */
export function str(a: ReadonlyLine): string {
  return `Line(${a[0]}, ${a[1]}, ${a[2]} | ${a[3]}, ${a[4]}, ${a[5]})`;
}
