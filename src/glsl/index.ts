// chasles/glsl: las operaciones del motor en GLSL (docs/API.md §7.3), para inyectarlas en un
// shader (por ejemplo con `onBeforeCompile` de three.js). Compatible con GLSL ES 3.00 (WebGL2):
// no lleva `#version` ni `precision`, así que puede pegarse en cualquier parte del shader.
//
// Un motor son dos vec4 con el mismo orden que su Float32Array(8):
//   r = (s, e23, e31, e12)        la parte que gira
//   d = (e01, e02, e03, e0123)    la parte que traslada
// Cada función hace exactamente la misma cuenta que su equivalente en TypeScript; los tests en
// GPU (tests/gpu) lo comprueban.

/** The motor functions in GLSL, prefixed `chs_` so they do not clash with yours. */
export const motorGLSL = /* glsl */ `
// chasles: PGA motors. r = (s, e23, e31, e12), d = (e01, e02, e03, e0123).

// Product of quaternions stored as (x, y, z, w).
vec4 chs_qmul(vec4 a, vec4 b) {
  return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}

// Rotation by angle radians about an axis through the origin (axis must be unit length):
// motor.fromAxisAngle.
void chs_fromAxisAngle(vec3 axis, float angle, out vec4 r, out vec4 d) {
  float h = 0.5 * angle;
  r = vec4(cos(h), -sin(h) * axis);
  d = vec4(0.0);
}

// Translation by the vector v: motor.fromTranslation.
void chs_fromTranslation(vec3 v, out vec4 r, out vec4 d) {
  r = vec4(1.0, 0.0, 0.0, 0.0);
  d = vec4(-0.5 * v, 0.0);
}

// Rotates by the unit quaternion q = (x, y, z, w) first, then translates by v:
// motor.fromRotationTranslation.
void chs_fromRotationTranslation(vec4 q, vec3 v, out vec4 r, out vec4 d) {
  r = vec4(q.w, -q.xyz);
  d = chs_qmul(vec4(-0.5 * v, 0.0), q);
}

// Quaternion (x, y, z, w) of the rotation, like motor.getRotor + rotor.toQuat.
vec4 chs_toQuat(vec4 r) {
  return vec4(-r.yzw, r.x);
}

// Rotates the direction v without translating it (also for normals): motor.sandwichDirection.
vec3 chs_applyDirection(vec4 r, vec3 v) {
  vec3 q = -r.yzw;
  float w = r.x;
  float qq = dot(q, q);
  return ((w * w - qq) * v + 2.0 * dot(q, v) * q + 2.0 * w * cross(q, v)) / (w * w + qq);
}

// Moves the point p (rotates and translates): motor.sandwichVec3.
vec3 chs_applyPoint(vec4 r, vec4 d, vec3 p) {
  vec3 q = -r.yzw;
  float w = r.x;
  float qq = dot(q, q);
  vec3 rotated = (w * w - qq) * p + 2.0 * dot(q, p) * q + 2.0 * w * cross(q, p);
  vec3 t = -2.0 * (w * d.xyz - d.w * q + cross(q, d.xyz));
  return (rotated + t) / (w * w + qq);
}

// Composition a·b (first b, then a): motor.mul.
void chs_mul(vec4 ar, vec4 ad, vec4 br, vec4 bd, out vec4 r, out vec4 d) {
  vec4 pa = vec4(-ar.yzw, ar.x);
  vec4 pb = vec4(-br.yzw, br.x);
  vec4 p = chs_qmul(pa, pb);
  d = chs_qmul(pa, bd) + chs_qmul(ad, pb);
  r = vec4(p.w, -p.xyz);
}

// 4×4 matrix (column-major, like GLSL's mat4): motor.toMat4.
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
