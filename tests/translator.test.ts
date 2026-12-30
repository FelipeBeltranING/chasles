// Tests del módulo translator: frente a ganja.js (producto y sándwich exactos, con el escalar 1
// implícito) y frente al motor.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as line from '../src/line.js';
import * as motor from '../src/motor.js';
import * as plane from '../src/plane.js';
import * as point from '../src/point.js';
import * as translator from '../src/translator.js';
import type { Translator } from '../src/types.js';
import { fromGanja, LAYOUT, PGA, toGanja } from './ganja.js';
import { anyLine, anyPlane, anyPoint, expectClose, vec3 } from './helpers.js';

/** El traslador en ganja.js, con su escalar 1. */
const G = (t: ArrayLike<number>) => toGanja(LAYOUT.Translator, t, 1);
const anyTranslator = vec3.map((v) => translator.fromTranslation(translator.create(), v));
const asMotor = (t: Translator) => motor.fromTranslator(motor.create(), t);

describe('creación y comparación', () => {
  it('create, identity, fromValues, set, copy, clone y str', () => {
    expect(Array.from(translator.create())).toEqual([0, 0, 0]);
    const a = translator.fromValues(1, 2, 3);
    const b = translator.clone(a);
    b[0] = 9;
    expect(a[0]).toBe(1);
    expect(Array.from(translator.copy(translator.create(), a))).toEqual([1, 2, 3]);
    expect(Array.from(translator.set(translator.create(), 3, 2, 1))).toEqual([3, 2, 1]);
    expect(Array.from(translator.identity(a))).toEqual([0, 0, 0]);
    expect(translator.str(translator.fromValues(-1, 0, 0.5))).toBe('Translator(-1, 0, 0.5)');
  });

  it('equals y exactEquals', () => {
    const a = translator.fromValues(1000, 2, 3);
    expect(translator.equals(a, translator.fromValues(1000.0001, 2, 3))).toBe(true);
    expect(translator.exactEquals(a, translator.fromValues(1000.0001, 2, 3))).toBe(false);
    expect(translator.exactEquals(a, translator.clone(a))).toBe(true);
    expect(translator.equals(a, translator.fromValues(1000, 2, 4))).toBe(false);
  });

  it('fromTranslation guarda −v/2, como motor.fromTranslation, y getTranslation devuelve v', () => {
    fc.assert(
      fc.property(vec3, (v) => {
        const t = translator.fromTranslation(translator.create(), v);
        expectClose(asMotor(t), motor.fromTranslation(motor.create(), v));
        expectClose(translator.getTranslation([0, 0, 0], t), v);
      }),
    );
  });
});

describe('álgebra', () => {
  it('mul es el producto de ganja.js: una suma, y el orden da igual', () => {
    fc.assert(
      fc.property(anyTranslator, anyTranslator, (a, b) => {
        const ab = translator.mul(translator.create(), a, b);
        const product = PGA.Mul(G(a), G(b));
        expect(product[0]).toBe(1);
        expectClose(ab, fromGanja(LAYOUT.Translator, product));
        expectClose(ab, translator.mul(translator.create(), b, a));
        expectClose(asMotor(ab), motor.mul(motor.create(), asMotor(a), asMotor(b)));
      }),
    );
  });

  it('invert deshace la traslación', () => {
    fc.assert(
      fc.property(anyTranslator, (a) => {
        const back = translator.mul(
          translator.create(),
          a,
          translator.invert(translator.create(), a),
        );
        expectClose(back, [0, 0, 0]);
        expectClose(
          asMotor(translator.invert(translator.create(), a)),
          motor.invert(motor.create(), asMotor(a)),
        );
      }),
    );
  });

  it('lerp va de a a b y coincide con motor.slerp (en traslaciones, lerp ya es exacto)', () => {
    fc.assert(
      fc.property(
        anyTranslator,
        anyTranslator,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (a, b, t) => {
          expectClose(translator.lerp(translator.create(), a, b, 0), a);
          expectClose(translator.lerp(translator.create(), a, b, 1), b);
          expectClose(
            asMotor(translator.lerp(translator.create(), a, b, t)),
            motor.slerp(motor.create(), asMotor(a), asMotor(b), t),
          );
        },
      ),
    );
  });
});

describe('sándwich', () => {
  it('sandwichPoint, sandwichLine y sandwichPlane son T·X·T̃ de ganja.js', () => {
    fc.assert(
      fc.property(anyTranslator, anyPoint, anyLine, anyPlane, (t, p, l, pl) => {
        const T = G(t);
        expectClose(
          translator.sandwichPoint(point.create(), t, p),
          fromGanja(LAYOUT.Point, PGA.sw(T, toGanja(LAYOUT.Point, p))),
        );
        expectClose(
          translator.sandwichLine(line.create(), t, l),
          fromGanja(LAYOUT.Line, PGA.sw(T, toGanja(LAYOUT.Line, l))),
        );
        expectClose(
          translator.sandwichPlane(plane.create(), t, pl),
          fromGanja(LAYOUT.Plane, PGA.sw(T, toGanja(LAYOUT.Plane, pl))),
        );
      }),
    );
  });

  it('hace lo mismo que el motor, y las direcciones no se mueven', () => {
    fc.assert(
      fc.property(anyTranslator, anyPoint, anyLine, anyPlane, (t, p, l, pl) => {
        const M = asMotor(t);
        expectClose(
          translator.sandwichPoint(point.create(), t, p),
          motor.sandwichPoint(point.create(), M, p),
        );
        expectClose(
          translator.sandwichLine(line.create(), t, l),
          motor.sandwichLine(line.create(), M, l),
        );
        expectClose(
          translator.sandwichPlane(plane.create(), t, pl),
          motor.sandwichPlane(plane.create(), M, pl),
        );
      }),
    );
    const t = translator.fromTranslation(translator.create(), [5, 6, 7]);
    expect(
      Array.from(
        translator.sandwichPoint(point.create(), t, point.direction(point.create(), 1, 2, 3)),
      ),
    ).toEqual([1, 2, 3, 0]);
    expect(Array.from(translator.sandwichPoint(point.create(), t, point.create()))).toEqual([
      5, 6, 7, 1,
    ]);
  });

  it('los sándwich admiten out = entrada', () => {
    fc.assert(
      fc.property(anyTranslator, anyPoint, anyLine, anyPlane, (t, p, l, pl) => {
        const p2 = point.clone(p);
        expectClose(
          translator.sandwichPoint(p2, t, p2),
          translator.sandwichPoint(point.create(), t, p),
        );
        const l2 = line.clone(l);
        expectClose(
          translator.sandwichLine(l2, t, l2),
          translator.sandwichLine(line.create(), t, l),
        );
        const pl2 = plane.clone(pl);
        expectClose(
          translator.sandwichPlane(pl2, t, pl2),
          translator.sandwichPlane(plane.create(), t, pl),
        );
      }),
    );
  });
});
