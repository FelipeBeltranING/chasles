// ganja.js como oráculo: traduce entre el orden de componentes de chasles (docs/API.md §3)
// y la base de ganja.js, usando la tabla del apéndice A de docs/API.md.
import Algebra, { type Multivector } from 'ganja.js';

export const PGA = Algebra(3, 0, 1);

/** Índice de cada elemento de la base en ganja.js Algebra(3,0,1). */
export const GANJA_INDEX = {
  s: 0,
  e0: 1,
  e1: 2,
  e2: 3,
  e3: 4,
  e01: 5,
  e02: 6,
  e03: 7,
  e12: 8,
  e13: 9,
  e23: 10,
  e012: 11,
  e013: 12,
  e023: 13,
  e123: 14,
  e0123: 15,
} as const;

/** Apéndice A de docs/API.md: componente de chasles → [índice en ganja, signo]. */
export const TO_GANJA = {
  s: [0, 1],
  e0: [1, 1],
  e1: [2, 1],
  e2: [3, 1],
  e3: [4, 1],
  e01: [5, 1],
  e02: [6, 1],
  e03: [7, 1],
  e12: [8, 1],
  e31: [9, -1],
  e23: [10, 1],
  e021: [11, -1],
  e013: [12, 1],
  e032: [13, -1],
  e123: [14, 1],
  e0123: [15, 1],
} as const satisfies Record<string, readonly [number, 1 | -1]>;

export type Blade = keyof typeof TO_GANJA;

/** Orden de componentes de cada tipo de chasles (docs/API.md §3). */
export const LAYOUT = {
  Motor: ['s', 'e23', 'e31', 'e12', 'e01', 'e02', 'e03', 'e0123'],
  Rotor: ['s', 'e23', 'e31', 'e12'],
  Translator: ['e01', 'e02', 'e03'],
  Point: ['e032', 'e013', 'e021', 'e123'],
  Line: ['e23', 'e31', 'e12', 'e01', 'e02', 'e03'],
  Plane: ['e1', 'e2', 'e3', 'e0'],
} as const satisfies Record<string, readonly Blade[]>;

/**
 * Convierte componentes en el orden de chasles a un multivector de ganja.
 * `scalar` añade un escalar implícito (el 1 del Translator).
 */
export function toGanja(
  layout: readonly Blade[],
  values: ArrayLike<number>,
  scalar = 0,
): Multivector {
  const pairs: number[] = [0, scalar];
  layout.forEach((blade, i) => {
    const [index, sign] = TO_GANJA[blade];
    pairs.push(index, sign * (values[i] ?? Number.NaN));
  });
  return PGA.Coeff(...pairs);
}

/** Lee de un multivector de ganja los componentes de `layout`, en el orden de chasles. */
export function fromGanja(layout: readonly Blade[], mv: Multivector): number[] {
  return layout.map((blade) => {
    const [index, sign] = TO_GANJA[blade];
    return sign * (mv[index] ?? Number.NaN);
  });
}
