// Tests del módulo line: cada construcción frente a su fórmula de PGA en ganja.js (3D PGA
// Cheat Sheet) y frente a la geometría clásica.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as line from '../src/line.js';
import * as motor from '../src/motor.js';
import * as point from '../src/point.js';
import type { Line, Plane } from '../src/types.js';
import { fromGanja, LAYOUT, PGA, toGanja } from './ganja.js';
import {
  angle,
  anyLine,
  anyPlane,
  anyPoint,
  cross,
  dot,
  euclidean,
  expectClose,
  finitePoint,
  nonZero,
  planeAt,
  sub,
  vec3,
} from './helpers.js';

const G = {
  point: (p: ArrayLike<number>) => toGanja(LAYOUT.Point, p),
  line: (l: ArrayLike<number>) => toGanja(LAYOUT.Line, l),
  plane: (p: ArrayLike<number>) => toGanja(LAYOUT.Plane, p),
};

describe('creación y comparación', () => {
  it('create, fromValues, set, copy, clone, getDirection y getMoment', () => {
    expect(Array.from(line.create())).toEqual([0, 0, 0, 0, 0, 0]);
    const a = line.fromValues(1, 2, 3, 4, 5, 6);
    const b = line.clone(a);
    b[0] = 9;
    expect(a[0]).toBe(1);
    expect(Array.from(line.copy(line.create(), a))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(Array.from(line.set(line.create(), 6, 5, 4, 3, 2, 1))).toEqual([6, 5, 4, 3, 2, 1]);
    expect(line.getDirection([0, 0, 0], a)).toEqual([1, 2, 3]);
    expect(line.getMoment([0, 0, 0], a)).toEqual([4, 5, 6]);
  });

  it('scale y add', () => {
    const a = line.fromValues(1, 2, 3, 4, 5, 6);
    expect(Array.from(line.scale(line.create(), a, -2))).toEqual([-2, -4, -6, -8, -10, -12]);
    expect(Array.from(line.add(line.create(), a, a))).toEqual([2, 4, 6, 8, 10, 12]);
  });

  it('equals, exactEquals y str', () => {
    const a = line.fromValues(1000, 2, 3, 4, 5, 6);
    const b = line.fromValues(1000.0001, 2, 3, 4, 5, 6);
    expect(line.equals(a, b)).toBe(true);
    expect(line.exactEquals(a, b)).toBe(false);
    expect(line.exactEquals(a, line.clone(a))).toBe(true);
    expect(line.equals(a, line.fromValues(1000, 2, 3, 4, 5, 7))).toBe(false);
    expect(line.str(line.fromValues(1, 0, 0, 0, 0, -1))).toBe('Line(1, 0, 0 | 0, 0, -1)');
  });
});

describe('join: recta por dos puntos', () => {
  it('es b ∨ a de ganja.js (= −(a ∨ b)), también con puntos ideales', () => {
    fc.assert(
      fc.property(anyPoint, anyPoint, (a, b) => {
        const expected = fromGanja(LAYOUT.Line, PGA.Vee(G.point(b), G.point(a)));
        expectClose(line.join(line.create(), a, b), expected);
      }),
    );
  });

  it('pasa por los dos puntos y va de a hacia b', () => {
    fc.assert(
      fc.property(finitePoint, finitePoint, (a, b) => {
        const ab = sub(euclidean(b), euclidean(a));
        fc.pre(Math.hypot(...ab) > 0.5);
        const l = line.join(line.create(), a, b);
        expect(line.distanceToPoint(l, a)).toBeLessThan(1e-3);
        expect(line.distanceToPoint(l, b)).toBeLessThan(1e-3);
        // Dirección paralela a b − a y en el mismo sentido (salvo el signo de w_a·w_b).
        const d = line.getDirection([0, 0, 0], l);
        const sign = Math.sign((a[3] ?? 0) * (b[3] ?? 0));
        expect(Math.hypot(...cross(d, ab))).toBeLessThan(1e-2 * Math.hypot(...d));
        expect(sign * dot(d, ab)).toBeGreaterThan(0);
      }),
    );
  });

  it('girar alrededor de join(a, b) sigue la regla de la mano derecha con el pulgar de a a b', () => {
    fc.assert(
      fc.property(vec3, nonZero, angle, (a, v, theta) => {
        const pa = point.fromVec3(point.create(), a);
        const pb = point.fromVec3(point.create(), [a[0] + v[0], a[1] + v[1], a[2] + v[2]]);
        const axis = line.normalize(line.create(), line.join(line.create(), pa, pb));
        const n = Math.hypot(...v);
        const R = motor.fromAxisAngle(motor.create(), [v[0] / n, v[1] / n, v[2] / n], theta);
        const Ta = motor.fromTranslation(motor.create(), a);
        const Tm = motor.fromTranslation(motor.create(), [-a[0], -a[1], -a[2]]);
        const expected = motor.mul(motor.create(), Ta, motor.mul(motor.create(), R, Tm));
        expectClose(motor.fromScrew(motor.create(), axis, theta, 0), expected);
      }),
    );
  });

  it('del origen a (1, 0, 0) es el eje X', () => {
    const l = line.join(line.create(), point.create(), point.fromValues(1, 0, 0, 1));
    expect(Array.from(l)).toEqual(Array.from(line.axisX(line.create())));
  });
});

describe('meet: recta donde se cortan dos planos', () => {
  it('es a ∧ b de ganja.js', () => {
    fc.assert(
      fc.property(anyPlane, anyPlane, (a, b) => {
        const expected = fromGanja(LAYOUT.Line, PGA.Wedge(G.plane(a), G.plane(b)));
        expectClose(line.meet(line.create(), a, b), expected);
      }),
    );
  });

  it('está en los dos planos', () => {
    fc.assert(
      fc.property(anyPlane, anyPlane, (a, b) => {
        const l = line.meet(line.create(), a, b);
        const d = line.getDirection([0, 0, 0], l);
        const dd = dot(d, d);
        fc.pre(dd > 0.25); // planos no paralelos
        // Punto de la recta más cercano al origen: d × m / |d|².
        const q = cross(d, line.getMoment([0, 0, 0], l)).map((v) => v / dd);
        for (const plane of [a, b]) {
          expect(Math.abs(planeAt(plane, [...q, 1]))).toBeLessThan(1e-3);
          expect(Math.abs(dot(plane, d))).toBeLessThan(
            1e-3 * Math.sqrt(dd) * (1 + Math.hypot(plane[0] ?? 0, plane[1] ?? 0, plane[2] ?? 0)),
          );
        }
      }),
    );
  });

  it('x = 0 y y = 0 dan el eje Z', () => {
    const l = line.meet(
      line.create(),
      Float32Array.of(1, 0, 0, 0) as Plane,
      Float32Array.of(0, 1, 0, 0) as Plane,
    );
    expect(Array.from(l)).toEqual(Array.from(line.axisZ(line.create())));
  });

  it('cortar con un tercer plano da point.meet de los tres', () => {
    fc.assert(
      fc.property(anyPlane, anyPlane, anyPlane, (a, b, c) => {
        expectClose(
          point.meetLinePlane(point.create(), line.meet(line.create(), a, b), c),
          point.meet(point.create(), a, b, c),
        );
      }),
    );
  });
});

describe('fromPointDirection y ejes', () => {
  it('es la recta por p con dirección dir, con |d| = |dir|', () => {
    fc.assert(
      fc.property(finitePoint, nonZero, (p, dir) => {
        const l = line.fromPointDirection(line.create(), p, dir);
        expectClose(line.getDirection([0, 0, 0], l), dir);
        expect(line.distanceToPoint(l, p)).toBeLessThan(1e-3);
        const expected = line.join(
          line.create(),
          point.normalize(point.create(), p),
          point.direction(point.create(), dir[0], dir[1], dir[2]),
        );
        expectClose(l, expected);
      }),
    );
  });

  it('los ejes giran con la regla de la mano derecha: exp(−θ/2 · eje) = fromAxisAngle', () => {
    const axes = [
      [line.axisX(line.create()), [1, 0, 0]],
      [line.axisY(line.create()), [0, 1, 0]],
      [line.axisZ(line.create()), [0, 0, 1]],
    ] as const;
    fc.assert(
      fc.property(angle, (theta) => {
        for (const [l, v] of axes) {
          expectClose(
            motor.exp(motor.create(), line.scale(line.create(), l, -theta / 2)),
            motor.fromAxisAngle(motor.create(), v, theta),
          );
        }
      }),
    );
  });
});

describe('normalize', () => {
  it('deja |d| = 1 y es la misma recta', () => {
    fc.assert(
      fc.property(anyLine, finitePoint, (l, p) => {
        const n = line.normalize(line.create(), l);
        expect(Math.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0)).toBeCloseTo(1, 5);
        expectClose([line.distanceToPoint(n, p)], [line.distanceToPoint(l, p)]);
      }),
    );
  });
});

describe('distanceToPoint', () => {
  it('es ‖P̂ ∨ L̂‖ de ganja.js', () => {
    fc.assert(
      fc.property(anyLine, finitePoint, (l, p) => {
        const plane = fromGanja(
          LAYOUT.Plane,
          PGA.Vee(
            G.point(point.normalize(point.create(), p)),
            G.line(line.normalize(line.create(), l)),
          ),
        );
        expectClose(
          [line.distanceToPoint(l, p)],
          [Math.hypot(plane[0] ?? 0, plane[1] ?? 0, plane[2] ?? 0)],
        );
      }),
    );
  });

  it('es la distancia al punto más cercano de la recta', () => {
    fc.assert(
      fc.property(nonZero, vec3, finitePoint, (d, q, p) => {
        const l = Float32Array.of(...d, ...cross(q, d)) as Line;
        const x = sub(euclidean(p), q);
        const t = dot(x, d) / dot(d, d);
        const expected = Math.hypot(x[0] - t * d[0], x[1] - t * d[1], x[2] - t * d[2]);
        expectClose([line.distanceToPoint(l, p)], [expected]);
      }),
    );
  });
});

describe('angle', () => {
  it('cumple cos θ = −L̂₁·L̂₂ (Cheat Sheet) con ganja.js', () => {
    fc.assert(
      fc.property(anyLine, anyLine, (a, b) => {
        const A = G.line(line.normalize(line.create(), a));
        const B = G.line(line.normalize(line.create(), b));
        const cos = -(PGA.Mul(A, B)[0] ?? Number.NaN);
        expectClose([Math.cos(line.angle(a, b))], [cos]);
      }),
    );
  });

  it('va de 0 a π: 0 con la misma dirección, π con la contraria, π/2 entre ejes', () => {
    fc.assert(
      fc.property(anyLine, anyLine, (a, b) => {
        const t = line.angle(a, b);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(Math.PI);
        expect(line.angle(a, a)).toBeCloseTo(0, 6);
        expect(line.angle(a, line.scale(line.create(), a, -3))).toBeCloseTo(Math.PI, 6);
      }),
    );
    expect(line.angle(line.axisX(line.create()), line.axisY(line.create()))).toBeCloseTo(
      Math.PI / 2,
      12,
    );
  });
});
