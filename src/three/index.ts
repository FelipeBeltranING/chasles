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
 * Pone en `obj.position` y `obj.quaternion` el movimiento del motor (normalizado). No toca la
 * escala. Después, three.js recalcula `obj.matrix` como siempre.
 */
export function applyMotorToObject3D<T extends Object3D>(obj: T, m: ReadonlyMotor): T {
  motor.toRotationTranslation(tmpQ, tmpV, m);
  obj.quaternion.set(tmpQ[0] ?? 0, tmpQ[1] ?? 0, tmpQ[2] ?? 0, tmpQ[3] ?? 1);
  obj.position.set(tmpV[0] ?? 0, tmpV[1] ?? 0, tmpV[2] ?? 0);
  return obj;
}

/**
 * Motor de la transformación local del objeto (`position` y `quaternion`, relativa a su padre).
 * Ignora la escala. Supone un `quaternion` unitario, como lo mantiene three.js.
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

/** Escribe en `target` la matriz del motor (`motor.toMat4`). */
export function motorToMatrix4(target: Matrix4, m: ReadonlyMotor): Matrix4 {
  motor.toMat4(target.elements, m);
  return target;
}

const tmpM = new Array<number>(16).fill(0);

/**
 * Motor a partir de una Matrix4 de giro, traslación y escala (sin cizalla). Ignora la escala:
 * divide cada columna de la parte 3×3 entre su longitud antes de `motor.fromMat4`, como hace
 * `Matrix4.decompose`. Una escala negativa (reflexión) no es un movimiento rígido: no se admite.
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

/** Nombres de los atributos por instancia que usa `patchMaterialForMotors`. */
export const MOTOR_ATTRIBUTES = { r: 'chs_motorR', d: 'chs_motorD' } as const;

/** Lo que devuelve `createMotorInstances`. */
export interface MotorInstances {
  /** count × 8 números: el motor de la instancia i está en [8i, 8i + 8). Escribe con motor.*. */
  motors: Float32Array;
  /** El buffer intercalado (stride 8) del que leen los dos atributos vec4. */
  buffer: InstancedInterleavedBuffer;
  /** Avisa a three.js de que `motors` cambió (súbelo a la GPU en el próximo render). */
  update(): void;
}

/**
 * Prepara `geometry` para dibujar `count` instancias movidas cada una por su motor: añade los
 * atributos por instancia `chs_motorR` (offset 0) y `chs_motorD` (offset 4) sobre un único
 * InstancedInterleavedBuffer de stride 8. Todos los motores empiezan en la identidad.
 *
 * Úsalo con un `InstancedMesh(geometry, patchMaterialForMotors(material), count)` (deja su
 * `instanceMatrix` en la identidad) o con una InstancedBufferGeometry (aquí se pone su
 * `instanceCount`). three.js calcula la esfera envolvente sin los motores: pon
 * `frustumCulled = false` o calcula tú la esfera.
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
 * Hace que el material mueva cada instancia con su motor (`chs_motorR`, `chs_motorD`, ver
 * `createMotorInstances`). Inyecta `motorGLSL` con `onBeforeCompile` (conservando el que ya
 * hubiera) y aplica el motor después del skinning y los morph targets, justo donde three.js
 * aplicaría `instanceMatrix`: la posición con `chs_applyPoint` y la normal y la tangente con
 * `chs_applyDirection`. Sirve para los materiales de malla (MeshStandardMaterial, etc.) y para
 * MeshDepthMaterial y MeshDistanceMaterial (úsalos como `customDepthMaterial` /
 * `customDistanceMaterial` para que las sombras también se muevan). Devuelve el mismo material.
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
 * Modifica el vertex shader de three.js (exportada para los tests). Si el shader no tiene
 * `#include <skinning_vertex>` (no es de malla), lo deja igual y avisa por consola.
 */
export function patchVertexShader(shader: ShaderLike): void {
  const { r, d } = MOTOR_ATTRIBUTES;
  let vs = shader.vertexShader;
  if (!vs.includes('#include <skinning_vertex>')) {
    console.warn('chasles/three: este material no es de malla; no se le aplica el motor.');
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
