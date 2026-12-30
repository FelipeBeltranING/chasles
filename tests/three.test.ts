// Tests del adaptador chasles/three con three.js de verdad (sus clases funcionan en Node).
// Que el render instanciado coincide con el de instanceMatrix se comprueba en una GPU con
// tests/gpu/three.html.
import * as fc from 'fast-check';
import {
  BoxGeometry,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  type InterleavedBufferAttribute,
  Matrix4,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  ShaderLib,
  Vector3,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { motorGLSL } from '../src/glsl/index.js';
import * as motor from '../src/motor.js';
import {
  applyMotorToObject3D,
  createMotorInstances,
  MOTOR_ATTRIBUTES,
  motorFromMatrix4,
  motorFromObject3D,
  motorToMatrix4,
  patchMaterialForMotors,
  patchVertexShader,
} from '../src/three/index.js';
import { angle, expectClose, unitAxis, vec3 } from './helpers.js';

// Los tests compilan sin las definiciones de Node ni del navegador: solo usamos console.warn.
declare const console: { warn(...args: unknown[]): void };

const rigid = fc.tuple(unitAxis, angle, vec3).map(([a, t, v]) => ({
  q: new Quaternion().setFromAxisAngle(new Vector3(...a), t),
  v: new Vector3(...v),
}));
const scale = fc
  .tuple(
    fc.double({ min: 0.2, max: 5, noNaN: true }),
    fc.double({ min: 0.2, max: 5, noNaN: true }),
    fc.double({ min: 0.2, max: 5, noNaN: true }),
  )
  .map((s) => new Vector3(...s));

/** Igualdad de motores salvo signo (M y −M son el mismo movimiento). */
function expectSameMotor(actual: ArrayLike<number>, expected: ArrayLike<number>): void {
  let dot = 0;
  for (let i = 0; i < 8; i++) dot += (actual[i] ?? 0) * (expected[i] ?? 0);
  expectClose(
    Array.from(actual, (x) => (dot < 0 ? -x : x)),
    expected,
  );
}

describe('Object3D y Matrix4', () => {
  it('applyMotorToObject3D da la misma matriz y mueve los puntos igual que el motor', () => {
    fc.assert(
      fc.property(rigid, vec3, ({ q, v }, p) => {
        const m = motor.fromRotationTranslation(motor.create(), q.toArray(), v.toArray());
        const obj = applyMotorToObject3D(new Object3D(), m);
        obj.updateMatrix();
        expectClose(obj.matrix.elements, motor.toMat4(new Float32Array(16), m));
        expectClose(
          new Vector3(...p).applyMatrix4(obj.matrix).toArray(),
          motor.sandwichVec3([0, 0, 0], m, p),
        );
      }),
    );
  });

  it('applyMotorToObject3D con un motor sin normalizar mueve los puntos igual que su sándwich', () => {
    // Un motor que ha acumulado deriva: |r|² ≠ 1 y r·d ≠ 0. three.js supone un cuaternión
    // unitario, así que sin normalizarlo el objeto se deformaría.
    const drift = fc.tuple(fc.double({ min: 0.2, max: 5, noNaN: true }), vec3);
    fc.assert(
      fc.property(rigid, drift, vec3, ({ q, v }, [k, d], p) => {
        const m = motor.fromRotationTranslation(motor.create(), q.toArray(), v.toArray());
        const drifted = motor.clone(m);
        for (let i = 0; i < 8; i++) drifted[i] = (drifted[i] ?? 0) * k;
        for (let i = 0; i < 3; i++) drifted[4 + i] = (drifted[4 + i] ?? 0) + 1e-3 * (d[i] ?? 0);
        const obj = applyMotorToObject3D(new Object3D(), drifted);
        obj.updateMatrix();
        expect(obj.quaternion.length()).toBeCloseTo(1, 12);
        expectClose(
          new Vector3(...p).applyMatrix4(obj.matrix).toArray(),
          motor.sandwichVec3([0, 0, 0], drifted, p),
        );
        expectClose(
          obj.matrix.elements,
          motor.toMat4(new Float32Array(16), motor.normalize(motor.create(), drifted)),
        );
      }),
    );
  });

  it('applyMotorToObject3D no toca la escala', () => {
    const obj = new Object3D();
    obj.scale.set(2, 3, 4);
    applyMotorToObject3D(obj, motor.fromTranslation(motor.create(), [1, 2, 3]));
    expect(obj.scale.toArray()).toEqual([2, 3, 4]);
    expect(obj.position.toArray()).toEqual([1, 2, 3]);
  });

  it('motorFromObject3D lee position y quaternion, ignora la escala, y es la inversa', () => {
    fc.assert(
      fc.property(rigid, scale, ({ q, v }, s) => {
        const obj = new Object3D();
        obj.position.copy(v);
        obj.quaternion.copy(q);
        obj.scale.copy(s);
        const m = motorFromObject3D(motor.create(), obj);
        expectClose(m, motor.fromRotationTranslation(motor.create(), q.toArray(), v.toArray()));
        const back = applyMotorToObject3D(new Object3D(), m);
        expectClose(back.position.toArray(), v.toArray());
        expectSameMotor(motorFromObject3D(motor.create(), back), m);
      }),
    );
  });

  it('motorToMatrix4 es motor.toMat4 y motorFromMatrix4 la deshace', () => {
    fc.assert(
      fc.property(rigid, ({ q, v }) => {
        const m = motor.fromRotationTranslation(motor.create(), q.toArray(), v.toArray());
        const mat = motorToMatrix4(new Matrix4(), m);
        expectClose(mat.elements, new Matrix4().compose(v, q, new Vector3(1, 1, 1)).elements);
        expectSameMotor(motorFromMatrix4(motor.create(), mat), m);
      }),
    );
  });

  it('motorFromMatrix4 ignora la escala, también distinta en cada eje', () => {
    fc.assert(
      fc.property(rigid, scale, ({ q, v }, s) => {
        const mat = new Matrix4().compose(v, q, s);
        expectSameMotor(
          motorFromMatrix4(motor.create(), mat),
          motor.fromRotationTranslation(motor.create(), q.toArray(), v.toArray()),
        );
      }),
    );
  });
});

describe('createMotorInstances', () => {
  it('añade dos vec4 por instancia sobre un único buffer intercalado de stride 8', () => {
    const geometry = new BoxGeometry();
    const { motors, buffer } = createMotorInstances(geometry, 5);
    expect(buffer).toBeInstanceOf(InstancedInterleavedBuffer);
    expect(buffer.stride).toBe(8);
    expect(buffer.meshPerAttribute).toBe(1);
    expect(buffer.array).toBe(motors);
    const r = geometry.getAttribute(MOTOR_ATTRIBUTES.r) as InterleavedBufferAttribute;
    const d = geometry.getAttribute(MOTOR_ATTRIBUTES.d) as InterleavedBufferAttribute;
    expect([r.itemSize, r.offset, r.data]).toEqual([4, 0, buffer]);
    expect([d.itemSize, d.offset, d.data]).toEqual([4, 4, buffer]);
  });

  it('todos empiezan en la identidad, y un motor escrito se lee en los atributos', () => {
    const geometry = new BoxGeometry();
    const { motors } = createMotorInstances(geometry, 3);
    for (let i = 0; i < 3; i++) {
      expect(Array.from(motors.subarray(i * 8, i * 8 + 8))).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    }
    const m = motor.fromAxisAngle(motor.create(), [0, 1, 0], 1);
    motors.set(m, 8);
    const r = geometry.getAttribute(MOTOR_ATTRIBUTES.r);
    expectClose([r.getX(1), r.getY(1), r.getZ(1), r.getW(1)], m.subarray(0, 4));
  });

  it('update avisa a three.js; con InstancedBufferGeometry pone instanceCount', () => {
    const geometry = new InstancedBufferGeometry();
    const inst = createMotorInstances(geometry, 7);
    expect(geometry.instanceCount).toBe(7);
    const version = inst.buffer.version;
    inst.update();
    expect(inst.buffer.version).toBe(version + 1);
  });
});

describe('patchMaterialForMotors', () => {
  it('inyecta motorGLSL y aplica el motor después del skinning, como instanceMatrix', () => {
    const shader = { vertexShader: ShaderLib.standard.vertexShader };
    patchVertexShader(shader);
    const vs = shader.vertexShader;
    expect(vs).toContain(motorGLSL);
    expect(vs).toContain('attribute vec4 chs_motorR;');
    expect(vs).toContain('attribute vec4 chs_motorD;');
    const point = vs.indexOf('transformed = chs_applyPoint(chs_motorR, chs_motorD, transformed);');
    const normal = vs.indexOf('objectNormal = chs_applyDirection(chs_motorR, objectNormal);');
    expect(point).toBeGreaterThan(vs.indexOf('#include <skinning_vertex>'));
    expect(point).toBeLessThan(vs.indexOf('#include <project_vertex>'));
    expect(normal).toBeGreaterThan(vs.indexOf('#include <skinnormal_vertex>'));
    expect(normal).toBeLessThan(vs.indexOf('#include <defaultnormal_vertex>'));
    expect(vs).toContain('objectTangent = chs_applyDirection(chs_motorR, objectTangent);');
  });

  it('funciona con el material de profundidad (sombras)', () => {
    const shader = { vertexShader: ShaderLib.depth.vertexShader };
    patchVertexShader(shader);
    expect(shader.vertexShader).toContain('transformed = chs_applyPoint(');
  });

  it('conserva el onBeforeCompile anterior y cambia la clave de caché del programa', () => {
    const material = new MeshStandardMaterial();
    const before = vi.fn();
    material.onBeforeCompile = before;
    const key = material.customProgramCacheKey();
    expect(patchMaterialForMotors(material)).toBe(material);
    expect(material.customProgramCacheKey()).not.toBe(key);
    const shader = { ...ShaderLib.standard, uniforms: {} };
    // biome-ignore lint/suspicious/noExplicitAny: el renderer no hace falta para este test
    material.onBeforeCompile(shader as any, undefined as any);
    expect(before).toHaveBeenCalledOnce();
    expect(shader.vertexShader).toContain('chs_applyPoint');
    expect(patchMaterialForMotors(new MeshDepthMaterial())).toBeInstanceOf(MeshDepthMaterial);
  });

  it('un material que no es de malla queda igual y avisa', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const shader = { vertexShader: ShaderLib.points.vertexShader };
    patchVertexShader(shader);
    expect(shader.vertexShader).toBe(ShaderLib.points.vertexShader);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
