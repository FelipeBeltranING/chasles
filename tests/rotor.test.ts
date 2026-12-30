// Tests del módulo rotor: frente a ganja.js (producto, reverso, exp y sándwich exactos, incluso
// sin normalizar) y frente al motor (el rotor debe hacer lo mismo que un motor sin traslación).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as line from '../src/line.js';
import * as motor from '../src/motor.js';
import * as plane from '../src/plane.js';
import * as point from '../src/point.js';
import * as rotor from '../src/rotor.js';
import type { Line, Rotor } from '../src/types.js';
import { fromGanja, LAYOUT, PGA, toGanja } from './ganja.js';
import {
  angle,
  anyLine,
  anyPlane,
  anyPoint,
  expectClose,
  rotateByQuat,
  unitAxis,
  vec3,
} from './helpers.js';

const G = {
  rotor: (r: ArrayLike<number>) => toGanja(LAYOUT.Rotor, r),
  point: (p: ArrayLike<number>) => toGanja(LAYOUT.Point, p),
  line: (l: ArrayLike<number>) => toGanja(LAYOUT.Line, l),
  plane: (p: ArrayLike<number>) => toGanja(LAYOUT.Plane, p),
};

const small = fc.double({ min: -2, max: 2, noNaN: true });
/** Cualquier rotor: 4 números al azar, normalizado o no. */
const anyRotor = fc
  .array(small, { minLength: 4, maxLength: 4 })
  .map((v) => Float32Array.from(v) as Rotor);
/** Rotor normalizado (un giro de verdad). */
const unitRotor = fc
  .tuple(unitAxis, angle)
  .map(([a, t]) => rotor.fromAxisAngle(rotor.create(), a, t));
/** Bivector euclidiano [b | 0, 0, 0]. */
const euclideanBivector = vec3.map((b) => Float32Array.of(...b, 0, 0, 0) as Line);
/** Rotor como motor sin traslación. */
const asMotor = (r: ArrayLike<number>) => motor.fromRotor(motor.create(), r as Rotor);

/** Igualdad de giros salvo signo (R y −R son el mismo giro). */
function expectSameRotation(actual: ArrayLike<number>, expected: ArrayLike<number>): void {
  const sign =
    (actual[0] ?? 0) * (expected[0] ?? 0) +
      (actual[1] ?? 0) * (expected[1] ?? 0) +
      (actual[2] ?? 0) * (expected[2] ?? 0) +
      (actual[3] ?? 0) * (expected[3] ?? 0) <
    0
      ? -1
      : 1;
  expectClose(
    Array.from(actual, (v) => v * sign),
    expected,
  );
}

describe('creación, cuaterniones y comparación', () => {
  it('create, identity, fromValues, set, copy, clone y str', () => {
    expect(Array.from(rotor.create())).toEqual([1, 0, 0, 0]);
    const a = rotor.fromValues(1, 2, 3, 4);
    const b = rotor.clone(a);
    b[0] = 9;
    expect(a[0]).toBe(1);
    expect(Array.from(rotor.copy(rotor.create(), a))).toEqual([1, 2, 3, 4]);
    expect(Array.from(rotor.set(rotor.create(), 4, 3, 2, 1))).toEqual([4, 3, 2, 1]);
    expect(Array.from(rotor.identity(a))).toEqual([1, 0, 0, 0]);
    expect(rotor.str(rotor.fromValues(1, 0, -0.5, 0))).toBe('Rotor(1, 0, -0.5, 0)');
  });

  it('equals y exactEquals', () => {
    const a = rotor.fromValues(0.5, 0.5, 0.5, 0.5);
    expect(rotor.equals(a, rotor.fromValues(0.5, 0.5, 0.5, 0.5000001))).toBe(true);
    expect(rotor.exactEquals(a, rotor.fromValues(0.5, 0.5, 0.5, 0.5000001))).toBe(false);
    expect(rotor.equals(a, rotor.fromValues(0.5, 0.5, 0.5, 0.6))).toBe(false);
  });

  it('fromAxisAngle es la parte que gira de motor.fromAxisAngle', () => {
    fc.assert(
      fc.property(unitAxis, angle, (a, t) => {
        expectClose(
          rotor.fromAxisAngle(rotor.create(), a, t),
          motor.getRotor(rotor.create(), motor.fromAxisAngle(motor.create(), a, t)),
        );
      }),
    );
  });

  it('fromQuat y toQuat son inversas, y el cuaternión gira igual (como three.js)', () => {
    fc.assert(
      fc.property(unitRotor, vec3, (r, v) => {
        const q = rotor.toQuat([0, 0, 0, 0], r);
        expectClose(rotor.fromQuat(rotor.create(), q), r);
        expectClose(rotor.sandwichVec3([0, 0, 0], r, v), rotateByQuat(q, v));
      }),
    );
  });
});

describe('álgebra', () => {
  it('mul es el producto geométrico de ganja.js', () => {
    fc.assert(
      fc.property(anyRotor, anyRotor, (a, b) => {
        expectClose(
          rotor.mul(rotor.create(), a, b),
          fromGanja(LAYOUT.Rotor, PGA.Mul(G.rotor(a), G.rotor(b))),
        );
      }),
    );
  });

  it('mul coincide con motor.mul y gira primero con b', () => {
    fc.assert(
      fc.property(unitRotor, unitRotor, vec3, (a, b, v) => {
        const ab = rotor.mul(rotor.create(), a, b);
        expectClose(ab, motor.mul(motor.create(), asMotor(a), asMotor(b)).subarray(0, 4));
        const step = rotor.sandwichVec3([0, 0, 0], b, v);
        expectClose(rotor.sandwichVec3([0, 0, 0], ab, v), rotor.sandwichVec3([0, 0, 0], a, step));
      }),
    );
  });

  it('mul admite out = a y out = b', () => {
    fc.assert(
      fc.property(anyRotor, anyRotor, (a, b) => {
        const expected = rotor.mul(rotor.create(), a, b);
        expectClose(rotor.mul(rotor.clone(a), rotor.clone(a), b), expected);
        const bb = rotor.clone(b);
        expectClose(rotor.mul(bb, a, bb), expected);
      }),
    );
  });

  it('reverse es el reverso de ganja.js y deshace el giro', () => {
    fc.assert(
      fc.property(unitRotor, (r) => {
        expectClose(
          rotor.reverse(rotor.create(), r),
          fromGanja(LAYOUT.Rotor, PGA.Reverse(G.rotor(r))),
        );
        expectClose(rotor.mul(rotor.create(), r, rotor.reverse(rotor.create(), r)), [1, 0, 0, 0]);
      }),
    );
  });

  it('normalize deja |R| = 1 sin cambiar el giro', () => {
    fc.assert(
      fc.property(anyRotor, vec3, (r, v) => {
        fc.pre(Math.hypot(...r) > 0.1);
        const n = rotor.normalize(rotor.create(), r);
        expect(Math.hypot(...n)).toBeCloseTo(1, 5);
        expectClose(rotor.sandwichVec3([0, 0, 0], n, v), rotor.sandwichVec3([0, 0, 0], r, v));
      }),
    );
  });
});

describe('exp, log y slerp', () => {
  it('exp es la exponencial de ganja.js, e ignora el momento', () => {
    fc.assert(
      fc.property(euclideanBivector, anyLine, (b, l) => {
        expectClose(rotor.exp(rotor.create(), b), fromGanja(LAYOUT.Rotor, PGA.exp(G.line(b))));
        const withMoment = Float32Array.of(
          b[0] ?? 0,
          b[1] ?? 0,
          b[2] ?? 0,
          l[3] ?? 0,
          l[4] ?? 0,
          l[5] ?? 0,
        ) as Line;
        expectClose(rotor.exp(rotor.create(), withMoment), rotor.exp(rotor.create(), b));
      }),
    );
  });

  it('exp(−θ/2 · eje) = fromAxisAngle, también con θ = 0', () => {
    fc.assert(
      fc.property(unitAxis, angle, (a, t) => {
        const b = Float32Array.of(...a.map((v) => (-t / 2) * v), 0, 0, 0) as Line;
        expectClose(rotor.exp(rotor.create(), b), rotor.fromAxisAngle(rotor.create(), a, t));
      }),
    );
    expect(Array.from(rotor.exp(rotor.create(), line.create()))).toEqual([1, 0, 0, 0]);
  });

  it('log es la inversa de exp: exp(log(R)) = R y log(exp(b)) = b en la rama principal', () => {
    fc.assert(
      fc.property(unitRotor, (r) => {
        expectSameRotation(rotor.exp(rotor.create(), rotor.log(line.create(), r)), r);
      }),
    );
    fc.assert(
      fc.property(unitAxis, fc.double({ min: 0, max: 1.5, noNaN: true }), (a, h) => {
        const b = Float32Array.of(...a.map((v) => h * v), 0, 0, 0) as Line;
        expectClose(rotor.log(line.create(), rotor.exp(rotor.create(), b)), b);
      }),
    );
  });

  it('log coincide con motor.log, también en 0 y en π', () => {
    fc.assert(
      fc.property(unitRotor, (r) => {
        expectClose(rotor.log(line.create(), r), motor.log(line.create(), asMotor(r)));
      }),
    );
    const half = rotor.fromAxisAngle(rotor.create(), [0, 0, 1], Math.PI);
    expectClose(rotor.log(line.create(), half), [0, 0, -Math.PI / 2, 0, 0, 0]);
    expectClose(rotor.log(line.create(), rotor.create()), [0, 0, 0, 0, 0, 0]);
  });

  it('slerp va de a (t = 0) a b (t = 1) y coincide con motor.slerp', () => {
    fc.assert(
      fc.property(unitRotor, unitRotor, fc.double({ min: 0, max: 1, noNaN: true }), (a, b, t) => {
        expectClose(rotor.slerp(rotor.create(), a, b, 0), a);
        expectSameRotation(rotor.slerp(rotor.create(), a, b, 1), b);
        expectSameRotation(
          rotor.slerp(rotor.create(), a, b, t),
          motor.slerp(motor.create(), asMotor(a), asMotor(b), t).subarray(0, 4),
        );
      }),
    );
  });

  it('slerp toma el camino corto (b y −b dan lo mismo) y avanza a velocidad constante', () => {
    fc.assert(
      fc.property(
        unitAxis,
        fc.double({ min: 0.1, max: 3, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (axis, theta, t) => {
          const a = rotor.create();
          const b = rotor.fromAxisAngle(rotor.create(), axis, theta);
          const minusB = Float32Array.from(b, (v) => -v) as Rotor;
          expectClose(
            rotor.slerp(rotor.create(), a, b, t),
            rotor.slerp(rotor.create(), a, minusB, t),
          );
          expectClose(
            rotor.slerp(rotor.create(), a, b, t),
            rotor.fromAxisAngle(rotor.create(), axis, t * theta),
          );
        },
      ),
    );
  });
});

describe('sándwich y matriz', () => {
  it('sandwichPoint, sandwichLine y sandwichPlane son R·X·R̃ de ganja.js, también sin normalizar', () => {
    fc.assert(
      fc.property(anyRotor, anyPoint, anyLine, anyPlane, (r, p, l, pl) => {
        const R = G.rotor(r);
        expectClose(
          rotor.sandwichPoint(point.create(), r, p),
          fromGanja(LAYOUT.Point, PGA.sw(R, G.point(p))),
        );
        expectClose(
          rotor.sandwichLine(line.create(), r, l),
          fromGanja(LAYOUT.Line, PGA.sw(R, G.line(l))),
        );
        expectClose(
          rotor.sandwichPlane(plane.create(), r, pl),
          fromGanja(LAYOUT.Plane, PGA.sw(R, G.plane(pl))),
        );
      }),
    );
  });

  it('con un rotor normalizado, hace lo mismo que el motor', () => {
    fc.assert(
      fc.property(unitRotor, anyPoint, anyLine, anyPlane, vec3, (r, p, l, pl, v) => {
        const M = asMotor(r);
        expectClose(
          rotor.sandwichPoint(point.create(), r, p),
          motor.sandwichPoint(point.create(), M, p),
        );
        expectClose(
          rotor.sandwichLine(line.create(), r, l),
          motor.sandwichLine(line.create(), M, l),
        );
        expectClose(
          rotor.sandwichPlane(plane.create(), r, pl),
          motor.sandwichPlane(plane.create(), M, pl),
        );
        expectClose(rotor.sandwichVec3([0, 0, 0], r, v), motor.sandwichVec3([0, 0, 0], M, v));
        expectClose(rotor.toMat4(new Float32Array(16), r), motor.toMat4(new Float32Array(16), M));
      }),
    );
  });

  it('sandwichVec3 divide entre |R|²: un rotor escalado gira igual', () => {
    fc.assert(
      fc.property(unitRotor, vec3, fc.double({ min: 0.5, max: 3, noNaN: true }), (r, v, k) => {
        const big = Float32Array.from(r, (x) => x * k) as Rotor;
        expectClose(rotor.sandwichVec3([0, 0, 0], big, v), rotor.sandwichVec3([0, 0, 0], r, v));
      }),
    );
  });

  it('toMat4 aplicada a un punto da sandwichPoint, también sin normalizar', () => {
    fc.assert(
      fc.property(anyRotor, anyPoint, (r, p) => {
        const m = rotor.toMat4(new Float32Array(16), r);
        const out = [0, 1, 2, 3].map(
          (row) =>
            (m[row] ?? 0) * (p[0] ?? 0) +
            (m[4 + row] ?? 0) * (p[1] ?? 0) +
            (m[8 + row] ?? 0) * (p[2] ?? 0) +
            (m[12 + row] ?? 0) * (p[3] ?? 0),
        );
        expectClose(out, rotor.sandwichPoint(point.create(), r, p));
      }),
    );
  });

  it('los sándwich admiten out = entrada', () => {
    fc.assert(
      fc.property(anyRotor, anyPoint, anyLine, anyPlane, (r, p, l, pl) => {
        const p2 = point.clone(p);
        expectClose(rotor.sandwichPoint(p2, r, p2), rotor.sandwichPoint(point.create(), r, p));
        const l2 = line.clone(l);
        expectClose(rotor.sandwichLine(l2, r, l2), rotor.sandwichLine(line.create(), r, l));
        const pl2 = plane.clone(pl);
        expectClose(rotor.sandwichPlane(pl2, r, pl2), rotor.sandwichPlane(plane.create(), r, pl));
      }),
    );
  });
});
