// chasles/glsl: las operaciones del motor en GLSL (docs/API.md §7.3), para inyectarlas en un
// shader (por ejemplo con `onBeforeCompile` de three.js). Compatible con GLSL ES 3.00 (WebGL2):
// no lleva `#version` ni `precision`, así que puede pegarse en cualquier parte del shader.
//
// Un motor son dos vec4 con el mismo orden que su Float32Array(8):
//   r = (s, e23, e31, e12)        la parte que gira
//   d = (e01, e02, e03, e0123)    la parte que traslada
// Cada función hace exactamente la misma cuenta que su equivalente en TypeScript; los tests en
// GPU (tests/gpu) lo comprueban.

/** Funciones GLSL del motor, con prefijo `chs_` para no chocar con las del usuario. */
export const motorGLSL = /* glsl */ `
// chasles: motores de PGA. r = (s, e23, e31, e12), d = (e01, e02, e03, e0123).

// Producto de cuaterniones guardados como (x, y, z, w).
vec4 chs_qmul(vec4 a, vec4 b) {
  return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}

// Cuaternión (x, y, z, w) del giro, como motor.getRotor + rotor.toQuat.
vec4 chs_toQuat(vec4 r) {
  return vec4(-r.yzw, r.x);
}

// Gira la dirección v sin trasladarla (también sirve para normales): motor.sandwichDirection.
vec3 chs_applyDirection(vec4 r, vec3 v) {
  vec3 q = -r.yzw;
  float w = r.x;
  float qq = dot(q, q);
  return ((w * w - qq) * v + 2.0 * dot(q, v) * q + 2.0 * w * cross(q, v)) / (w * w + qq);
}

// Mueve el punto p (gira y traslada): motor.sandwichVec3.
vec3 chs_applyPoint(vec4 r, vec4 d, vec3 p) {
  vec3 q = -r.yzw;
  float w = r.x;
  float qq = dot(q, q);
  vec3 rotated = (w * w - qq) * p + 2.0 * dot(q, p) * q + 2.0 * w * cross(q, p);
  vec3 t = -2.0 * (w * d.xyz - d.w * q + cross(q, d.xyz));
  return (rotated + t) / (w * w + qq);
}

// Composición a·b (primero b, luego a): motor.mul.
void chs_mul(vec4 ar, vec4 ad, vec4 br, vec4 bd, out vec4 r, out vec4 d) {
  vec4 pa = vec4(-ar.yzw, ar.x);
  vec4 pb = vec4(-br.yzw, br.x);
  vec4 p = chs_qmul(pa, pb);
  d = chs_qmul(pa, bd) + chs_qmul(ad, pb);
  r = vec4(p.w, -p.xyz);
}

// Matriz 4×4 (por columnas, como mat4 de GLSL): motor.toMat4.
mat4 chs_toMat4(vec4 r, vec4 d) {
  vec3 q = -r.yzw;
  float x = q.x;
  float y = q.y;
  float z = q.z;
  float w = r.x;
  vec3 t = -2.0 * (w * d.xyz - d.w * q + cross(q, d.xyz));
  return mat4(
    w * w + x * x - y * y - z * z, 2.0 * (x * y + w * z), 2.0 * (x * z - w * y), 0.0,
    2.0 * (x * y - w * z), w * w - x * x + y * y - z * z, 2.0 * (y * z + w * x), 0.0,
    2.0 * (x * z + w * y), 2.0 * (y * z - w * x), w * w - x * x - y * y + z * z, 0.0,
    t, w * w + dot(q, q)
  );
}
`;
