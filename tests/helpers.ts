// Herramientas compartidas por los tests: comparación con tolerancia y generadores de fast-check.
import fc from 'fast-check';
import { expect } from 'vitest';
import type { Motor, Point } from '../src/types.js';

// ganja.js y chasles guardan los resultados en Float32Array: la tolerancia es la de float32.
export const TOL = 1e-4;

/** Comprueba que dos listas de números coinciden componente a componente, con tolerancia relativa. */
export function expectClose(actual: ArrayLike<number>, expected: ArrayLike<number>): void {
  const a = Array.from(actual);
  const e = Array.from(expected);
  expect(a).toHaveLength(e.length);
  a.forEach((ai, i) => {
    const ei = e[i] ?? Number.NaN;
    expect(Math.abs(ai - ei), `componente ${i}: ${ai} frente a ${ei}`).toBeLessThanOrEqual(
      TOL * (1 + Math.abs(ei)),
    );
  });
}

/** Punto [x, y, z, w] → [x/w, y/w, z/w]. */
export function euclidean(p: ArrayLike<number>): number[] {
  const w = p[3] ?? Number.NaN;
  return [(p[0] ?? Number.NaN) / w, (p[1] ?? Number.NaN) / w, (p[2] ?? Number.NaN) / w];
}

/** Rotación con cuaternión unitario [x, y, z, w]: v' = v + 2w(q×v) + 2q×(q×v). */
export function rotateByQuat(q: readonly number[], v: readonly number[]): number[] {
  const [qx = 0, qy = 0, qz = 0, qw = 1] = q;
  const [vx = 0, vy = 0, vz = 0] = v;
  const cx = qy * vz - qz * vy;
  const cy = qz * vx - qx * vz;
  const cz = qx * vy - qy * vx;
  return [
    vx + 2 * (qw * cx + qy * cz - qz * cy),
    vy + 2 * (qw * cy + qz * cx - qx * cz),
    vz + 2 * (qw * cz + qx * cy - qy * cx),
  ];
}

/** Coordenada entre −10 y 10. */
export const coord = fc.double({ min: -10, max: 10, noNaN: true });
/** Vector [x, y, z]. */
export const vec3 = fc.tuple(coord, coord, coord);
/** Eje unitario (se descartan vectores casi nulos antes de normalizar). */
export const unitAxis = vec3
  .filter((v) => Math.hypot(...v) > 0.1)
  .map((v) => {
    const n = Math.hypot(...v);
    return [v[0] / n, v[1] / n, v[2] / n] as const;
  });
/** Ángulo entre −2π y 2π. */
export const angle = fc.double({ min: -2 * Math.PI, max: 2 * Math.PI, noNaN: true });

const small = fc.double({ min: -2, max: 2, noNaN: true });
/** Cualquier motor: 8 números al azar, normalizado o no. */
export const anyMotor = fc
  .array(small, { minLength: 8, maxLength: 8 })
  .map((v) => Float32Array.from(v) as Motor);
/** Cualquier punto [x, y, z, w], incluidas direcciones (w = 0 es posible). */
export const anyPoint = fc
  .array(coord, { minLength: 4, maxLength: 4 })
  .map((v) => Float32Array.from(v) as Point);
