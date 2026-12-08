// Punto de entrada de chasles. Cada módulo se exporta como namespace (motor.mul, point.join, ...),
// lo que permite a los empaquetadores eliminar lo que no se usa.
export * as line from './line.js';
export * as motor from './motor.js';
export * as plane from './plane.js';
export * as point from './point.js';
export * as rotor from './rotor.js';
export * as translator from './translator.js';
export type * from './types.js';
