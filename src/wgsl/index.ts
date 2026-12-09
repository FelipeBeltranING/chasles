// chasles/wgsl: las operaciones del motor en WGSL (docs/API.md §7.4), para WebGPU.
//
// Un motor es `struct Motor { r: vec4f, d: vec4f }` con el mismo orden que su Float32Array(8):
//   r = (s, e23, e31, e12)        la parte que gira
//   d = (e01, e02, e03, e0123)    la parte que traslada
// Cada función hace exactamente la misma cuenta que su equivalente en TypeScript; los tests en
// GPU (tests/gpu) lo comprueban.

/** Funciones WGSL del motor en f32, con prefijo `chs_`. */
export const motorWGSL = /* wgsl */ `
// chasles: motores de PGA. r = (s, e23, e31, e12), d = (e01, e02, e03, e0123).
struct Motor {
  r: vec4f,
  d: vec4f,
}

// Producto de cuaterniones guardados como (x, y, z, w).
fn chs_qmul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}

// Cuaternión (x, y, z, w) del giro, como motor.getRotor + rotor.toQuat.
fn chs_to_quat(m: Motor) -> vec4f {
  return vec4f(-m.r.yzw, m.r.x);
}

// Gira la dirección v sin trasladarla (también sirve para normales): motor.sandwichDirection.
fn chs_apply_direction(m: Motor, v: vec3f) -> vec3f {
  let q = -m.r.yzw;
  let w = m.r.x;
  let qq = dot(q, q);
  return ((w * w - qq) * v + 2.0 * dot(q, v) * q + 2.0 * w * cross(q, v)) / (w * w + qq);
}

// Mueve el punto p (gira y traslada): motor.sandwichVec3.
fn chs_apply_point(m: Motor, p: vec3f) -> vec3f {
  let q = -m.r.yzw;
  let w = m.r.x;
  let qq = dot(q, q);
  let rotated = (w * w - qq) * p + 2.0 * dot(q, p) * q + 2.0 * w * cross(q, p);
  let t = -2.0 * (w * m.d.xyz - m.d.w * q + cross(q, m.d.xyz));
  return (rotated + t) / (w * w + qq);
}

// Composición a·b (primero b, luego a): motor.mul.
fn chs_mul(a: Motor, b: Motor) -> Motor {
  let pa = vec4f(-a.r.yzw, a.r.x);
  let pb = vec4f(-b.r.yzw, b.r.x);
  let p = chs_qmul(pa, pb);
  return Motor(vec4f(p.w, -p.xyz), chs_qmul(pa, b.d) + chs_qmul(a.d, pb));
}

// Matriz 4×4 (por columnas): motor.toMat4.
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
 * Las mismas funciones en f16 (media precisión: la mitad de memoria y ancho de banda, unos 3
 * dígitos de precisión). Requiere la característica `shader-f16` del dispositivo y poner
 * `enable f16;` al principio del shader, antes de pegar este código. Usa los mismos nombres
 * (`Motor`, `chs_*`) con tipos `vec4h`, así que no se puede incluir junto a `motorWGSL` en el
 * mismo shader.
 */
export const motorWGSLf16 = motorWGSL
  .replaceAll('vec4f', 'vec4h')
  .replaceAll('vec3f', 'vec3h')
  .replaceAll('mat4x4f', 'mat4x4h')
  .replace('motores de PGA.', 'motores de PGA en f16 (requiere `enable f16;`).');
