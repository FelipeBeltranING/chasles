// Módulo point: puntos de PGA como [x, y, z, w] (bases e032, e013, e021, e123; docs/API.md §3).
// Con w = 1 es un punto normal; con w = 0 es un punto ideal (una dirección).
import type { Point } from './types.js';

/** Punto en el origen: [0, 0, 0, 1]. */
export function create(): Point {
  const out = new Float32Array(4) as Point;
  out[3] = 1;
  return out;
}

/** Punto nuevo [x, y, z, w]. Con w = 1 es un punto normal; con w = 0, una dirección. */
export function fromValues(x: number, y: number, z: number, w: number): Point {
  const out = new Float32Array(4) as Point;
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
}
