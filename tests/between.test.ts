// Tests de motor.betweenPoints, betweenPlanes y betweenLines: el motor M que lleva a hasta b,
// M·a·M̃ = b. Se comprueban por tres caminos: el sándwich, la geometría (ángulo, avance y eje del
// tornillo) y ganja.js en doble precisión con la forma cerrada √(b/a) = normalize(1 + b·a⁻¹).
import * as fc from 'fast-check';
import Algebra, { type Multivector, type PgaAlgebra } from 'ganja.js';
import { describe, expect, it } from 'vitest';
import * as line from '../src/line.js';
import * as motor from '../src/motor.js';
import * as plane from '../src/plane.js';
import * as point from '../src/point.js';
import type { Line, Motor, Plane, Point } from '../src/types.js';
import { type Blade, fromGanja, LAYOUT, TO_GANJA } from './ganja.js';
import {
  angle,
  anyLine,
  anyPlane,
  coord,
  cross,
  dot,
  euclidean,
  expectClose,
  finitePoint,
  nonZero,
  sub,
  unitAxis,
  vec3,
} from './helpers.js';

type Vec = ArrayLike<number>;
type Pair<T> = readonly [T, T];
type Triple = [number, number, number];

const RUNS = { numRuns: 500 };
const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------------------------
// Tolerancia. Con c = cos(θ/2), θ = ángulo entre a y b, y u = 2⁻²⁴ (redondeo de Float32):
//  · 1 + b·a⁻¹ tiene tamaño 2c, así que el redondeo de las entradas (~u) sale dividido entre c.
//    En particular, si |a| y |b| son 1 salvo ~u, el ángulo sale con un error ~u·tan(θ/2).
//  · El eje puede estar a una distancia ~escala/c del origen, y ese error de ángulo mueve la parte
//    ideal (y δ o el momento de b) en ~u·escala/c². Las funciones usan |a||b| en vez de 1, que
//    quita ese error de ángulo: queda el redondeo de un eje lejano, ~u·escala/c.
// Lejos de 180° son unas pocas u; a 179°, 1/c ≈ 115. K es el margen sobre ese primer orden.
// ---------------------------------------------------------------------------------------------
const U = 2 ** -24;
const K = 8;

/** Tamaño de las coordenadas que intervienen: δ del plano o momento de la recta. */
const ideal = (x: Vec) => (x.length === 4 ? Math.abs(x[3] ?? Number.NaN) : norm(x, 3));

/** Tolerancia de la parte euclidiana y de la parte ideal para llevar `a` hasta `b`. */
function tolerance(a: Vec, b: Vec): { euclidean: number; ideal: number } {
  const c = Math.cos(angleBetween(a, b) / 2);
  return { euclidean: (K * U) / c, ideal: (K * U * (1 + ideal(a) + ideal(b))) / c };
}

/** Norma de los componentes desde `from` hasta `to` (sin incluirlo). */
function norm(v: Vec, from = 0, to = v.length): number {
  return Math.hypot(...Array.from(v).slice(from, to));
}

/** Ángulo entre normales o direcciones, en [0, π]; con atan2, preciso también cerca de 0 y π. */
const angleBetween = (a: Vec, b: Vec) => Math.atan2(norm(cross(a, b)), dot(a, b));

/** |actual − expected| ≤ tol en los componentes desde `from` hasta `to`; un NaN no pasa. */
function expectWithin(actual: Vec, expected: Vec, from: number, to: number, tol: number): void {
  const diff = Array.from(actual, (x, i) => x - (expected[i] ?? Number.NaN));
  const what = `[${Array.from(actual)}] frente a [${Array.from(expected)}]`;
  expect(actual).toHaveLength(expected.length);
  expect(norm(diff, from, to), what).toBeLessThanOrEqual(tol);
}

/** Motor normalizado (|r| = 1 y r·d = 0) con s ≥ 0. */
function expectNormalized(m: Motor): void {
  const rd = m[0] * m[7] - m[1] * m[4] - m[2] * m[5] - m[3] * m[6];
  expect(Math.abs(norm(m, 0, 4) - 1)).toBeLessThanOrEqual(4 * U);
  // d puede ser grande (eje lejano), y su redondeo es relativo a |d|.
  expect(Math.abs(rd)).toBeLessThanOrEqual(8 * U * (1 + norm(m, 4, 8)));
  expect(m[0]).toBeGreaterThanOrEqual(0);
}

/** Mismo movimiento que `expected` (M y −M lo son), con la tolerancia de llevar `a` hasta `b`. */
function expectMotor(m: Motor, expected: Vec, a: Vec, b: Vec): void {
  const e = Array.from(expected);
  const same = e.slice(0, 4).reduce((sum, x, i) => sum + x * (m[i] ?? Number.NaN), 0) >= 0;
  const signed = same ? e : e.map((x) => -x);
  const tol = tolerance(a, b);
  expectWithin(m, signed, 0, 4, tol.euclidean);
  expectWithin(m, signed, 4, 8, tol.ideal);
}

/** Comprueba M·a·M̃ = b (con la orientación) y que M está normalizado. */
function expectTakes(m: Motor, a: Plane | Line, b: Plane | Line): void {
  expectNormalized(m);
  const moved =
    a.length === 4
      ? motor.sandwichPlane(plane.create(), m, a as Plane)
      : motor.sandwichLine(line.create(), m, a as Line);
  const tol = tolerance(a, b);
  expectWithin(moved, b, 0, 3, tol.euclidean);
  expectWithin(moved, b, 3, b.length, tol.ideal);
}

// --- Funciones que se prueban, con `out` lleno de basura para ver que se escribe entero --------
const garbage = () => motor.fromValues(9, 9, 9, 9, 9, 9, 9, 9);
const points = (a: Point, b: Point) => motor.betweenPoints(garbage(), a, b);
const planes = (a: Plane, b: Plane) => motor.betweenPlanes(garbage(), a, b);
const lines = (a: Line, b: Line) => motor.betweenLines(garbage(), a, b);

/** Ángulo, avance (con el signo del eje) y eje del tornillo de `m`. */
function screwOf(m: Motor): { theta: number; slide: number; axis: Line } {
  const params = [0, 0];
  const axis = motor.getScrew(line.create(), params, m);
  return { theta: params[0] ?? Number.NaN, slide: params[1] ?? Number.NaN, axis };
}

// --- Oráculo: ganja.js en Float64 (el PGA de ganja.ts trabaja en Float32) ----------------------
const G64 = (
  Algebra as unknown as (options: {
    p: number;
    q: number;
    r: number;
    baseType: Float64ArrayConstructor;
  }) => PgaAlgebra
)({ p: 3, q: 0, r: 1, baseType: Float64Array });

const g64 = (layout: readonly Blade[], values: Vec): Multivector =>
  G64.Coeff(
    ...layout.flatMap((blade, i) => {
      const [index, sign] = TO_GANJA[blade];
      return [index, sign * (values[i] ?? Number.NaN)];
    }),
  );

/**
 * √(b/a) = normalize(1 + b·a⁻¹). Con X·X̃ = α + β·I, normalizar es multiplicar por
 * (α + β·I)^(−½) = α^(−½)·(1 − (β/2α)·I): quita a la vez la escala y el residuo de Study.
 */
function oracle(layout: readonly Blade[], a: Vec, b: Vec): number[] {
  const A = g64(layout, a);
  const inverse = G64.Mul(A, 1 / (G64.Mul(A, A)[0] ?? Number.NaN)); // a² es un escalar
  const X = G64.Add(G64.Mul(g64(layout, b), inverse), G64.Coeff(0, 1));
  const N = G64.Mul(X, G64.Reverse(X));
  const alpha = N[0] ?? Number.NaN;
  const beta = N[15] ?? Number.NaN;
  const k = 1 / Math.sqrt(alpha);
  return fromGanja(
    LAYOUT.Motor,
    G64.Mul(X, G64.Coeff(0, k, TO_GANJA.e0123[0], (-k * beta) / (2 * alpha))),
  );
}

/** Los mismos datos con norma 1 (y d·m = 0) en doble precisión, sin el redondeo de Float32. */
function polish(x: Vec): number[] {
  const n = norm(x, 0, 3);
  const v = Array.from(x, (c) => c / n);
  if (v.length === 4) return v;
  const d = v.slice(0, 3);
  const m = v.slice(3);
  const dm = dot(d, m);
  return [...d, ...m.map((mi, i) => mi - dm * (d[i] ?? Number.NaN))];
}

const pointOracle = (a: Point, b: Point) =>
  oracle(LAYOUT.Point, [...euclidean(a), 1], [...euclidean(b), 1]);
const planeOracle = (a: Plane, b: Plane) => oracle(LAYOUT.Plane, polish(a), polish(b));
const lineOracle = (a: Line, b: Line) => oracle(LAYOUT.Line, polish(a), polish(b));

// --- Generadores -------------------------------------------------------------------------------
const planeOf = (n: Vec, p: Vec) => plane.fromNormalAndPoint(plane.create(), n, p);
const lineOf = (d: Vec, p: Vec) =>
  line.fromPointDirection(line.create(), point.fromVec3(point.create(), p), d);

const unitPlane = anyPlane.map((p) => plane.normalize(plane.create(), p));
const unitLine = anyLine.map((l) => line.normalize(line.create(), l));
const notOpposite = ([a, b]: Pair<Vec>) => angleBetween(a, b) <= 179 * DEG;
const planePair = fc.tuple(unitPlane, unitPlane).filter(notOpposite);
const linePair = fc.tuple(unitLine, unitLine).filter(notOpposite);

const along = (p: Vec, u: Vec, k: number): Triple => [
  (p[0] ?? 0) + k * (u[0] ?? 0),
  (p[1] ?? 0) + k * (u[1] ?? 0),
  (p[2] ?? 0) + k * (u[2] ?? 0),
];

/** Eje unitario u y dos vectores unitarios: e ⟂ u, y f = e girado `theta` alrededor de u. */
const hinge = (theta: fc.Arbitrary<number>) =>
  fc
    .tuple(unitAxis, nonZero, theta)
    .filter(([u, v]) => norm(cross(u, v)) > 0.3)
    .map(([u, v, t]) => {
      const c = cross(u, v);
      const e: Triple = along([0, 0, 0], c, 1 / norm(c));
      const f = along(along([0, 0, 0], e, Math.cos(t)), cross(u, e), Math.sin(t));
      return { u, e, f, theta: t };
    });

const between = (min: number, max: number) => fc.double({ min, max, noNaN: true });
/** De 150° a 179°, con más casos pegados a 179°. */
const nearOpposite = between(0, 1).map((t) => (180 - 30 ** t) * DEG);
/** Ángulos diminutos (de 1e-8 a 1e-2 rad): el eje está lejísimos, pero M es casi una traslación. */
const tiny = between(-8, -2).map((e) => 10 ** e);

const rigidMotor = fc
  .tuple(unitAxis, angle, vec3)
  .map(([axis, theta, t]) =>
    motor.mul(
      motor.create(),
      motor.fromTranslation(motor.create(), t),
      motor.fromAxisAngle(motor.create(), axis, theta),
    ),
  );

// -----------------------------------------------------------------------------------------------

describe('oráculo en doble precisión', () => {
  it('ganja.js calcula de verdad en Float64', () => {
    expect(G64.Mul(G64.Coeff(0, 1 / 3), G64.Coeff(0, 1))[0]).toBe(1 / 3);
  });
});

describe('betweenPoints', () => {
  it('es la traslación pura b − a, normalizada, y lleva a hasta b, para cualquier peso', () => {
    fc.assert(
      fc.property(finitePoint, finitePoint, (a, b) => {
        const m = points(a, b);
        expectNormalized(m);
        expectClose(m, motor.fromTranslation(motor.create(), sub(euclidean(b), euclidean(a))));
        expectClose(euclidean(motor.sandwichPoint(point.create(), m, a)), euclidean(b));
      }),
      RUNS,
    );
  });

  it('es √(b/a) de ganja.js en Float64', () => {
    fc.assert(
      fc.property(finitePoint, finitePoint, (a, b) => {
        expectClose(points(a, b), pointOracle(a, b));
      }),
      RUNS,
    );
  });

  it('a mano: de (1, 2, 3) a (4, 6, 8)/2, también con w negativo', () => {
    // (4, 6, 8)/2 = (2, 3, 4); b − a = (1, 1, 1); la parte ideal es −½·(1, 1, 1).
    const expected = [1, 0, 0, 0, -0.5, -0.5, -0.5, 0];
    const a = point.fromValues(1, 2, 3, 1);
    expectClose(points(a, point.fromValues(4, 6, 8, 2)), expected);
    // (−2, −3, −4, −1) es el mismo punto: los pesos de signo opuesto no cambian el resultado.
    expectClose(points(a, point.fromValues(-2, -3, -4, -1)), expected);
    expectClose(points(point.fromValues(-1, -2, -3, -1), point.fromValues(4, 6, 8, 2)), expected);
  });

  it('a = b da la identidad', () => {
    fc.assert(
      fc.property(finitePoint, (a) => {
        expectClose(points(a, a), motor.create());
      }),
    );
  });
});

describe('betweenPlanes', () => {
  it('M·a·M̃ = b con la orientación, |r| = 1, r·d = 0 y s ≥ 0', () => {
    fc.assert(
      fc.property(planePair, ([a, b]) => {
        expectTakes(planes(a, b), a, b);
      }),
      RUNS,
    );
  });

  it('es √(b/a) de ganja.js en Float64', () => {
    fc.assert(
      fc.property(planePair, ([a, b]) => {
        expectMotor(planes(a, b), planeOracle(a, b), a, b);
      }),
      RUNS,
    );
  });

  it('gira alrededor de la recta común el ángulo entre las normales, sin avanzar', () => {
    fc.assert(
      fc.property(hinge(between(0.1, 3)), vec3, ({ u, e, f, theta }, p) => {
        const a = planeOf(e, p);
        const b = planeOf(f, p);
        const screw = screwOf(planes(a, b));
        expectClose([screw.theta, screw.slide], [theta, 0]);
        // La recta común pasa por p con dirección u = n_a × n_b: el giro va de a hacia b.
        expectClose(screw.axis, lineOf(u, p));
      }),
      RUNS,
    );
  });

  it('paralelos con la misma orientación: traslación pura a lo largo de la normal', () => {
    fc.assert(
      fc.property(unitAxis, coord, coord, (n, da, db) => {
        const a = Float32Array.of(...n, da) as Plane;
        const b = Float32Array.of(...n, db) as Plane;
        const m = planes(a, b);
        expectTakes(m, a, b);
        // n·x = −δ: para pasar de −δa a −δb se avanza δa − δb.
        expectClose(m, motor.fromTranslation(motor.create(), along([0, 0, 0], n, da - db)));
      }),
    );
  });

  it('casi paralelos: sigue siendo preciso aunque la recta común esté lejísimos', () => {
    fc.assert(
      fc.property(hinge(tiny), vec3, vec3, ({ e, f }, p, q) => {
        const a = planeOf(e, p);
        const b = planeOf(f, q);
        const m = planes(a, b);
        expectTakes(m, a, b);
        expectMotor(m, planeOracle(a, b), a, b);
      }),
      RUNS,
    );
  });

  it('casi opuestos (de 150° a 179°)', () => {
    fc.assert(
      fc.property(hinge(nearOpposite), vec3, vec3, ({ e, f }, p, q) => {
        const a = planeOf(e, p);
        const b = planeOf(f, q);
        const m = planes(a, b);
        expectTakes(m, a, b);
        expectMotor(m, planeOracle(a, b), a, b);
      }),
      RUNS,
    );
  });

  it('a mano: de z = 1 a z = 4 es la traslación (0, 0, 3)', () => {
    // Planos [0, 0, 1, −1] y [0, 0, 1, −4]: δa − δb = 3; parte ideal −½·(0, 0, 3).
    const m = planes(plane.fromValues(0, 0, 1, -1), plane.fromValues(0, 0, 1, -4));
    expectClose(m, [1, 0, 0, 0, 0, 0, -1.5, 0]);
  });

  it('a mano: de x = 1 a y = 2 es un giro de 90° alrededor de la recta x = 1, y = 2', () => {
    // Eje: dirección (1, 0, 0) × (0, 1, 0) = (0, 0, 1) por (1, 2, 0); momento
    // (1, 2, 0) × (0, 0, 1) = (2, −1, 0). M = cos 45° − sen 45°·L = √½·(1 − e12 − 2·e01 + e02).
    const h = Math.SQRT1_2;
    const m = planes(plane.fromValues(1, 0, 0, -1), plane.fromValues(0, 1, 0, -2));
    expectClose(m, [h, 0, 0, -h, -2 * h, h, 0, 0]);
  });

  it('a mano: ángulo obtuso con cos θ = −3/5', () => {
    // De (1, 0, 0) a (−3/5, 4/5, 0), por el origen: cos(θ/2) = √((1 − 3/5)/2) = 1/√5 y
    // sen(θ/2) = √((1 + 3/5)/2) = 2/√5, alrededor de +z.
    const h = 1 / Math.sqrt(5);
    const m = planes(plane.fromValues(1, 0, 0, 0), plane.fromValues(-0.6, 0.8, 0, 0));
    expectClose(m, [h, 0, 0, -2 * h, 0, 0, 0, 0]);
  });

  it('a = b da la identidad', () => {
    fc.assert(
      fc.property(unitPlane, (a) => {
        expectMotor(planes(a, a), motor.create(), a, a);
      }),
    );
  });
});

describe('betweenLines', () => {
  it('M·a·M̃ = b con el sentido, |r| = 1, r·d = 0 y s ≥ 0', () => {
    fc.assert(
      fc.property(linePair, ([a, b]) => {
        expectTakes(lines(a, b), a, b);
      }),
      RUNS,
    );
  });

  it('es √(b/a) de ganja.js en Float64', () => {
    fc.assert(
      fc.property(linePair, ([a, b]) => {
        expectMotor(lines(a, b), lineOracle(a, b), a, b);
      }),
      RUNS,
    );
  });

  it('es el tornillo de la perpendicular común: ángulo entre direcciones y distancia', () => {
    fc.assert(
      fc.property(
        hinge(between(0.1, 3)),
        vec3,
        coord,
        coord,
        coord,
        ({ u, e, f, theta }, p, d, i, j) => {
          // a pasa por p y b por p + d·u; el punto que define cada recta se corre a lo largo de ella.
          const a = lineOf(e, along(p, e, i));
          const b = lineOf(f, along(along(p, u, d), f, j));
          const screw = screwOf(lines(a, b));
          // El eje sale orientado como d_a × d_b, y el avance lleva signo respecto a él.
          expectClose([screw.theta, screw.slide], [theta, d]);
          expectClose(screw.axis, lineOf(u, p));
        },
      ),
      RUNS,
    );
  });

  it('rectas que se cortan: giro puro, y el punto de corte no se mueve', () => {
    fc.assert(
      fc.property(hinge(between(0.1, 3)), vec3, ({ e, f }, p) => {
        const m = lines(lineOf(e, p), lineOf(f, p));
        expectClose([screwOf(m).slide], [0]);
        expectClose(motor.sandwichVec3([0, 0, 0], m, p), p);
      }),
    );
  });

  it('paralelas con el mismo sentido: traslación pura perpendicular a ellas', () => {
    fc.assert(
      fc.property(unitAxis, vec3, vec3, (d, p, q) => {
        const a = lineOf(d, p);
        const b = lineOf(d, q);
        const m = lines(a, b);
        expectTakes(m, a, b);
        const gap = sub(q, p);
        const v = along(gap, d, -dot(gap, d)); // quita lo que va a lo largo de las rectas
        expectClose(m, motor.fromTranslation(motor.create(), v));
      }),
    );
  });

  it('casi paralelas: sigue siendo preciso aunque la perpendicular común esté lejísimos', () => {
    fc.assert(
      fc.property(hinge(tiny), vec3, vec3, ({ e, f }, p, q) => {
        const a = lineOf(e, p);
        const b = lineOf(f, q);
        const m = lines(a, b);
        expectTakes(m, a, b);
        expectMotor(m, lineOracle(a, b), a, b);
      }),
      RUNS,
    );
  });

  it('casi opuestas (de 150° a 179°)', () => {
    fc.assert(
      fc.property(hinge(nearOpposite), vec3, vec3, ({ e, f }, p, q) => {
        const a = lineOf(e, p);
        const b = lineOf(f, q);
        const m = lines(a, b);
        expectTakes(m, a, b);
        expectMotor(m, lineOracle(a, b), a, b);
      }),
      RUNS,
    );
  });

  it('a mano: del eje X a la paralela al eje Y por (0, 0, 5)', () => {
    // Tornillo de 90° alrededor de Z con avance 5: √½·(1 − e12)·(1 − 5/2·e03)
    // = √½·(1 − e12 − 5/2·e03 + 5/2·e12·e03), y e12·e03 = e0123.
    const h = Math.SQRT1_2;
    const m = lines(line.axisX(line.create()), lineOf([0, 1, 0], [0, 0, 5]));
    expectClose(m, [h, 0, 0, -h, 0, 0, -2.5 * h, 2.5 * h]);
  });

  it('a mano: con la recta b debajo, el avance es negativo', () => {
    // Lo mismo con b por (0, 0, −5): el giro no cambia (de X a Y) y el avance es −5.
    const h = Math.SQRT1_2;
    const m = lines(line.axisX(line.create()), lineOf([0, 1, 0], [0, 0, -5]));
    expectClose(m, [h, 0, 0, -h, 0, 0, 2.5 * h, -2.5 * h]);
    expectClose([screwOf(m).slide], [-5]);
  });

  it('a mano: del eje Z a su paralela por (3, 4, 7) es la traslación (3, 4, 0)', () => {
    // El 7 va a lo largo de la recta y no cuenta; parte ideal −½·(3, 4, 0).
    const m = lines(line.axisZ(line.create()), lineOf([0, 0, 1], [3, 4, 7]));
    expectClose(m, [1, 0, 0, 0, -1.5, -2, 0, 0]);
  });

  it('a = b da la identidad', () => {
    fc.assert(
      fc.property(unitLine, (a) => {
        expectMotor(lines(a, a), motor.create(), a, a);
      }),
    );
  });
});

describe('orientaciones opuestas', () => {
  // Hay infinitas respuestas: basta con que M sea un motor normalizado y lleve a hasta b.
  const check = (a: Plane | Line, b: Plane | Line, s = 1, t = 1) => {
    // Se calcula con s·a y t·b, y se comprueba con a y b.
    const [sa, tb] = [a.map((x) => x * s), b.map((x) => x * t)];
    const m = a.length === 4 ? planes(sa as Plane, tb as Plane) : lines(sa as Line, tb as Line);
    expectNormalized(m);
    const moved =
      a.length === 4
        ? motor.sandwichPlane(plane.create(), m, a as Plane)
        : motor.sandwichLine(line.create(), m, a as Line);
    const tol = K * U * (1 + ideal(a) + ideal(b));
    expectWithin(moved, b, 0, 3, K * U);
    expectWithin(moved, b, 3, b.length, tol);
  };

  /** Lo que le falta a θ para llegar a 180°: nada, o de 1e-9 a 1,7e-3 rad (menos de 0,1°). */
  const gap = fc.oneof(
    fc.constant(0),
    between(-9, Math.log10(1.7e-3)).map((e) => 10 ** e),
  );

  it('a menos de 0,1° de la opuesta, M·a·M̃ = b sin perder precisión', () => {
    fc.assert(
      fc.property(hinge(gap.map((g) => Math.PI - g)), vec3, vec3, ({ e, f }, p, q) => {
        check(planeOf(e, p), planeOf(f, q));
        check(lineOf(e, p), lineOf(f, q));
      }),
      RUNS,
    );
  });

  it('a = −b exacto, también con los ejes de coordenadas', () => {
    const axes = [-1, 1].flatMap((k) => [
      [k, 0, 0],
      [0, k, 0],
      [0, 0, k],
    ]);
    const direction = fc.oneof(
      fc.constantFrom(...axes),
      unitAxis.map((u) => [...u]),
    );
    fc.assert(
      fc.property(direction, vec3, vec3, (d, p, q) => {
        const back = d.map((x) => -x);
        check(planeOf(d, p), planeOf(back, p)); // el mismo plano, dado la vuelta
        check(planeOf(d, p), planeOf(back, q));
        check(lineOf(d, p), lineOf(back, p)); // la misma recta, dada la vuelta
        check(lineOf(d, p), lineOf(back, q));
      }),
      RUNS,
    );
  });

  it('también sin normalizar', () => {
    const size = between(0.1, 10);
    fc.assert(
      fc.property(unitAxis, vec3, vec3, size, size, (d, p, q, s, t) => {
        const back = d.map((x) => -x);
        check(planeOf(d, p), planeOf(back, q), s, t);
        check(lineOf(d, p), lineOf(back, q), s, t);
      }),
      RUNS,
    );
  });

  it('a mano: dar la vuelta al eje Z es media vuelta alrededor de un eje perpendicular', () => {
    // u = (0, 0, 1): el eje elegido es u × x = (0, 1, 0), es decir, M = −e31.
    const z = line.axisZ(line.create());
    expectClose(lines(z, lineOf([0, 0, -1], [0, 0, 0])), [0, 0, -1, 0, 0, 0, 0, 0]);
  });
});

describe('propiedades comunes a los tres', () => {
  it('planos y rectas sin normalizar dan el mismo motor que normalizados', () => {
    const size = between(-18, 18).map((e) => 10 ** e); // el producto no cabe en Float32
    const scaled = <T extends Float32Array>(x: T, k: number) => x.map((c) => c * k) as T;
    fc.assert(
      fc.property(planePair, linePair, size, size, ([a, b], [k, l], s, t) => {
        expectMotor(planes(scaled(a, s), scaled(b, t)), planes(a, b), a, b);
        expectMotor(lines(scaled(k, s), scaled(l, t)), lines(k, l), k, l);
      }),
      RUNS,
    );
  });

  it('ir de b a a es el reverso de ir de a a b', () => {
    const reverse = (m: Motor) => motor.reverse(motor.create(), m);
    fc.assert(
      fc.property(finitePoint, finitePoint, planePair, linePair, (p, q, [a, b], [k, l]) => {
        expectClose(points(q, p), reverse(points(p, q)));
        expectMotor(planes(b, a), reverse(planes(a, b)), a, b);
        expectMotor(lines(l, k), reverse(lines(k, l)), k, l);
      }),
    );
  });

  it('no depende del sistema de referencia: between(G·a, G·b) = G·between(a, b)·G̃', () => {
    fc.assert(
      fc.property(rigidMotor, planePair, linePair, (g, [a, b], [k, l]) => {
        const conjugate = (m: Motor) =>
          motor.mul(
            motor.create(),
            motor.mul(motor.create(), g, m),
            motor.reverse(motor.create(), g),
          );
        const movePlane = (p: Plane) => motor.sandwichPlane(plane.create(), g, p);
        const moveLine = (x: Line) => motor.sandwichLine(line.create(), g, x);
        fc.pre(angleBetween(a, b) < 150 * DEG && angleBetween(k, l) < 150 * DEG);
        const [ga, gb, gk, gl] = [movePlane(a), movePlane(b), moveLine(k), moveLine(l)];
        const scale = 1 + ideal(a) + ideal(b) + ideal(k) + ideal(l) + norm(g, 4, 8);
        const check = (actual: Motor, expected: Motor) => {
          expectWithin(actual, expected, 0, 4, 1e-5);
          expectWithin(actual, expected, 4, 8, 1e-5 * scale);
        };
        check(planes(ga, gb), conjugate(planes(a, b)));
        check(lines(gk, gl), conjugate(lines(k, l)));
      }),
    );
  });

  it('devuelve out, no modifica las entradas y no depende de lo que hubiera en out', () => {
    fc.assert(
      fc.property(finitePoint, finitePoint, planePair, linePair, (p, q, [a, b], [k, l]) => {
        const inputs = [p, q, a, b, k, l];
        const before = inputs.map((x) => Array.from(x));
        const out = garbage();
        const clean = motor.create();
        expect(motor.betweenPoints(out, p, q)).toBe(out);
        expect(Array.from(out)).toEqual(Array.from(motor.betweenPoints(clean, p, q)));
        expect(motor.betweenPlanes(out, a, b)).toBe(out);
        expect(Array.from(out)).toEqual(Array.from(motor.betweenPlanes(clean, a, b)));
        expect(motor.betweenLines(out, k, l)).toBe(out);
        expect(Array.from(out)).toEqual(Array.from(motor.betweenLines(clean, k, l)));
        expect(inputs.map((x) => Array.from(x))).toEqual(before);
      }),
    );
  });

  it('un NaN en cualquier componente de la entrada llega a la salida, sin excepciones', () => {
    const withNaN = <T extends Float32Array>(x: T, i: number): T => {
      const copy = Float32Array.from(x) as T;
      copy[i] = Number.NaN;
      return copy;
    };
    const check = <T extends Float32Array>(f: (a: T, b: T) => Motor, a: T, b: T) => {
      for (let i = 0; i < a.length; i++) {
        expect(f(withNaN(a, i), b).some(Number.isNaN), `NaN en a[${i}]`).toBe(true);
        expect(f(a, withNaN(b, i)).some(Number.isNaN), `NaN en b[${i}]`).toBe(true);
      }
    };
    check(points, point.fromValues(1, 2, 3, 1), point.fromValues(4, 5, 6, 2));
    check(planes, plane.fromValues(1, 0, 0, -1), plane.fromValues(0, 1, 0, -2));
    check(planes, plane.fromValues(0, 0, 1, -1), plane.fromValues(0, 0, 1, -4)); // paralelos
    check(lines, lineOf([1, 0, 0], [0, 1, 2]), lineOf([0, 1, 0], [3, 0, 5]));
    check(lines, lineOf([0, 0, 1], [0, 1, 0]), lineOf([0, 0, 1], [3, 4, 0])); // paralelas
  });
});
