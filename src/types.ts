// Tipos de chasles: ver docs/API.md §3 para el orden de componentes de cada uno.
//
// Todos son Float32Array con una marca nominal que solo existe para TypeScript, para que el
// compilador no deje pasar un Plane donde se espera un Point aunque ambos midan 4.

declare const kind: unique symbol;

/** Float32Array marcado con el nombre del tipo PGA que contiene. */
export type Tagged<K extends string> = Float32Array & { readonly [kind]: K };

/** Motor (movimiento rígido), 8 floats: `s, e23, e31, e12 | e01, e02, e03, e0123`. */
export type Motor = Tagged<'Motor'>;
/** Rotor (rotación alrededor de una recta por el origen), 4 floats: `s, e23, e31, e12`. */
export type Rotor = Tagged<'Rotor'>;
/** Traslador, 3 floats: `e01, e02, e03` (el escalar vale 1 implícitamente). */
export type Translator = Tagged<'Translator'>;
/** Punto, 4 floats: `e032, e013, e021, e123` = `[x, y, z, w]`. */
export type Point = Tagged<'Point'>;
/** Recta o bivector general, 6 floats: `e23, e31, e12 | e01, e02, e03`. */
export type Line = Tagged<'Line'>;
/** Plano, 4 floats: `e1, e2, e3, e0` = `[a, b, c, d]` con `ax + by + cz + d = 0`. */
export type Plane = Tagged<'Plane'>;

export type ReadonlyMotor = Readonly<Motor>;
export type ReadonlyRotor = Readonly<Rotor>;
export type ReadonlyTranslator = Readonly<Translator>;
export type ReadonlyPoint = Readonly<Point>;
export type ReadonlyLine = Readonly<Line>;
export type ReadonlyPlane = Readonly<Plane>;

/** `[x, y, z]`: glMatrix vec3, `Vector3.toArray()` de three.js o un array normal. */
export type Vec3Like = ArrayLike<number>;
/** `[x, y, z, w]`. */
export type QuatLike = ArrayLike<number>;
/** 16 números, por columnas. */
export type Mat4Like = ArrayLike<number>;
/** Cualquier destino indexable donde escribir números. */
export type OutArray = { [i: number]: number };
