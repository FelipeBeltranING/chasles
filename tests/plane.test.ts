// Tests del módulo plane: cada construcción frente a su fórmula de PGA en ganja.js (3D PGA
// Cheat Sheet) y frente a la geometría clásica.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as line from '../src/line.js';
import * as motor from '../src/motor.js';
import * as plane from '../src/plane.js';
import * as point from '../src/point.js';
import { fromGanja, LAYOUT, PGA, toGanja } from './ganja.js';
import {
  anyLine,
  anyPlane,
  anyPoint,
  coord,
  cross,
  dot,
  expectClose,
  finitePoint,
  nonZero,
  planeAt,
  sub,
  unitAxis,
  vec3,
} from './helpers.js';

const G = {
  point: (p: ArrayLike<number>) => toGanja(LAYOUT.Point, p),
  line: (l: ArrayLike<number>) => toGanja(LAYOUT.Line, l),
  plane: (p: ArrayLike<number>) => toGanja(LAYOUT.Plane, p),
};

/** Punto con w = 1. */
const unitPoint = vec3.map((v) => point.fromVec3(point.create(), v));

describe('creación y comparación', () => {
  it('create, fromValues, set, copy, clone, flip y getNormal', () => {
    expect(Array.from(plane.create())).toEqual([0, 0, 0, 0]);
    const a = plane.fromValues(1, 2, 3, 4);
    const b = plane.clone(a);
    b[0] = 9;
    expect(a[0]).toBe(1);
    expect(Array.from(plane.copy(plane.create(), a))).toEqual([1, 2, 3, 4]);
    expect(Array.from(plane.set(plane.create(), 4, 3, 2, 1))).toEqual([4, 3, 2, 1]);
    expect(Array.from(plane.flip(plane.create(), a))).toEqual([-1, -2, -3, -4]);
    expect(plane.getNormal([0, 0, 0], a)).toEqual([1, 2, 3]);
  });

  it('equals, exactEquals y str', () => {
    const a = plane.fromValues(1000, 2, 3, 4);
    expect(plane.equals(a, plane.fromValues(1000.0001, 2, 3, 4))).toBe(true);
    expect(plane.exactEquals(a, plane.fromValues(1000.0001, 2, 3, 4))).toBe(false);
    expect(plane.exactEquals(a, plane.clone(a))).toBe(true);
    expect(plane.equals(a, plane.fromValues(1000, 2, 3, 5))).toBe(false);
    expect(plane.str(plane.fromValues(0, 0, 1, -2))).toBe('Plane(0, 0, 1, -2)');
  });
});

describe('fromNormalAndPoint', () => {
  it('tiene esa normal y pasa por el punto', () => {
    fc.assert(
      fc.property(nonZero, vec3, (n, p) => {
        const pl = plane.fromNormalAndPoint(plane.create(), n, p);
        expectClose(plane.getNormal([0, 0, 0], pl), n);
        expect(Math.abs(planeAt(pl, [...p, 1]))).toBeLessThan(1e-3);
      }),
    );
  });
});

describe('joinLinePoint: plano por una recta y un punto', () => {
  it('es L ∨ P de ganja.js', () => {
    fc.assert(
      fc.property(anyLine, anyPoint, (l, p) => {
        const expected = fromGanja(LAYOUT.Plane, PGA.Vee(G.line(l), G.point(p)));
        expectClose(plane.joinLinePoint(plane.create(), l, p), expected);
      }),
    );
  });

  it('contiene la recta y el punto', () => {
    fc.assert(
      fc.property(nonZero, vec3, finitePoint, (d, q, p) => {
        const l = line.fromPointDirection(line.create(), point.fromVec3(point.create(), q), d);
        const pl = plane.joinLinePoint(plane.create(), l, p);
        const n = Math.hypot(pl[0] ?? 0, pl[1] ?? 0, pl[2] ?? 0);
        fc.pre(n > 0.5 * Math.abs(p[3] ?? 0)); // el punto no está casi en la recta
        expect(Math.abs(plane.signedDistance(pl, p))).toBeLessThan(1e-3);
        expect(Math.abs(planeAt(pl, [...q, 1])) / n).toBeLessThan(1e-3);
        expect(Math.abs(dot(pl, d)) / n).toBeLessThan(1e-3);
      }),
    );
  });

  it('el eje X y el punto (0, 1, 0) dan z = 0 con normal +Z', () => {
    const pl = plane.joinLinePoint(
      plane.create(),
      line.axisX(line.create()),
      point.fromValues(0, 1, 0, 1),
    );
    expectClose(pl, [0, 0, 1, 0]);
  });
});

describe('join: plano por tres puntos', () => {
  it('es (b ∨ a) ∨ c de ganja.js, es decir −(a ∨ b ∨ c)', () => {
    fc.assert(
      fc.property(anyPoint, anyPoint, anyPoint, (a, b, c) => {
        const [A, B, C] = [a, b, c].map(G.point);
        const expected = fromGanja(LAYOUT.Plane, PGA.Vee(PGA.Vee(B, A), C));
        const negated = fromGanja(LAYOUT.Plane, PGA.Vee(PGA.Vee(A, B), C)).map((v) => -v);
        const pl = plane.join(plane.create(), a, b, c);
        expectClose(pl, expected);
        expectClose(pl, negated);
      }),
    );
  });

  it('con w = 1 es n = (b − a) × (c − a), d = −a·(b × c), y contiene los tres puntos', () => {
    fc.assert(
      fc.property(unitPoint, unitPoint, unitPoint, (a, b, c) => {
        const pl = plane.join(plane.create(), a, b, c);
        const n = cross(sub(b, a), sub(c, a));
        expectClose(pl, [...n, -dot(a, cross(b, c))]);
        const len = Math.hypot(...n);
        fc.pre(len > 0.5);
        for (const p of [a, b, c]) expect(Math.abs(planeAt(pl, p)) / len).toBeLessThan(1e-3);
      }),
    );
  });

  it('el origen, (1, 0, 0) y (0, 1, 0) en ese orden dan z = 0 con normal +Z', () => {
    const pl = plane.join(
      plane.create(),
      point.create(),
      point.fromValues(1, 0, 0, 1),
      point.fromValues(0, 1, 0, 1),
    );
    expectClose(pl, [0, 0, 1, 0]);
  });
});

describe('normalize', () => {
  it('deja |n| = 1 y es el mismo plano', () => {
    fc.assert(
      fc.property(anyPlane, finitePoint, (pl, p) => {
        const n = plane.normalize(plane.create(), pl);
        expect(Math.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0)).toBeCloseTo(1, 5);
        expectClose([plane.signedDistance(n, p)], [plane.signedDistance(pl, p)]);
      }),
    );
  });
});

describe('signedDistance', () => {
  it('es P̂ ∨ p̂ de ganja.js', () => {
    fc.assert(
      fc.property(anyPlane, finitePoint, (pl, p) => {
        const P = G.point(point.normalize(point.create(), p));
        const expected = PGA.Vee(P, G.plane(plane.normalize(plane.create(), pl)))[0];
        expectClose([plane.signedDistance(pl, p)], [expected ?? Number.NaN]);
      }),
    );
  });

  it('es la distancia clásica, positiva hacia donde apunta la normal', () => {
    fc.assert(
      fc.property(nonZero, vec3, coord, (n, q, t) => {
        const pl = plane.fromNormalAndPoint(plane.create(), n, q);
        const len = Math.hypot(...n);
        // El punto q + t·n̂ está a distancia t, en el lado de la normal si t > 0.
        const p = point.fromVec3(
          point.create(),
          q.map((v, i) => v + (t * (n[i] ?? 0)) / len),
        );
        expectClose([plane.signedDistance(pl, p)], [t]);
        expectClose([plane.signedDistance(plane.flip(plane.create(), pl), p)], [-t]);
      }),
    );
  });

  it('un movimiento rígido aplicado a los tres puntos no la cambia', () => {
    fc.assert(
      fc.property(
        unitAxis,
        coord,
        vec3,
        unitPoint,
        unitPoint,
        unitPoint,
        finitePoint,
        (axis, theta, t, a, b, c, p) => {
          const pl = plane.join(plane.create(), a, b, c);
          fc.pre(Math.hypot(pl[0] ?? 0, pl[1] ?? 0, pl[2] ?? 0) > 0.5);
          const M = motor.fromRotationTranslation(
            motor.create(),
            [...axis.map((v) => v * Math.sin(theta / 2)), Math.cos(theta / 2)],
            t,
          );
          const move = (x: typeof p) => motor.sandwichPoint(point.create(), M, x);
          const moved = plane.join(plane.create(), move(a), move(b), move(c));
          expect(plane.signedDistance(moved, move(p))).toBeCloseTo(plane.signedDistance(pl, p), 2);
        },
      ),
    );
  });

  it('un punto proyectado con point.projectOntoPlane está a distancia 0', () => {
    fc.assert(
      fc.property(anyPlane, finitePoint, (pl, p) => {
        const q = point.projectOntoPlane(point.create(), p, pl);
        expect(Math.abs(plane.signedDistance(pl, q))).toBeLessThan(1e-3);
      }),
    );
  });
});
