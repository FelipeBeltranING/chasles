// Tests del módulo point: cada construcción se compara con su fórmula de PGA calculada con
// ganja.js (3D PGA Cheat Sheet; Guided Tour §5.4) y con la geometría clásica equivalente.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as motor from '../src/motor.js';
import * as point from '../src/point.js';
import type { Line, Plane } from '../src/types.js';
import { fromGanja, LAYOUT, PGA, toGanja } from './ganja.js';
import { anyPoint, coord, euclidean, expectClose, unitAxis, vec3 } from './helpers.js';

type V3 = readonly [number, number, number];

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number =>
  (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
const cross = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [
  (a[1] ?? 0) * (b[2] ?? 0) - (a[2] ?? 0) * (b[1] ?? 0),
  (a[2] ?? 0) * (b[0] ?? 0) - (a[0] ?? 0) * (b[2] ?? 0),
  (a[0] ?? 0) * (b[1] ?? 0) - (a[1] ?? 0) * (b[0] ?? 0),
];
const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [
  (a[0] ?? 0) - (b[0] ?? 0),
  (a[1] ?? 0) - (b[1] ?? 0),
  (a[2] ?? 0) - (b[2] ?? 0),
];

/** Vector que no es casi nulo (normales de planos y direcciones de rectas). */
const nonZero = vec3.filter((v) => Math.hypot(...v) > 0.5);
/** Plano [n, δ] cualquiera, sin normalizar. */
const anyPlane = fc.tuple(nonZero, coord).map(([n, d]) => Float32Array.of(...n, d) as Plane);
/** Recta [d | p × d] por el punto p con dirección d (sin normalizar). */
const anyLine = fc
  .tuple(nonZero, vec3)
  .map(([d, p]) => Float32Array.of(...d, ...cross(p, d)) as Line);
/** Punto normal o con peso cualquiera, sin direcciones. */
const finitePoint = anyPoint.filter((p) => Math.abs(p[3] ?? 0) > 0.1);

/** Valor del plano en un punto normalizado: n·x + δ (0 si el punto está en el plano). */
function planeAt(plane: ArrayLike<number>, p: ArrayLike<number>): number {
  return dot(plane, euclidean(p)) + (plane[3] ?? 0);
}

/** Inverso de un plano o una recta en ganja: X / X² (X² es un escalar en los dos casos). */
function ganjaInverse(x: ReturnType<typeof toGanja>): ReturnType<typeof toGanja> {
  return PGA.Mul(x, 1 / (PGA.Mul(x, x)[0] ?? Number.NaN));
}

describe('creación y comparación', () => {
  it('create, fromValues, set, copy y clone', () => {
    expect(Array.from(point.create())).toEqual([0, 0, 0, 1]);
    const a = point.fromValues(1, 2, 3, 4);
    expect(Array.from(a)).toEqual([1, 2, 3, 4]);
    const b = point.clone(a);
    b[0] = 9;
    expect(a[0]).toBe(1);
    expect(Array.from(point.copy(point.create(), a))).toEqual([1, 2, 3, 4]);
    expect(Array.from(point.set(point.create(), 5, 6, 7, 0))).toEqual([5, 6, 7, 0]);
  });

  it('fromVec3 da w = 1 y direction da w = 0', () => {
    expect(Array.from(point.fromVec3(point.create(), [1, 2, 3]))).toEqual([1, 2, 3, 1]);
    expect(Array.from(point.direction(point.create(), 1, 2, 3))).toEqual([1, 2, 3, 0]);
  });

  it('toVec3 y normalize dividen entre w sin cambiar el punto', () => {
    fc.assert(
      fc.property(finitePoint, (p) => {
        expectClose(point.toVec3([0, 0, 0], p), euclidean(p));
        const n = point.normalize(point.create(), p);
        expect(n[3]).toBe(1);
        expectClose(euclidean(n), euclidean(p));
      }),
    );
  });

  it('un punto ideal da Infinity o NaN en toVec3, sin lanzar', () => {
    const v = point.toVec3([0, 0, 0], point.direction(point.create(), 1, 0, 0));
    expect(v[0]).toBe(Number.POSITIVE_INFINITY);
    expect(v[1]).toBeNaN();
  });

  it('isIdeal mira el peso relativo, no la escala', () => {
    expect(point.isIdeal(point.direction(point.create(), 1, 2, 3))).toBe(true);
    expect(point.isIdeal(point.fromValues(1e8, 0, 0, 1e-3))).toBe(true);
    expect(point.isIdeal(point.fromValues(1e-9, 0, 0, 1e-9))).toBe(false); // = (1, 0, 0)
    expect(point.isIdeal(point.fromValues(0, 0, 0, 1e-9))).toBe(false); // = el origen
    expect(point.isIdeal(point.create())).toBe(false);
  });

  it('equals tolera redondeo relativo; exactEquals no', () => {
    const a = point.fromValues(1000, 2, 3, 1);
    const b = point.fromValues(1000.0001, 2, 3, 1);
    expect(point.equals(a, b)).toBe(true);
    expect(point.exactEquals(a, b)).toBe(false);
    expect(point.exactEquals(a, point.clone(a))).toBe(true);
    expect(point.equals(a, point.fromValues(1001, 2, 3, 1))).toBe(false);
    expect(point.equals(a, point.fromValues(Number.NaN, 2, 3, 1))).toBe(false);
  });

  it('str', () => {
    expect(point.str(point.fromValues(1, -2, 0.5, 1))).toBe('Point(1, -2, 0.5, 1)');
  });
});

describe('meet: intersección de tres planos', () => {
  it('es a ∧ b ∧ c de ganja.js', () => {
    fc.assert(
      fc.property(anyPlane, anyPlane, anyPlane, (a, b, c) => {
        const [A, B, C] = [a, b, c].map((x) => toGanja(LAYOUT.Plane, x));
        const expected = fromGanja(LAYOUT.Point, PGA.Wedge(PGA.Wedge(A, B), C));
        expectClose(point.meet(point.create(), a, b, c), expected);
      }),
    );
  });

  it('el punto está en los tres planos', () => {
    fc.assert(
      fc.property(anyPlane, anyPlane, anyPlane, (a, b, c) => {
        const p = point.meet(point.create(), a, b, c);
        fc.pre(Math.abs(p[3] ?? 0) > 0.5); // planos en posición general
        for (const plane of [a, b, c]) expect(Math.abs(planeAt(plane, p))).toBeLessThan(1e-3);
      }),
    );
  });

  it('x = 1, y = 2, z = 3 se cortan en (1, 2, 3)', () => {
    const p = point.meet(
      point.create(),
      Float32Array.of(1, 0, 0, -1) as Plane,
      Float32Array.of(0, 1, 0, -2) as Plane,
      Float32Array.of(0, 0, 1, -3) as Plane,
    );
    expect(Array.from(p)).toEqual([1, 2, 3, 1]);
  });

  it('tres planos paralelos a una recta dan w = 0', () => {
    const p = point.meet(
      point.create(),
      Float32Array.of(1, 0, 0, -1) as Plane,
      Float32Array.of(0, 1, 0, -2) as Plane,
      Float32Array.of(1, 1, 0, 5) as Plane,
    );
    expect(p[3]).toBe(0);
  });
});

describe('meetLinePlane: intersección de recta y plano', () => {
  it('es l ∧ p de ganja.js', () => {
    fc.assert(
      fc.property(anyLine, anyPlane, (l, p) => {
        const expected = fromGanja(
          LAYOUT.Point,
          PGA.Wedge(toGanja(LAYOUT.Line, l), toGanja(LAYOUT.Plane, p)),
        );
        expectClose(point.meetLinePlane(point.create(), l, p), expected);
      }),
    );
  });

  it('el punto está en el plano y en la recta', () => {
    fc.assert(
      fc.property(nonZero, vec3, anyPlane, (d, q, plane) => {
        const l = Float32Array.of(...d, ...cross(q, d)) as Line;
        const p = point.meetLinePlane(point.create(), l, plane);
        fc.pre(Math.abs(p[3] ?? 0) > 0.5);
        expect(Math.abs(planeAt(plane, p))).toBeLessThan(1e-3);
        // En la recta: (x − q) es paralelo a d.
        const along = cross(sub(euclidean(p), q), d);
        expect(Math.hypot(...along)).toBeLessThan(1e-3 * (1 + Math.hypot(...euclidean(p))));
      }),
    );
  });

  it('una recta paralela al plano da w = 0', () => {
    const l = Float32Array.of(1, 0, 0, ...cross([0, 0, 5], [1, 0, 0])) as Line;
    expect(point.meetLinePlane(point.create(), l, Float32Array.of(0, 0, 1, 0) as Plane)[3]).toBe(0);
  });
});

describe('projectOntoPlane', () => {
  it('es p⁻¹ (p ⌋ P) de ganja.js (Guided Tour §5.4), también con puntos ideales', () => {
    fc.assert(
      fc.property(anyPoint, anyPlane, (pt, plane) => {
        const P = toGanja(LAYOUT.Plane, plane);
        const X = toGanja(LAYOUT.Point, pt);
        const expected = fromGanja(LAYOUT.Point, PGA.Mul(ganjaInverse(P), PGA.LDot(P, X)));
        expectClose(point.projectOntoPlane(point.create(), pt, plane), expected);
      }),
    );
  });

  it('queda en el plano, conserva w y se mueve en la dirección de la normal', () => {
    fc.assert(
      fc.property(finitePoint, anyPlane, (pt, plane) => {
        const q = point.projectOntoPlane(point.create(), pt, plane);
        expect(q[3]).toBe(pt[3]);
        expect(Math.abs(planeAt(plane, q))).toBeLessThan(1e-3);
        const moved = cross(sub(euclidean(pt), euclidean(q)), plane);
        expect(Math.hypot(...moved)).toBeLessThan(1e-2);
      }),
    );
  });

  it('admite out = punto de entrada', () => {
    const p = point.fromValues(1, 2, 3, 1);
    point.projectOntoPlane(p, p, Float32Array.of(0, 0, 2, -2) as Plane); // plano z = 1
    expect(Array.from(p)).toEqual([1, 2, 1, 1]);
  });
});

describe('projectOntoLine', () => {
  it('es L⁻¹ (L ⌋ P) de ganja.js, también con puntos ideales', () => {
    fc.assert(
      fc.property(anyPoint, anyLine, (pt, l) => {
        const L = toGanja(LAYOUT.Line, l);
        const X = toGanja(LAYOUT.Point, pt);
        const expected = fromGanja(LAYOUT.Point, PGA.Mul(ganjaInverse(L), PGA.LDot(L, X)));
        expectClose(point.projectOntoLine(point.create(), pt, l), expected);
      }),
    );
  });

  it('queda en la recta, conserva w y el desplazamiento es perpendicular a la recta', () => {
    fc.assert(
      fc.property(finitePoint, nonZero, vec3, (pt, d, q) => {
        const l = Float32Array.of(...d, ...cross(q, d)) as Line;
        const r = point.projectOntoLine(point.create(), pt, l);
        expect(r[3]).toBe(pt[3]);
        const x = euclidean(r);
        expect(Math.hypot(...cross(sub(x, q), d))).toBeLessThan(1e-2);
        expect(Math.abs(dot(sub(euclidean(pt), x), d))).toBeLessThan(1e-2);
      }),
    );
  });

  it('admite out = punto de entrada', () => {
    const p = point.fromValues(3, 4, 5, 1);
    // Eje Z: d = (0, 0, 1), por el origen.
    point.projectOntoLine(p, p, Float32Array.of(0, 0, 1, 0, 0, 0) as Line);
    expect(Array.from(p)).toEqual([0, 0, 5, 1]);
  });
});

describe('distance', () => {
  it('es ‖P̂₁ ∨ P̂₂‖ de ganja.js con puntos normalizados', () => {
    fc.assert(
      fc.property(finitePoint, finitePoint, (a, b) => {
        const A = toGanja(LAYOUT.Point, point.normalize(point.create(), a));
        const B = toGanja(LAYOUT.Point, point.normalize(point.create(), b));
        const [lx = 0, ly = 0, lz = 0] = fromGanja(LAYOUT.Line, PGA.Vee(A, B));
        expectClose([point.distance(a, b)], [Math.hypot(lx, ly, lz)]);
      }),
    );
  });

  it('es la distancia de siempre, sin importar el peso de cada punto', () => {
    fc.assert(
      fc.property(finitePoint, finitePoint, (a, b) => {
        expectClose([point.distance(a, b)], [Math.hypot(...sub(euclidean(a), euclidean(b)))]);
      }),
    );
  });

  it('un movimiento rígido no la cambia', () => {
    fc.assert(
      fc.property(unitAxis, coord, vec3, finitePoint, finitePoint, (axis, theta, t, a, b) => {
        const M = motor.fromRotationTranslation(
          motor.create(),
          [...axis.map((v) => v * Math.sin(theta / 2)), Math.cos(theta / 2)],
          t,
        );
        const a2 = motor.sandwichPoint(point.create(), M, a);
        const b2 = motor.sandwichPoint(point.create(), M, b);
        expectClose([point.distance(a2, b2)], [point.distance(a, b)]);
      }),
    );
  });

  it('con un punto ideal es Infinity', () => {
    expect(point.distance(point.create(), point.direction(point.create(), 1, 0, 0))).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});
