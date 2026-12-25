// Tests de chasles/tsl que no necesitan una GPU. Que las cuentas de los nodos y el render coinciden
// con la librería y con instanceMatrix se comprueba en una GPU con tests/gpu/tsl.html.
import { MeshStandardMaterial } from 'three';
import { positionLocal } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { patchNodeMaterialForMotors } from '../src/tsl/index.js';

describe('patchNodeMaterialForMotors', () => {
  it('devuelve el mismo material, con un positionNode', () => {
    const material = new MeshStandardNodeMaterial();
    expect(material.positionNode).toBeNull();
    expect(patchNodeMaterialForMotors(material)).toBe(material);
    expect(material.positionNode?.isNode).toBe(true);
    expect(material.normalNode).toBeNull(); // normalNode queda libre para quien use el material
  });

  it('sustituye el positionNode anterior por uno nuevo, que lo envuelve', () => {
    const material = new MeshStandardNodeMaterial();
    material.positionNode = positionLocal;
    patchNodeMaterialForMotors(material);
    expect(material.positionNode).not.toBe(positionLocal);
    expect(material.positionNode?.isNode).toBe(true);
  });

  it('acepta los materiales normales, que WebGPURenderer convierte', () => {
    const material = patchNodeMaterialForMotors(new MeshStandardMaterial());
    expect((material as { positionNode?: { isNode?: boolean } }).positionNode?.isNode).toBe(true);
  });
});
