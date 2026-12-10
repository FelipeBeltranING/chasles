// Tipos de chasles: ver docs/API.md §3 para el orden de componentes de cada uno.
//
// Todos son Float32Array con una marca nominal que solo existe para TypeScript, para que el
// compilador no deje pasar un Plane donde se espera un Point aunque ambos midan 4.

declare const kind: unique symbol;

/** Float32Array tagged with the name of the PGA type it holds. */
export type Tagged<K extends string> = Float32Array & { readonly [kind]: K };

/** Motor (rigid motion), 8 floats: `s, e23, e31, e12 | e01, e02, e03, e0123`. */
export type Motor = Tagged<'Motor'>;
/** Rotor (rotation about a line through the origin), 4 floats: `s, e23, e31, e12`. */
export type Rotor = Tagged<'Rotor'>;
/** Translator, 3 floats: `e01, e02, e03` (the scalar is 1, implicitly). */
export type Translator = Tagged<'Translator'>;
/** Point, 4 floats: `e032, e013, e021, e123` = `[x, y, z, w]`. */
export type Point = Tagged<'Point'>;
/** Line or general bivector, 6 floats: `e23, e31, e12 | e01, e02, e03`. */
export type Line = Tagged<'Line'>;
/** Plane, 4 floats: `e1, e2, e3, e0` = `[a, b, c, d]` with `ax + by + cz + d = 0`. */
export type Plane = Tagged<'Plane'>;

/** A `Motor` that the function only reads. */
export type ReadonlyMotor = Readonly<Motor>;
/** A `Rotor` that the function only reads. */
export type ReadonlyRotor = Readonly<Rotor>;
/** A `Translator` that the function only reads. */
export type ReadonlyTranslator = Readonly<Translator>;
/** A `Point` that the function only reads. */
export type ReadonlyPoint = Readonly<Point>;
/** A `Line` that the function only reads. */
export type ReadonlyLine = Readonly<Line>;
/** A `Plane` that the function only reads. */
export type ReadonlyPlane = Readonly<Plane>;

/** `[x, y, z]`: a glMatrix vec3, three.js's `Vector3.toArray()` or a plain array. */
export type Vec3Like = ArrayLike<number>;
/** `[x, y, z, w]`. */
export type QuatLike = ArrayLike<number>;
/** 16 numbers, column-major. */
export type Mat4Like = ArrayLike<number>;
/** Any indexable target to write numbers into. */
export type OutArray = { [i: number]: number };
