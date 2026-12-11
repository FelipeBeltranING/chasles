// Tests en Node de las cadenas de shader: que declaran lo que promete docs/API.md §7.3 y §7.4.
// Que además calculan lo mismo que TypeScript se comprueba en una GPU de verdad con tests/gpu.
import { describe, expect, it } from 'vitest';
import { motorGLSL } from '../src/glsl/index.js';
import { motorWGSL, motorWGSLf16 } from '../src/wgsl/index.js';

/** Quita espacios repetidos para comparar firmas sin depender del formato. */
const squash = (s: string) => s.replace(/\s+/g, ' ');

describe('chasles/glsl', () => {
  it.each([
    'vec3 chs_applyPoint(vec4 r, vec4 d, vec3 p)',
    'vec3 chs_applyDirection(vec4 r, vec3 v)',
    'void chs_mul(vec4 ar, vec4 ad, vec4 br, vec4 bd, out vec4 r, out vec4 d)',
    'mat4 chs_toMat4(vec4 r, vec4 d)',
    'vec4 chs_toQuat(vec4 r)',
    'void chs_fromAxisAngle(vec3 axis, float angle, out vec4 r, out vec4 d)',
    'void chs_fromTranslation(vec3 v, out vec4 r, out vec4 d)',
    'void chs_fromRotationTranslation(vec4 q, vec3 v, out vec4 r, out vec4 d)',
  ])('declara %s', (signature) => {
    expect(squash(motorGLSL)).toContain(`${signature} {`);
  });

  it('se puede pegar en cualquier parte: sin #version ni precision', () => {
    expect(motorGLSL).not.toMatch(/#version|precision /);
  });

  it('todas las funciones llevan el prefijo chs_', () => {
    const names = [...motorGLSL.matchAll(/^(?:vec[34]|mat4|void|float) (\w+)\(/gm)].map(
      (m) => m[1],
    );
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).toMatch(/^chs_/);
  });
});

describe('chasles/wgsl', () => {
  it.each([
    'fn chs_apply_point(m: Motor, p: vec3f) -> vec3f',
    'fn chs_apply_direction(m: Motor, v: vec3f) -> vec3f',
    'fn chs_mul(a: Motor, b: Motor) -> Motor',
    'fn chs_to_mat4(m: Motor) -> mat4x4f',
    'fn chs_to_quat(m: Motor) -> vec4f',
    'fn chs_from_axis_angle(axis: vec3f, angle: f32) -> Motor',
    'fn chs_from_translation(v: vec3f) -> Motor',
    'fn chs_from_rotation_translation(q: vec4f, v: vec3f) -> Motor',
  ])('declara %s', (signature) => {
    expect(squash(motorWGSL)).toContain(`${signature} {`);
  });

  it('declara struct Motor { r: vec4f, d: vec4f }', () => {
    expect(squash(motorWGSL)).toContain('struct Motor { r: vec4f, d: vec4f, }');
  });

  it('todas las funciones llevan el prefijo chs_', () => {
    const names = [...motorWGSL.matchAll(/^fn (\w+)\(/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).toMatch(/^chs_/);
  });

  it('la versión f16 es la misma con tipos de media precisión y sin ningún tipo f32', () => {
    expect(motorWGSLf16).not.toMatch(/\b(vec[234]f|mat\dx\df|f32)\b/);
    expect(squash(motorWGSLf16)).toContain('fn chs_apply_point(m: Motor, p: vec3h) -> vec3h {');
    expect(squash(motorWGSLf16)).toContain('struct Motor { r: vec4h, d: vec4h, }');
    expect(squash(motorWGSLf16)).toContain(
      'fn chs_from_axis_angle(axis: vec3h, angle: f16) -> Motor {',
    );
    expect(motorWGSLf16).not.toMatch(/^\s*enable f16;/m); // la directiva la pone el usuario
    const shape = (s: string) =>
      s.replace(/vec(\d)[fh]|mat4x4[fh]|\bf(?:32|16)\b/g, 'T').replace(/^\/\/.*$/gm, '');
    expect(shape(motorWGSLf16)).toBe(shape(motorWGSL));
  });
});
