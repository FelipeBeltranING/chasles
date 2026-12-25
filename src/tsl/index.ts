// chasles/tsl: el motor en TSL, el lenguaje de shaders de los materiales de nodos de three.js, para
// WebGPURenderer (docs/API.md §7.6). Va aparte de chasles/three porque `three/tsl` no existe en
// las versiones antiguas de three que aquel admite, y para no cargarlo si solo se usa WebGL.
//
// Los nodos hacen la misma cuenta que chs_applyPoint y chs_applyDirection. Son nodos de TSL y no
// WGSL a mano, así que también valen cuando WebGPURenderer recurre a WebGL2.
import {
  attribute,
  cross,
  dot,
  Fn,
  normalLocal,
  positionLocal,
  positionPrevious,
  tangentLocal,
  vec3,
} from 'three/tsl';
import type { Material, Node } from 'three/webgpu';
import { MOTOR_ATTRIBUTES } from '../three/index.js';

/**
 * Moves the point `p` (rotates and translates), in TSL: `motor.sandwichVec3`. `r` and `d` are the
 * two halves of the motor, `(s, e23, e31, e12)` and `(e01, e02, e03, e0123)`. The motor need not
 * be normalized.
 */
export function motorApplyPoint(r: Node<'vec4'>, d: Node<'vec4'>, p: Node<'vec3'>): Node<'vec3'> {
  const q = r.yzw.negate();
  const w = r.x;
  const qq = dot(q, q);
  const rotated = p
    .mul(w.mul(w).sub(qq))
    .add(q.mul(dot(q, p).mul(2)))
    .add(cross(q, p).mul(w.mul(2)));
  const t = d.xyz.mul(w).sub(q.mul(d.w)).add(cross(q, d.xyz)).mul(-2);
  return rotated.add(t).div(w.mul(w).add(qq));
}

/**
 * Rotates the direction `v` without translating it (also for normals), in TSL:
 * `motor.sandwichDirection`. It only needs `r`, the rotating half of the motor.
 */
export function motorApplyDirection(r: Node<'vec4'>, v: Node<'vec3'>): Node<'vec3'> {
  const q = r.yzw.negate();
  const w = r.x;
  const qq = dot(q, q);
  return v
    .mul(w.mul(w).sub(qq))
    .add(q.mul(dot(q, v).mul(2)))
    .add(cross(q, v).mul(w.mul(2)))
    .div(w.mul(w).add(qq));
}

/** `needsPreviousData` de three.js no está en sus tipos. */
interface VelocityBuilder {
  needsPreviousData?(): boolean;
}

/**
 * Makes the material move each instance by its motor under `WebGPURenderer`. It does for
 * `WebGPURenderer` what `patchMaterialForMotors` does for `WebGLRenderer`: create the motors with
 * `createMotorInstances` from `chasles/three`. Takes node materials (`MeshStandardNodeMaterial`,
 * etc.) and the plain mesh materials (`MeshStandardMaterial`, etc.) that `WebGPURenderer` converts.
 *
 * Sets `material.positionNode`, which moves the position, the normal and the tangent after
 * skinning, morph targets and displacement; if the material already had a `positionNode`, the
 * motor is applied to its result. Shadows move too, with nothing else to patch. In the `velocity`
 * pass (TAA, motion blur) the motors count as still: it sees the camera and the object move, but
 * not a change in the motors. As in three.js itself, that pass also ignores `displacementMap` and a
 * previous `positionNode`, so with them its values are not exact. Needs three.js 0.185 or later. Returns the same material.
 */
export function patchNodeMaterialForMotors<T extends Material>(material: T): T {
  const target = material as T & { positionNode?: Node<'vec3'> | null };
  const previous = target.positionNode;
  target.positionNode = Fn((builder) => {
    const r = attribute<'vec4'>(MOTOR_ATTRIBUTES.r, 'vec4');
    const d = attribute<'vec4'>(MOTOR_ATTRIBUTES.d, 'vec4');
    // La posición primero: el nodo anterior puede leer la normal sin girar.
    const p = vec3(previous ?? positionLocal).toVar();
    if (builder.geometry?.hasAttribute('normal')) {
      normalLocal.assign(motorApplyDirection(r, normalLocal));
    }
    if (builder.geometry?.hasAttribute('tangent')) {
      tangentLocal.assign(motorApplyDirection(r, tangentLocal));
    }
    if ((builder as VelocityBuilder).needsPreviousData?.()) {
      positionPrevious.assign(motorApplyPoint(r, d, positionPrevious));
    }
    return motorApplyPoint(r, d, p);
  })();
  return material;
}
