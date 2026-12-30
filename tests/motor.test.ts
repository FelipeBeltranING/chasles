// Tests del módulo motor: cada función se compara con ganja.js (el "juez") usando motores y
// puntos aleatorios generados por fast-check, incluidos motores sin normalizar.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as line from '../src/line.js';
import * as motor from '../src/motor.js';
import * as plane from '../src/plane.js';
import * as point from '../src/point.js';
import * as rotor from '../src/rotor.js';
import * as translator from '../src/translator.js';
import type { Line } from '../src/types.js';
import { fromGanja, LAYOUT, PGA, toGanja } from './ganja.js';
import {
  angle,
  anyLine,
  anyMotor,
  anyPlane,
  anyPoint,
  coord,
  euclidean,
  expectClose,
  rotateByQuat,
  unitAxis,
  vec3,
} from './helpers.js';

/** Resultado de ganja.js leído en el orden de componentes de un Motor. */
const ganjaMotor = (mv: Parameters<typeof fromGanja>[1]) => fromGanja(LAYOUT.Motor, mv);
const g = (m: ArrayLike<number>) => toGanja(LAYOUT.Motor, m);

/** Motor rígido normalizado: gira `theta` alrededor de `axis` y luego traslada `t`. */
const rigidMotor = fc.tuple(unitAxis, angle, vec3).map(([axis, theta, t]) => {
  const R = motor.fromAxisAngle(motor.create(), axis, theta);
  const T = motor.fromTranslation(motor.create(), t);
  return motor.mul(motor.create(), T, R);
});

describe('creación y copia', () => {
  it('create e identity dan el motor identidad', () => {
    expect(Array.from(motor.create())).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    const m = motor.fromValues(1, 2, 3, 4, 5, 6, 7, 8);
    expect(Array.from(motor.identity(m))).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('fromValues y set siguen el orden s, e23, e31, e12, e01, e02, e03, e0123', () => {
    expect(Array.from(motor.fromValues(1, 2, 3, 4, 5, 6, 7, 8))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('clone hace una copia independiente y copy copia sin reservar memoria', () => {
    const a = motor.fromValues(1, 2, 3, 4, 5, 6, 7, 8);
    const b = motor.clone(a);
    b[0] = 99;
    expect(a[0]).toBe(1);
    const out = motor.create();
    expect(motor.copy(out, a)).toBe(out);
    expect(Array.from(out)).toEqual(Array.from(a));
  });
});

describe('mul y reverse frente a ganja.js', () => {
  it('mul(a, b) es el producto geométrico a·b, para cualquier par de motores', () => {
    fc.assert(
      fc.property(anyMotor, anyMotor, (a, b) => {
        expectClose(motor.mul(motor.create(), a, b), ganjaMotor(PGA.Mul(g(a), g(b))));
      }),
    );
  });

  it('mul funciona aunque out sea la misma entrada (out === a u out === b)', () => {
    fc.assert(
      fc.property(anyMotor, anyMotor, (a, b) => {
        const expected = motor.mul(motor.create(), a, b);
        expectClose(motor.mul(motor.clone(a), motor.clone(a), b), expected);
        const bb = motor.clone(b);
        expectClose(motor.mul(bb, a, bb), expected);
      }),
    );
  });

  it('reverse es el reverso M̃ de ganja.js', () => {
    fc.assert(
      fc.property(anyMotor, (a) => {
        expectClose(motor.reverse(motor.create(), a), ganjaMotor(PGA.Reverse(g(a))));
      }),
    );
  });

  it('un motor normalizado por su reverso da la identidad', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        const r = motor.reverse(motor.create(), m);
        expectClose(motor.mul(motor.create(), m, r), motor.create());
      }),
    );
  });
});

describe('constructores', () => {
  it('fromAxisAngle es exp(−θ/2 · L), con L la recta del eje por el origen', () => {
    fc.assert(
      fc.property(unitAxis, angle, (axis, theta) => {
        const L = toGanja(LAYOUT.Line, [axis[0], axis[1], axis[2], 0, 0, 0]);
        const expected = ganjaMotor(PGA.exp(PGA.Mul(L, -theta / 2)));
        expectClose(motor.fromAxisAngle(motor.create(), axis, theta), expected);
      }),
    );
  });

  it('fromTranslation es 1 − ½·(tx·e01 + ty·e02 + tz·e03)', () => {
    fc.assert(
      fc.property(vec3, (t) => {
        const D = toGanja(LAYOUT.Line, [0, 0, 0, t[0], t[1], t[2]]);
        const expected = ganjaMotor(PGA.Add(1, PGA.Mul(D, -0.5)));
        expectClose(motor.fromTranslation(motor.create(), t), expected);
      }),
    );
  });

  it('fromRotationTranslation(q, v) es igual a mul(traslación v, rotación q)', () => {
    fc.assert(
      fc.property(unitAxis, angle, vec3, (axis, theta, v) => {
        const s = Math.sin(theta / 2);
        const q = [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(theta / 2)];
        const R = motor.fromAxisAngle(motor.create(), axis, theta);
        const T = motor.fromTranslation(motor.create(), v);
        expectClose(
          motor.fromRotationTranslation(motor.create(), q, v),
          motor.mul(motor.create(), T, R),
        );
      }),
    );
  });
});

describe('aplicar el motor', () => {
  it('sandwichPoint es M·P·M̃ de ganja.js, para cualquier motor y cualquier punto', () => {
    fc.assert(
      fc.property(anyMotor, anyPoint, (m, p) => {
        const expected = fromGanja(LAYOUT.Point, PGA.sw(g(m), toGanja(LAYOUT.Point, p)));
        expectClose(motor.sandwichPoint(point.create(), m, p), expected);
      }),
    );
  });

  it('sandwichPoint admite que out sea el propio punto', () => {
    fc.assert(
      fc.property(anyMotor, anyPoint, (m, p) => {
        const expected = motor.sandwichPoint(point.create(), m, p);
        const same = point.fromValues(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 0);
        expectClose(motor.sandwichPoint(same, m, same), expected);
      }),
    );
  });

  it('sandwichVec3 da el punto euclidiano de sandwichPoint', () => {
    fc.assert(
      fc.property(rigidMotor, vec3, (m, v) => {
        const p = motor.sandwichPoint(point.create(), m, point.fromValues(v[0], v[1], v[2], 1));
        expectClose(motor.sandwichVec3([0, 0, 0], m, v), euclidean(p));
      }),
    );
  });

  it('toMat4 por un punto da lo mismo que sandwichPoint, para cualquier motor', () => {
    fc.assert(
      fc.property(anyMotor, anyPoint, (m, p) => {
        const a = motor.toMat4(new Float32Array(16), m);
        // Matriz por columnas: fila r = a[r], a[4 + r], a[8 + r], a[12 + r].
        const mp = [0, 1, 2, 3].map(
          (r) =>
            (a[r] ?? 0) * (p[0] ?? 0) +
            (a[4 + r] ?? 0) * (p[1] ?? 0) +
            (a[8 + r] ?? 0) * (p[2] ?? 0) +
            (a[12 + r] ?? 0) * (p[3] ?? 0),
        );
        expectClose(mp, motor.sandwichPoint(point.create(), m, p));
      }),
    );
  });

  it('toMat4 de una traslación pone el vector en la última columna', () => {
    const a = motor.toMat4(new Float32Array(16), motor.fromTranslation(motor.create(), [1, 2, 3]));
    expect(Array.from(a)).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1]);
  });

  it('ejemplo de docs/API.md: girar 90° en Y y trasladar [2, 0, 0] lleva (1, 0, 0) a (2, 0, −1)', () => {
    const R = motor.fromAxisAngle(motor.create(), [0, 1, 0], Math.PI / 2);
    const T = motor.fromTranslation(motor.create(), [2, 0, 0]);
    const M = motor.mul(motor.create(), T, R);
    const q = motor.sandwichPoint(point.create(), M, point.fromValues(1, 0, 0, 1));
    expectClose(q, [2, 0, -1, 1]);
  });

  it('las direcciones (w = 0) giran pero no se trasladan', () => {
    fc.assert(
      fc.property(unitAxis, angle, vec3, vec3, (axis, theta, t, v) => {
        const R = motor.fromAxisAngle(motor.create(), axis, theta);
        const M = motor.mul(motor.create(), motor.fromTranslation(motor.create(), t), R);
        const d = point.fromValues(v[0], v[1], v[2], 0);
        expectClose(
          motor.sandwichPoint(point.create(), M, d),
          motor.sandwichPoint(point.create(), R, d),
        );
      }),
    );
  });
});

describe('casos límite', () => {
  it('ángulo 0 da exactamente la identidad', () => {
    const m = motor.fromAxisAngle(motor.create(), [0, 0, 1], 0);
    expect(m[0]).toBe(1);
    for (let i = 1; i < 8; i++) expect(Math.abs(m[i] ?? Number.NaN)).toBe(0);
  });

  it('un NaN en la entrada se propaga a la salida sin lanzar excepciones', () => {
    const a = motor.fromValues(Number.NaN, 0, 0, 0, 0, 0, 0, 0);
    const out = motor.mul(motor.create(), a, motor.create());
    expect(Number.isNaN(out[0])).toBe(true);
    const p = motor.sandwichPoint(point.create(), a, point.fromValues(1, 2, 3, 1));
    expect(Number.isNaN(p[3])).toBe(true);
  });
});

/** Motor cualquiera cuya parte que rota no sea casi nula (|r| > 0.5). */
const nonDegenerate = anyMotor.filter((m) => Math.hypot(m[0], m[1], m[2], m[3]) > 0.5);

/** Copia de `m` con todos sus componentes multiplicados por `k`. */
const scaled = (m: ArrayLike<number>, k: number) => {
  const out = motor.create();
  for (let i = 0; i < 8; i++) out[i] = (m[i] ?? Number.NaN) * k;
  return out;
};

describe('normalize e isNormalized', () => {
  it('después de normalize, cualquier motor está normalizado', () => {
    fc.assert(
      fc.property(nonDegenerate, (m) => {
        expect(motor.isNormalized(motor.normalize(motor.create(), m), 1e-5)).toBe(true);
      }),
    );
  });

  it('normalize no cambia dónde acaban los puntos', () => {
    fc.assert(
      fc.property(nonDegenerate, vec3, (m, v) => {
        const n = motor.normalize(motor.create(), m);
        expectClose(motor.sandwichVec3([0, 0, 0], n, v), motor.sandwichVec3([0, 0, 0], m, v));
      }),
    );
  });

  it('un motor rígido ya está normalizado y normalize lo deja igual', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        expect(motor.isNormalized(m, 1e-5)).toBe(true);
        expectClose(motor.normalize(motor.create(), m), m);
      }),
    );
  });

  it('normalize(2·M) devuelve M, y 2·M no está normalizado', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        const m2 = scaled(m, 2);
        expect(motor.isNormalized(m2)).toBe(false);
        expectClose(motor.normalize(motor.create(), m2), m);
      }),
    );
  });

  it('un motor nulo da NaN sin lanzar excepciones, y no cuenta como normalizado', () => {
    const zero = motor.fromValues(0, 0, 0, 0, 0, 0, 0, 0);
    const out = motor.normalize(motor.create(), zero);
    expect(Number.isNaN(out[0])).toBe(true);
    expect(motor.isNormalized(out)).toBe(false);
  });
});

describe('invert', () => {
  it('M · M⁻¹ y M⁻¹ · M dan la identidad, también sin normalizar', () => {
    fc.assert(
      fc.property(nonDegenerate, (m) => {
        const inv = motor.invert(motor.create(), m);
        expectClose(motor.mul(motor.create(), m, inv), motor.create());
        expectClose(motor.mul(motor.create(), inv, m), motor.create());
      }),
    );
  });

  it('con un motor normalizado, invert coincide con reverse', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        expectClose(motor.invert(motor.create(), m), motor.reverse(motor.create(), m));
      }),
    );
  });

  it('invert deshace el movimiento de un punto', () => {
    fc.assert(
      fc.property(nonDegenerate, vec3, (m, v) => {
        const moved = motor.sandwichVec3([0, 0, 0], m, v);
        const back = motor.sandwichVec3([0, 0, 0], motor.invert(motor.create(), m), moved);
        expectClose(back, v);
      }),
    );
  });
});

const small = fc.double({ min: -2, max: 2, noNaN: true });
/** Cualquier bivector: 6 números al azar [e23, e31, e12, e01, e02, e03]. */
const anyBivector = fc
  .array(small, { minLength: 6, maxLength: 6 })
  .map((v) => Float32Array.from(v) as Line);

describe('exp', () => {
  it('exp es la exponencial de ganja.js, para cualquier bivector', () => {
    fc.assert(
      fc.property(anyBivector, (b) => {
        expectClose(motor.exp(motor.create(), b), ganjaMotor(PGA.exp(toGanja(LAYOUT.Line, b))));
      }),
    );
  });

  it('exp siempre da un motor normalizado', () => {
    fc.assert(
      fc.property(anyBivector, (b) => {
        expect(motor.isNormalized(motor.exp(motor.create(), b), 1e-5)).toBe(true);
      }),
    );
  });

  it('exp(0) es la identidad y exp de una parte ideal es una traslación exacta', () => {
    const zero = new Float32Array(6) as Line;
    expect(Array.from(motor.exp(motor.create(), zero))).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    fc.assert(
      fc.property(vec3, (t) => {
        const b = Float32Array.of(0, 0, 0, -t[0] / 2, -t[1] / 2, -t[2] / 2) as Line;
        expectClose(motor.exp(motor.create(), b), motor.fromTranslation(motor.create(), t));
      }),
    );
  });

  it('exp(−θ/2 · eje) es fromAxisAngle, incluso con ángulos minúsculos', () => {
    fc.assert(
      fc.property(unitAxis, fc.double({ min: -1e-4, max: 1e-4, noNaN: true }), (axis, theta) => {
        const b = Float32Array.of(
          (-theta / 2) * axis[0],
          (-theta / 2) * axis[1],
          (-theta / 2) * axis[2],
          0,
          0,
          0,
        ) as Line;
        expectClose(motor.exp(motor.create(), b), motor.fromAxisAngle(motor.create(), axis, theta));
      }),
    );
  });
});

/** Comprueba que dos motores son el mismo movimiento (M y −M lo son). */
function expectSameMotor(actual: ArrayLike<number>, expected: ArrayLike<number>): void {
  let dot = 0;
  for (let i = 0; i < 8; i++) dot += (actual[i] ?? 0) * (expected[i] ?? 0);
  expectClose(dot < 0 ? scaled(actual, -1) : actual, expected);
}

/** Bivector "principal": giro de menos de π (|parte euclidiana| < π/2) más cualquier parte ideal. */
const principalBivector = fc
  .tuple(unitAxis, fc.double({ min: 0, max: 1.5, noNaN: true }), vec3)
  .map(
    ([a, h, v]) =>
      Float32Array.of(h * a[0], h * a[1], h * a[2], v[0] / 5, v[1] / 5, v[2] / 5) as Line,
  );

describe('log', () => {
  it('exp(log(M)) es el mismo motor M, para cualquier motor rígido', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        const b = motor.log(new Float32Array(6) as Line, m);
        expectSameMotor(motor.exp(motor.create(), b), m);
      }),
    );
  });

  it('log(exp(B)) devuelve B en la rama principal', () => {
    fc.assert(
      fc.property(principalBivector, (b) => {
        expectClose(motor.log(new Float32Array(6) as Line, motor.exp(motor.create(), b)), b);
      }),
    );
  });

  it('log(M) y log(−M) son iguales: M y −M son el mismo movimiento', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        const a = motor.log(new Float32Array(6) as Line, m);
        const b = motor.log(new Float32Array(6) as Line, scaled(m, -1));
        expectClose(a, b);
      }),
    );
  });

  it('casos límite: identidad, traslación pura (ángulo 0) y giro de π', () => {
    const line = new Float32Array(6) as Line;
    expect(Array.from(motor.log(line, motor.create()))).toEqual([0, 0, 0, 0, 0, 0]);
    const T = motor.fromTranslation(motor.create(), [2, -4, 6]);
    expectClose(motor.log(line, T), [0, 0, 0, -1, 2, -3]);
    fc.assert(
      fc.property(unitAxis, vec3, (axis, t) => {
        const R = motor.fromAxisAngle(motor.create(), axis, Math.PI);
        const M = motor.mul(motor.create(), motor.fromTranslation(motor.create(), t), R);
        expectSameMotor(motor.exp(motor.create(), motor.log(line, M)), M);
      }),
    );
  });
});

const unit = fc.double({ min: 0, max: 1, noNaN: true });

describe('slerp y nlerp', () => {
  it('slerp empieza en a y termina en b', () => {
    fc.assert(
      fc.property(rigidMotor, rigidMotor, (a, b) => {
        expectSameMotor(motor.slerp(motor.create(), a, b, 0), a);
        expectSameMotor(motor.slerp(motor.create(), a, b, 1), b);
      }),
    );
  });

  it('slerp da motores normalizados', () => {
    fc.assert(
      fc.property(rigidMotor, rigidMotor, unit, (a, b, t) => {
        expect(motor.isNormalized(motor.slerp(motor.create(), a, b, t), 1e-4)).toBe(true);
      }),
    );
  });

  it('desde la identidad, slerp(t) = exp(t · log(M)): sigue la hélice a velocidad constante', () => {
    fc.assert(
      fc.property(rigidMotor, unit, (m, t) => {
        const b = motor.log(new Float32Array(6) as Line, m);
        for (let i = 0; i < 6; i++) b[i] = (b[i] ?? 0) * t;
        expectSameMotor(
          motor.slerp(motor.create(), motor.create(), m, t),
          motor.exp(motor.create(), b),
        );
      }),
    );
  });

  it('el punto medio aplicado dos veces da el movimiento completo', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        const h = motor.slerp(motor.create(), motor.create(), m, 0.5);
        expectSameMotor(motor.mul(motor.create(), h, h), m);
      }),
    );
  });

  it('slerp toma el camino corto: con b o con −b da el mismo movimiento', () => {
    fc.assert(
      fc.property(rigidMotor, rigidMotor, unit, (a, b, t) => {
        expectSameMotor(
          motor.slerp(motor.create(), a, scaled(b, -1), t),
          motor.slerp(motor.create(), a, b, t),
        );
      }),
    );
  });

  it('slerp admite que out sea a o b', () => {
    fc.assert(
      fc.property(rigidMotor, rigidMotor, unit, (a, b, t) => {
        const expected = motor.slerp(motor.create(), a, b, t);
        expectClose(motor.slerp(motor.clone(a), motor.clone(a), b, t), expected);
        const bb = motor.clone(b);
        expectClose(motor.slerp(bb, a, bb, t), expected);
      }),
    );
  });

  it('nlerp empieza en a, termina en b, da motores normalizados y toma el camino corto', () => {
    fc.assert(
      fc.property(rigidMotor, rigidMotor, unit, (a, b, t) => {
        expectSameMotor(motor.nlerp(motor.create(), a, b, 0), a);
        expectSameMotor(motor.nlerp(motor.create(), a, b, 1), b);
        const m = motor.nlerp(motor.create(), a, b, t);
        expect(motor.isNormalized(m, 1e-4)).toBe(true);
        expectSameMotor(motor.nlerp(motor.create(), a, scaled(b, -1), t), m);
      }),
    );
  });
});

/** Recta que pasa por el punto p con dirección unitaria a: [a | p × a]. */
function lineThrough(a: readonly number[], p: readonly number[]): Line {
  const [ax = 0, ay = 0, az = 0] = a;
  const [px = 0, py = 0, pz = 0] = p;
  return Float32Array.of(
    ax,
    ay,
    az,
    py * az - pz * ay,
    pz * ax - px * az,
    px * ay - py * ax,
  ) as Line;
}

describe('fromScrew y getScrew (teorema de Chasles)', () => {
  it('sin avance y con eje por el origen, es fromAxisAngle', () => {
    fc.assert(
      fc.property(unitAxis, angle, (a, theta) => {
        expectClose(
          motor.fromScrew(motor.create(), lineThrough(a, [0, 0, 0]), theta, 0),
          motor.fromAxisAngle(motor.create(), a, theta),
        );
      }),
    );
  });

  it('sin giro, es una traslación de `distance` a lo largo del eje', () => {
    fc.assert(
      fc.property(unitAxis, coord, (a, d) => {
        expectClose(
          motor.fromScrew(motor.create(), lineThrough(a, [0, 0, 0]), 0, d),
          motor.fromTranslation(motor.create(), [a[0] * d, a[1] * d, a[2] * d]),
        );
      }),
    );
  });

  it('con un eje que pasa por p, gira alrededor de ese eje: T(p) · R · T(−p)', () => {
    fc.assert(
      fc.property(unitAxis, angle, vec3, (a, theta, p) => {
        const R = motor.fromAxisAngle(motor.create(), a, theta);
        const Tp = motor.fromTranslation(motor.create(), p);
        const Tm = motor.fromTranslation(motor.create(), [-p[0], -p[1], -p[2]]);
        const expected = motor.mul(motor.create(), Tp, motor.mul(motor.create(), R, Tm));
        expectClose(motor.fromScrew(motor.create(), lineThrough(a, p), theta, 0), expected);
      }),
    );
  });

  it('un punto del eje avanza `distance` a lo largo del eje', () => {
    fc.assert(
      fc.property(unitAxis, angle, coord, vec3, (a, theta, d, p) => {
        const M = motor.fromScrew(motor.create(), lineThrough(a, p), theta, d);
        expectClose(motor.sandwichVec3([0, 0, 0], M, p), [
          p[0] + d * a[0],
          p[1] + d * a[1],
          p[2] + d * a[2],
        ]);
      }),
    );
  });

  it('Chasles: todo motor rígido es un tornillo (fromScrew(getScrew(M)) = M)', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        const axis = new Float32Array(6) as Line;
        const params = [0, 0];
        motor.getScrew(axis, params, m);
        expectSameMotor(motor.fromScrew(motor.create(), axis, params[0] ?? 0, params[1] ?? 0), m);
      }),
    );
  });

  it('getScrew recupera el eje, el ángulo y la distancia de fromScrew', () => {
    fc.assert(
      fc.property(
        unitAxis,
        fc.double({ min: 0.1, max: 3, noNaN: true }),
        coord,
        vec3,
        (a, theta, d, p) => {
          const L = lineThrough(a, p);
          const axis = new Float32Array(6) as Line;
          const params = [0, 0];
          motor.getScrew(axis, params, motor.fromScrew(motor.create(), L, theta, d));
          expectClose(params, [theta, d]);
          expectClose(axis, L);
        },
      ),
    );
  });

  it('traslación pura: ángulo 0 y eje por el origen; identidad: todo 0', () => {
    const axis = new Float32Array(6) as Line;
    const params = [9, 9];
    motor.getScrew(axis, params, motor.fromTranslation(motor.create(), [0, 0, 3]));
    expectClose(params, [0, 3]);
    expectClose(axis, [0, 0, 1, 0, 0, 0]);
    motor.getScrew(axis, params, motor.create());
    expectClose(params, [0, 0]);
    expectClose(axis, [0, 0, 0, 0, 0, 0]);
  });
});

describe('puentes con rotor y translator, y sándwich de rectas y planos', () => {
  const lineG = (l: ArrayLike<number>) => toGanja(LAYOUT.Line, l);
  const planeG = (p: ArrayLike<number>) => toGanja(LAYOUT.Plane, p);

  it('fromTranslator(T) · fromRotor(R) es fromRotationTranslation', () => {
    fc.assert(
      fc.property(unitAxis, angle, vec3, (axis, theta, v) => {
        const R = motor.getRotor(rotor.create(), motor.fromAxisAngle(motor.create(), axis, theta));
        const T = translator.fromTranslation(translator.create(), v);
        const q = rotor.toQuat([0, 0, 0, 0], R);
        expectClose(
          motor.mul(
            motor.create(),
            motor.fromTranslator(motor.create(), T),
            motor.fromRotor(motor.create(), R),
          ),
          motor.fromRotationTranslation(motor.create(), q, v),
        );
      }),
    );
  });

  it('getRotor y getTranslation recuperan R y v de T(v)·R, también sin normalizar', () => {
    fc.assert(
      fc.property(
        unitAxis,
        angle,
        vec3,
        fc.double({ min: 0.5, max: 3, noNaN: true }),
        (axis, theta, v, k) => {
          const R = rotor.fromAxisAngle(rotor.create(), axis, theta);
          const M = motor.fromRotationTranslation(motor.create(), rotor.toQuat([0, 0, 0, 0], R), v);
          expectClose(motor.getRotor(rotor.create(), M), R);
          expectClose(motor.getTranslation([0, 0, 0], M), v);
          expectClose(motor.getTranslation([0, 0, 0], scaled(M, k)), v);
        },
      ),
    );
  });

  it('sandwichLine es M·L·M̃ de ganja.js', () => {
    fc.assert(
      fc.property(rigidMotor, anyLine, (m, l) => {
        const expected = fromGanja(LAYOUT.Line, PGA.sw(g(m), lineG(l)));
        expectClose(motor.sandwichLine(line.create(), m, l), expected);
      }),
    );
  });

  it('sandwichPlane es M·p·M̃ de ganja.js', () => {
    fc.assert(
      fc.property(rigidMotor, anyPlane, (m, p) => {
        const expected = fromGanja(LAYOUT.Plane, PGA.sw(g(m), planeG(p)));
        expectClose(motor.sandwichPlane(plane.create(), m, p), expected);
      }),
    );
  });

  it('mover la recta o el plano es lo mismo que mover sus puntos y unirlos', () => {
    fc.assert(
      fc.property(rigidMotor, vec3, vec3, vec3, (m, a, b, c) => {
        const [pa, pb, pc] = [a, b, c].map((v) => point.fromVec3(point.create(), v));
        const move = (p: ReturnType<typeof point.create>) =>
          motor.sandwichPoint(point.create(), m, p);
        expectClose(
          motor.sandwichLine(line.create(), m, line.join(line.create(), pa, pb)),
          line.join(line.create(), move(pa), move(pb)),
        );
        expectClose(
          motor.sandwichPlane(plane.create(), m, plane.join(plane.create(), pa, pb, pc)),
          plane.join(plane.create(), move(pa), move(pb), move(pc)),
        );
      }),
    );
  });

  it('sandwichLine y sandwichPlane admiten out = entrada', () => {
    fc.assert(
      fc.property(rigidMotor, anyLine, anyPlane, (m, l, p) => {
        const l2 = line.clone(l);
        expectClose(motor.sandwichLine(l2, m, l2), motor.sandwichLine(line.create(), m, l));
        const p2 = plane.clone(p);
        expectClose(motor.sandwichPlane(p2, m, p2), motor.sandwichPlane(plane.create(), m, p));
      }),
    );
  });

  it('sandwichDirection solo gira, también sin normalizar', () => {
    fc.assert(
      fc.property(rigidMotor, vec3, fc.double({ min: 0.5, max: 3, noNaN: true }), (m, v, k) => {
        const t = motor.getTranslation([0, 0, 0], m);
        const moved = motor.sandwichVec3([0, 0, 0], m, v);
        const expected = [moved[0] - t[0], moved[1] - t[1], moved[2] - t[2]];
        expectClose(motor.sandwichDirection([0, 0, 0], m, v), expected);
        expectClose(motor.sandwichDirection([0, 0, 0], scaled(m, k), v), expected);
      }),
    );
  });

  it('equals, exactEquals y str', () => {
    const a = motor.fromValues(1, 2, 3, 4, 5, 6, 7, 8);
    expect(motor.equals(a, motor.fromValues(1, 2, 3, 4, 5, 6, 7, 8.000001))).toBe(true);
    expect(motor.exactEquals(a, motor.fromValues(1, 2, 3, 4, 5, 6, 7, 8.001))).toBe(false);
    expect(motor.exactEquals(a, motor.clone(a))).toBe(true);
    expect(motor.equals(a, motor.fromValues(1, 2, 3, 4, 5, 6, 7, 9))).toBe(false);
    expect(motor.str(a)).toBe('Motor(1, 2, 3, 4 | 5, 6, 7, 8)');
  });
});

describe('sqrt, toRotationTranslation, toMat3x4 y fromMat4', () => {
  /** Giro de 180° (más o menos un poco) alrededor de un eje cualquiera: la traza es ≈ −1. */
  const nearHalfTurn = fc
    .tuple(unitAxis, fc.double({ min: Math.PI - 0.01, max: Math.PI, noNaN: true }), vec3)
    .map(([a, t, v]) =>
      motor.mul(
        motor.create(),
        motor.fromTranslation(motor.create(), v),
        motor.fromAxisAngle(motor.create(), a, t),
      ),
    );
  const quat = fc.tuple(unitAxis, angle).map(([a, t]) => {
    const s = Math.sin(t / 2);
    return [a[0] * s, a[1] * s, a[2] * s, Math.cos(t / 2)];
  });

  it('sqrt(M)·sqrt(M) = M, también con giros de 180°', () => {
    fc.assert(
      fc.property(fc.oneof(rigidMotor, nearHalfTurn), (m) => {
        const h = motor.sqrt(motor.create(), m);
        expect(motor.isNormalized(h, 1e-4)).toBe(true);
        expectSameMotor(motor.mul(motor.create(), h, h), m);
      }),
    );
  });

  it('sqrt es el medio camino de slerp, con la misma rama (M y −M dan lo mismo)', () => {
    fc.assert(
      fc.property(rigidMotor, (m) => {
        const h = motor.sqrt(motor.create(), m);
        expectClose(h, motor.slerp(motor.create(), motor.create(), m, 0.5));
        expectClose(motor.sqrt(motor.create(), scaled(m, -1)), h);
      }),
    );
  });

  it('sqrt de casos conocidos: identidad, traslación y giro', () => {
    expectClose(motor.sqrt(motor.create(), motor.create()), motor.create());
    expectClose(
      motor.sqrt(motor.create(), motor.fromTranslation(motor.create(), [2, -4, 6])),
      motor.fromTranslation(motor.create(), [1, -2, 3]),
    );
    expectClose(
      motor.sqrt(motor.create(), motor.fromAxisAngle(motor.create(), [0, 1, 0], 2)),
      motor.fromAxisAngle(motor.create(), [0, 1, 0], 1),
    );
    const m = motor.fromAxisAngle(motor.create(), [1, 0, 0], 1);
    expectClose(motor.sqrt(m, m), motor.fromAxisAngle(motor.create(), [1, 0, 0], 0.5));
  });

  it('toRotationTranslation es la inversa de fromRotationTranslation', () => {
    fc.assert(
      fc.property(quat, vec3, (q, v) => {
        const outQ = [0, 0, 0, 0];
        const outV = [0, 0, 0];
        motor.toRotationTranslation(
          outQ,
          outV,
          motor.fromRotationTranslation(motor.create(), q, v),
        );
        expectClose(outQ, q);
        expectClose(outV, v);
      }),
    );
  });

  it('toMat3x4 son las tres primeras filas de toMat4, también sin normalizar', () => {
    fc.assert(
      fc.property(rigidMotor, fc.double({ min: 0.5, max: 3, noNaN: true }), (m, k) => {
        const m4 = motor.toMat4(new Float32Array(16), m);
        const rows = [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => m4[c * 4 + r] ?? 0));
        expectClose(motor.toMat3x4(new Float32Array(12), m), rows);
        expectClose(motor.toMat3x4(new Float32Array(12), scaled(m, k)), rows);
      }),
    );
  });

  it('fromMat4 recupera el motor de toMat4, también cerca de 180°', () => {
    fc.assert(
      fc.property(fc.oneof(rigidMotor, nearHalfTurn), (m) => {
        expectSameMotor(motor.fromMat4(motor.create(), motor.toMat4(new Float32Array(16), m)), m);
      }),
    );
  });

  it('fromMat4 de una matriz hecha a mano mueve los puntos igual que la matriz', () => {
    fc.assert(
      fc.property(quat, vec3, vec3, (q, v, p) => {
        // Columnas: las imágenes de los ejes (girados con el cuaternión) y la traslación.
        const [c0, c1, c2] = [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ].map((e) => rotateByQuat(q, e));
        const mat = [...(c0 ?? []), 0, ...(c1 ?? []), 0, ...(c2 ?? []), 0, ...v, 1];
        const m = motor.fromMat4(motor.create(), mat);
        const moved = rotateByQuat(q, p);
        expectClose(motor.sandwichVec3([0, 0, 0], m, p), [
          (moved[0] ?? 0) + v[0],
          (moved[1] ?? 0) + v[1],
          (moved[2] ?? 0) + v[2],
        ]);
      }),
    );
  });
});
