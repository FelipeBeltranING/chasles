// chasles/wgsl: las operaciones del motor en WGSL (docs/API.md §7.4), para WebGPU.
//
// Un motor es `struct Motor { r: vec4f, d: vec4f }` con el mismo orden que su Float32Array(8):
//   r = (s, e23, e31, e12)        la parte que gira
//   d = (e01, e02, e03, e0123)    la parte que traslada
// Cada función hace exactamente la misma cuenta que su equivalente en TypeScript; los tests en
// GPU (tests/gpu) lo comprueban.

/** The motor functions in WGSL, in f32, prefixed `chs_`. */
export const motorWGSL = /* wgsl */ `
// chasles: PGA motors. r = (s, e23, e31, e12), d = (e01, e02, e03, e0123).
struct Motor {
  r: vec4f,
  d: vec4f,
}

// Product of quaternions stored as (x, y, z, w).
fn chs_qmul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}

// Rotation by angle radians about an axis through the origin (axis must be unit length):
// motor.fromAxisAngle.
fn chs_from_axis_angle(axis: vec3f, angle: f32) -> Motor {
  let h = 0.5 * angle;
  return Motor(vec4f(cos(h), -sin(h) * axis), vec4f(0.0));
}

// Translation by the vector v: motor.fromTranslation.
fn chs_from_translation(v: vec3f) -> Motor {
  return Motor(vec4f(1.0, 0.0, 0.0, 0.0), vec4f(-0.5 * v, 0.0));
}

// Rotates by the unit quaternion q = (x, y, z, w) first, then translates by v:
// motor.fromRotationTranslation.
fn chs_from_rotation_translation(q: vec4f, v: vec3f) -> Motor {
  return Motor(vec4f(q.w, -q.xyz), chs_qmul(vec4f(-0.5 * v, 0.0), q));
}

// Quaternion (x, y, z, w) of the rotation, like motor.getRotor + rotor.toQuat.
fn chs_to_quat(m: Motor) -> vec4f {
  return vec4f(-m.r.yzw, m.r.x);
}

// Rotates the direction v without translating it (also for normals): motor.sandwichDirection.
fn chs_apply_direction(m: Motor, v: vec3f) -> vec3f {
  let q = -m.r.yzw;
  let w = m.r.x;
  let qq = dot(q, q);
  return ((w * w - qq) * v + 2.0 * dot(q, v) * q + 2.0 * w * cross(q, v)) / (w * w + qq);
}

// Moves the point p (rotates and translates): motor.sandwichVec3.
fn chs_apply_point(m: Motor, p: vec3f) -> vec3f {
  let q = -m.r.yzw;
  let w = m.r.x;
  let qq = dot(q, q);
  let rotated = (w * w - qq) * p + 2.0 * dot(q, p) * q + 2.0 * w * cross(q, p);
  let t = -2.0 * (w * m.d.xyz - m.d.w * q + cross(q, m.d.xyz));
  return (rotated + t) / (w * w + qq);
}

// Composition a·b (first b, then a): motor.mul.
fn chs_mul(a: Motor, b: Motor) -> Motor {
  let pa = vec4f(-a.r.yzw, a.r.x);
  let pb = vec4f(-b.r.yzw, b.r.x);
  let p = chs_qmul(pa, pb);
  return Motor(vec4f(p.w, -p.xyz), chs_qmul(pa, b.d) + chs_qmul(a.d, pb));
}

// 4×4 matrix (column-major): motor.toMat4.
fn chs_to_mat4(m: Motor) -> mat4x4f {
  let q = -m.r.yzw;
  let x = q.x;
  let y = q.y;
  let z = q.z;
  let w = m.r.x;
  let t = -2.0 * (w * m.d.xyz - m.d.w * q + cross(q, m.d.xyz));
  return mat4x4f(
    vec4f(w * w + x * x - y * y - z * z, 2.0 * (x * y + w * z), 2.0 * (x * z - w * y), 0.0),
    vec4f(2.0 * (x * y - w * z), w * w - x * x + y * y - z * z, 2.0 * (y * z + w * x), 0.0),
    vec4f(2.0 * (x * z + w * y), 2.0 * (y * z - w * x), w * w - x * x - y * y + z * z, 0.0),
    vec4f(t, w * w + dot(q, q)),
  );
}
`;

/**
 * The same functions in f16 (half precision: half the memory and bandwidth, about 3 digits of
 * precision). Needs the device feature `shader-f16` and `enable f16;` at the top of the shader,
 * before this code. It uses the same names (`Motor`, `chs_*`) with `vec4h` types, so it cannot go
 * in the same shader as `motorWGSL`.
 */
export const motorWGSLf16 = motorWGSL
  .replaceAll('vec4f', 'vec4h')
  .replaceAll('vec3f', 'vec3h')
  .replaceAll('mat4x4f', 'mat4x4h')
  .replaceAll(': f32', ': f16')
  .replace('PGA motors.', 'PGA motors in f16 (needs `enable f16;`).');
