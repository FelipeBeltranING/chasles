// Comprueba contra ganja.js las convenciones de docs/API.md (§2, §3 y apéndice A) antes de
// escribir el núcleo: si alguna de estas pruebas falla, el documento está mal.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Blade, fromGanja, GANJA_INDEX, LAYOUT, PGA, TO_GANJA, toGanja } from './ganja.js';

// ganja.js guarda los coeficientes en Float32Array: la tolerancia es la de float32.
const TOL = 1e-4;

function expectClose(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((a, i) => {
    const e = expected[i] ?? Number.NaN;
    expect(Math.abs(a - e), `componente ${i}: ${a} frente a ${e}`).toBeLessThanOrEqual(
      TOL * (1 + Math.abs(e)),
    );
  });
}

/** Punto [x, y, z, w] → [x/w, y/w, z/w]. */
function euclidean([x = 0, y = 0, z = 0, w = 1]: readonly number[]): number[] {
  return [x / w, y / w, z / w];
}

/** Rotación con cuaternión unitario [x, y, z, w]: v' = v + 2w(q×v) + 2q×(q×v). */
function rotateByQuat(q: readonly number[], v: readonly number[]): number[] {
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

const coord = fc.double({ min: -10, max: 10, noNaN: true });
const vec3 = fc.tuple(coord, coord, coord);
const unitAxis = vec3
  .filter((v) => Math.hypot(...v) > 0.1)
  .map((v) => {
    const n = Math.hypot(...v);
    return [v[0] / n, v[1] / n, v[2] / n] as const;
  });
const angle = fc.double({ min: -2 * Math.PI, max: 2 * Math.PI, noNaN: true });

/** Rotor de chasles según §3: q = (a·sin(θ/2), cos(θ/2)) y rotor = [s, −qx, −qy, −qz]. */
function rotorFromAxisAngle(axis: readonly number[], theta: number): number[] {
  const s = Math.sin(theta / 2);
  const [ax = 0, ay = 0, az = 0] = axis;
  return [Math.cos(theta / 2), -s * ax, -s * ay, -s * az];
}

describe('apéndice A: base de chasles frente a ganja.js', () => {
  it('ganja.js usa el orden de base esperado', () => {
    expect(PGA.describe().basis).toEqual(
      Object.keys(GANJA_INDEX).map((name) => (name === 's' ? '1' : name)),
    );
  });

  it.each(Object.keys(TO_GANJA) as Blade[])(
    '%s es el producto de sus vectores con el índice y signo de la tabla',
    (blade) => {
      const [index, sign] = TO_GANJA[blade];
      const vectors = blade === 's' ? [] : [...blade.slice(1)].map((d) => `e${d}` as Blade);
      const product = vectors.reduce(
        (acc, v) => PGA.Mul(acc, PGA.Coeff(TO_GANJA[v][0], 1)),
        PGA.Coeff(0, 1),
      );
      const expected = Array.from({ length: 16 }, (_, i) => (i === index ? sign : 0));
      expect(Array.from(product)).toEqual(expected);
    },
  );
});

describe('§3: puntos y planos', () => {
  it('el punto [x, y, z, 1] está en el plano [a, b, c, d] cuando ax + by + cz + d = 0', () => {
    fc.assert(
      fc.property(vec3, fc.tuple(coord, coord, coord, coord), (p, plane) => {
        const P = toGanja(LAYOUT.Point, [...p, 1]);
        const E = toGanja(LAYOUT.Plane, plane);
        const [a, b, c, d] = plane;
        const incidence = a * p[0] + b * p[1] + c * p[2] + d;
        // plano ∧ punto = (ax + by + cz + d)·e0123
        expectClose([PGA.Wedge(E, P)[15] ?? Number.NaN], [incidence]);
      }),
    );
  });
});

describe('§2 y §3: convenciones de movimiento', () => {
  it('el traslador [−tx/2, −ty/2, −tz/2] (escalar 1) traslada por +t', () => {
    fc.assert(
      fc.property(vec3, vec3, (p, t) => {
        const T = toGanja(
          LAYOUT.Translator,
          t.map((x) => -x / 2),
          1,
        );
        const moved = fromGanja(LAYOUT.Point, PGA.sw(T, toGanja(LAYOUT.Point, [...p, 1])));
        expectClose(euclidean(moved), [p[0] + t[0], p[1] + t[1], p[2] + t[2]]);
      }),
    );
  });

  it('girar +90° alrededor de Y lleva (1, 0, 0) a (0, 0, −1) (mano derecha, como three.js)', () => {
    const R = toGanja(LAYOUT.Rotor, rotorFromAxisAngle([0, 1, 0], Math.PI / 2));
    const moved = fromGanja(LAYOUT.Point, PGA.sw(R, toGanja(LAYOUT.Point, [1, 0, 0, 1])));
    expectClose(euclidean(moved), [0, 0, -1]);
  });

  it('el rotor gira igual que el cuaternión q = (−e23, −e31, −e12, s)', () => {
    fc.assert(
      fc.property(unitAxis, angle, vec3, (axis, theta, p) => {
        const rotor = rotorFromAxisAngle(axis, theta);
        const [s = 0, r23 = 0, r31 = 0, r12 = 0] = rotor;
        const q = [-r23, -r31, -r12, s];
        const R = toGanja(LAYOUT.Rotor, rotor);
        const moved = fromGanja(LAYOUT.Point, PGA.sw(R, toGanja(LAYOUT.Point, [...p, 1])));
        expectClose(euclidean(moved), rotateByQuat(q, p));
      }),
    );
  });

  it('mul(a, b) aplica primero b y luego a', () => {
    fc.assert(
      fc.property(unitAxis, angle, vec3, vec3, (axis, theta, t, p) => {
        const A = toGanja(LAYOUT.Rotor, rotorFromAxisAngle(axis, theta));
        const B = toGanja(
          LAYOUT.Translator,
          t.map((x) => -x / 2),
          1,
        );
        const P = toGanja(LAYOUT.Point, [...p, 1]);
        const composed = fromGanja(LAYOUT.Point, PGA.sw(PGA.Mul(A, B), P));
        const stepByStep = fromGanja(LAYOUT.Point, PGA.sw(A, PGA.sw(B, P)));
        expectClose(euclidean(composed), euclidean(stepByStep));
      }),
    );
  });

  it('un motor M = T·R cabe en los 8 componentes de §3 (el resto es 0)', () => {
    fc.assert(
      fc.property(unitAxis, angle, vec3, (axis, theta, t) => {
        const R = toGanja(LAYOUT.Rotor, rotorFromAxisAngle(axis, theta));
        const T = toGanja(
          LAYOUT.Translator,
          t.map((x) => -x / 2),
          1,
        );
        const M = PGA.Mul(T, R);
        const used = new Set<number>(LAYOUT.Motor.map((b) => TO_GANJA[b][0]));
        const rest = Array.from(M).filter((_, i) => !used.has(i));
        expectClose(rest, new Array(rest.length).fill(0));
      }),
    );
  });
});
