// chasles/three: adaptador para three.js (docs/API.md §7.5). three es una dependencia peer
// opcional: solo hace falta instalarla si se usa este módulo.
//
// - Object3D y Matrix4 ⇄ motor (la escala se ignora: un motor solo gira y traslada).
// - Instancing con 8 floats por instancia (dos vec4) en vez de los 16 de una mat4.
import {
  type BufferGeometry,
  type InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  type Material,
  type Matrix4,
  type Object3D,
} from 'three';
import { motorGLSL } from '../glsl/index.js';
import * as motor from '../motor.js';
import type { Motor, ReadonlyMotor } from '../types.js';

// La librería compila sin las definiciones del navegador ni de Node: solo usamos console.warn.
declare const console: { warn(message: string): void };

const tmpQ = [0, 0, 0, 1];
const tmpV = [0, 0, 0];

/**
 * Sets `obj.position` and `obj.quaternion` to the motion of the motor. Leaves the scale alone.
 * three.js then rebuilds `obj.matrix` as usual. The motor need not be normalized: the quaternion
 * is scaled to length 1, as three.js expects, so the object moves the way the motor's sandwich
 * moves points.
 */
export function applyMotorToObject3D<T extends Object3D>(obj: T, m: ReadonlyMotor): T {
  motor.toRotationTranslation(tmpQ, tmpV, m);
  obj.quaternion.set(tmpQ[0] ?? 0, tmpQ[1] ?? 0, tmpQ[2] ?? 0, tmpQ[3] ?? 1).normalize();
  obj.position.set(tmpV[0] ?? 0, tmpV[1] ?? 0, tmpV[2] ?? 0);
  return obj;
}

/**
 * Motor of the object's local transform (`position` and `quaternion`, relative to its parent).
 * Ignores the scale. Assumes a unit `quaternion`, as three.js keeps it.
 */
export function motorFromObject3D(out: Motor, obj: Object3D): Motor {
  const q = obj.quaternion;
  const p = obj.position;
  tmpQ[0] = q.x;
  tmpQ[1] = q.y;
  tmpQ[2] = q.z;
  tmpQ[3] = q.w;
  tmpV[0] = p.x;
  tmpV[1] = p.y;
  tmpV[2] = p.z;
  return motor.fromRotationTranslation(out, tmpQ, tmpV);
}

/** Writes the motor's matrix (`motor.toMat4`) into `target`. */
export function motorToMatrix4(target: Matrix4, m: ReadonlyMotor): Matrix4 {
  motor.toMat4(target.elements, m);
  return target;
}

const tmpM = new Array<number>(16).fill(0);

/**
 * Motor from a Matrix4 of rotation, translation and scale (no shear). Ignores the scale: divides
 * each column of the 3×3 part by its length before `motor.fromMat4`, like `Matrix4.decompose`. A
 * negative scale (a reflection) is not a rigid motion: it is not supported.
 */
export function motorFromMatrix4(out: Motor, m: Matrix4): Motor {
  const e = m.elements;
  for (let col = 0; col < 3; col++) {
    const x = e[col * 4] ?? 0;
    const y = e[col * 4 + 1] ?? 0;
    const z = e[col * 4 + 2] ?? 0;
    const inv = 1 / Math.hypot(x, y, z);
    tmpM[col * 4] = x * inv;
    tmpM[col * 4 + 1] = y * inv;
    tmpM[col * 4 + 2] = z * inv;
    tmpM[col * 4 + 3] = 0;
  }
  tmpM[12] = e[12] ?? 0;
  tmpM[13] = e[13] ?? 0;
  tmpM[14] = e[14] ?? 0;
  tmpM[15] = 1;
  return motor.fromMat4(out, tmpM);
}

/** Names of the per-instance attributes that `patchMaterialForMotors` uses. */
export const MOTOR_ATTRIBUTES = { r: 'chs_motorR', d: 'chs_motorD' } as const;

/** What `createMotorInstances` returns. */
export interface MotorInstances {
  /** count × 8 numbers: the motor of instance i is at [8i, 8i + 8). Write with motor.*. */
  motors: Float32Array;
  /** The interleaved buffer (stride 8) that both vec4 attributes read from. */
  buffer: InstancedInterleavedBuffer;
  /** Tells three.js that `motors` changed (upload it to the GPU on the next render). */
  update(): void;
}

/**
 * Prepares `geometry` to draw `count` instances, each moved by its own motor: adds the per-instance
 * attributes `chs_motorR` (offset 0) and `chs_motorD` (offset 4) on a single
 * InstancedInterleavedBuffer of stride 8. All motors start at the identity.
 *
 * Use it with an `InstancedMesh(geometry, patchMaterialForMotors(material), count)` (leave its
 * `instanceMatrix` at the identity) or with an InstancedBufferGeometry (its `instanceCount` is set
 * here). three.js computes the bounding sphere without the motors: set `frustumCulled = false` or
 * compute the sphere yourself.
 */
export function createMotorInstances(geometry: BufferGeometry, count: number): MotorInstances {
  const motors = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) motors[i * 8] = 1;
  const buffer = new InstancedInterleavedBuffer(motors, 8, 1);
  geometry.setAttribute(MOTOR_ATTRIBUTES.r, new InterleavedBufferAttribute(buffer, 4, 0));
  geometry.setAttribute(MOTOR_ATTRIBUTES.d, new InterleavedBufferAttribute(buffer, 4, 4));
  const instanced = geometry as InstancedBufferGeometry;
  if (instanced.isInstancedBufferGeometry) instanced.instanceCount = count;
  return {
    motors,
    buffer,
    update() {
      buffer.needsUpdate = true;
    },
  };
}

/** Parámetros del shader que recibe `onBeforeCompile` (solo usamos el vertex shader). */
interface ShaderLike {
  vertexShader: string;
}

/**
 * Makes the material move each instance by its motor (`chs_motorR`, `chs_motorD`, see
 * `createMotorInstances`). Injects `motorGLSL` with `onBeforeCompile` (keeping any existing one)
 * and applies the motor after skinning and morph targets, right where three.js would apply
 * `instanceMatrix`: the position with `chs_applyPoint`, and the normal and tangent with
 * `chs_applyDirection`. Works for mesh materials (MeshStandardMaterial, etc.) and for
 * MeshDepthMaterial and MeshDistanceMaterial (use them as `customDepthMaterial` /
 * `customDistanceMaterial` so shadows move too). Returns the same material.
 *
 * Only for `WebGLRenderer`: `WebGPURenderer` ignores `onBeforeCompile`. There, use
 * `patchNodeMaterialForMotors` from `chasles/tsl`.
 */
export function patchMaterialForMotors<T extends Material>(material: T): T {
  const previous = material.onBeforeCompile.bind(material);
  const previousKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    patchVertexShader(shader);
  };
  material.customProgramCacheKey = () => `${previousKey()}|chasles-motor`;
  return material;
}

/**
 * Edits a three.js vertex shader (exported for the tests). If the shader has no `#include
 * <skinning_vertex>` (it is not a mesh shader), it leaves it as is and warns on the console.
 */
export function patchVertexShader(shader: ShaderLike): void {
  const { r, d } = MOTOR_ATTRIBUTES;
  let vs = shader.vertexShader;
  if (!vs.includes('#include <skinning_vertex>')) {
    console.warn('chasles/three: not a mesh material, so the motor is not applied.');
    return;
  }
  vs = vs.replace(
    'void main() {',
    `attribute vec4 ${r};\nattribute vec4 ${d};\n${motorGLSL}\nvoid main() {`,
  );
  vs = vs.replace(
    '#include <skinnormal_vertex>',
    `#include <skinnormal_vertex>
objectNormal = chs_applyDirection(${r}, objectNormal);
#ifdef USE_TANGENT
objectTangent = chs_applyDirection(${r}, objectTangent);
#endif`,
  );
  vs = vs.replace(
    '#include <skinning_vertex>',
    `#include <skinning_vertex>\ntransformed = chs_applyPoint(${r}, ${d}, transformed);`,
  );
  shader.vertexShader = vs;
}
