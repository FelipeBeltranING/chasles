// Tests en GPU: ejecuta los shaders de chasles en WebGL2 (transform feedback) y en WebGPU
// (compute, f32 y f16 si la GPU lo admite), y compara cada resultado con la librería en
// TypeScript. Deja el resumen en la página y en `window.chsResults`.
import { motorGLSL } from '/dist/glsl/index.js';
import { motor, rotor } from '/dist/index.js';
import { motorWGSL, motorWGSLf16 } from '/dist/wgsl/index.js';

const N = 1000;
/**
 * Números por caso que escribe cada shader: punto 3, dirección 3, mul 8, mat4 16, quat 4, y un
 * motor de 8 por cada constructor (fromAxisAngle, fromTranslation, fromRotationTranslation).
 */
const OUT = 58;
const FIELDS = [
  ['applyPoint', 0, 3],
  ['applyDirection', 3, 3],
  ['mul', 6, 8],
  ['toMat4', 14, 16],
  ['toQuat', 30, 4],
  ['fromAxisAngle', 34, 8],
  ['fromTranslation', 42, 8],
  ['fromRotationTranslation', 50, 8],
];

// Generador pseudoaleatorio con semilla fija (mulberry32), para que los casos sean repetibles.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = rng(20261209);
const between = (lo, hi) => lo + (hi - lo) * random();

function unitAxis() {
  const x = between(-1, 1);
  const y = between(-1, 1);
  const z = between(-1, 1);
  const n = Math.hypot(x, y, z) || 1;
  return [x / n, y / n, z / n];
}

function rigidMotor() {
  const [ax, ay, az] = unitAxis();
  const R = motor.fromAxisAngle(motor.create(), [ax, ay, az], between(-Math.PI, Math.PI));
  const T = motor.fromTranslation(motor.create(), [
    between(-10, 10),
    between(-10, 10),
    between(-10, 10),
  ]);
  return motor.mul(motor.create(), T, R);
}

// Casos: el motor `a` va sin normalizar en la mitad de ellos (escalado por k).
const cases = [];
for (let i = 0; i < N; i++) {
  const a = rigidMotor();
  if (i % 2 === 1) {
    const k = between(0.5, 2);
    for (let j = 0; j < 8; j++) a[j] *= k;
  }
  const b = rigidMotor();
  const p = [between(-10, 10), between(-10, 10), between(-10, 10)];
  // Eje unitario y ángulo para fromAxisAngle; cuaternión unitario (el de b) para
  // fromRotationTranslation. p hace de vector de traslación.
  const aa = [...unitAxis(), between(-Math.PI, Math.PI)];
  const q = rotor.toQuat([0, 0, 0, 0], motor.getRotor(new Float32Array(4), b));
  cases.push({ a, b, p, aa, q });
}

// Resultado esperado, calculado con la librería en TypeScript.
const expected = new Float64Array(N * OUT);
cases.forEach(({ a, b, p, aa, q }, i) => {
  const o = i * OUT;
  expected.set(motor.sandwichVec3([0, 0, 0], a, p), o);
  expected.set(motor.sandwichDirection([0, 0, 0], a, p), o + 3);
  expected.set(motor.mul(motor.create(), a, b), o + 6);
  expected.set(motor.toMat4(new Float32Array(16), a), o + 14);
  expected.set(rotor.toQuat([0, 0, 0, 0], motor.getRotor(new Float32Array(4), a)), o + 30);
  expected.set(motor.fromAxisAngle(motor.create(), aa.slice(0, 3), aa[3]), o + 34);
  expected.set(motor.fromTranslation(motor.create(), p), o + 42);
  expected.set(motor.fromRotationTranslation(motor.create(), q, p), o + 50);
});

/** Peor error relativo |gpu − ts| / (1 + |ts|) de cada función. */
function compare(actual) {
  const worst = {};
  for (const [name, start, len] of FIELDS) {
    let max = 0;
    for (let i = 0; i < N; i++) {
      for (let j = start; j < start + len; j++) {
        const e = expected[i * OUT + j];
        const err = Math.abs(actual[i * OUT + j] - e) / (1 + Math.abs(e));
        max = Number.isNaN(err) ? Number.POSITIVE_INFINITY : Math.max(max, err);
      }
    }
    worst[name] = max;
  }
  return worst;
}

function attribute(gl, program, name, size, values) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, name);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`GLSL no compila: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function runWebGL2() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return { skipped: 'este navegador no tiene WebGL2' };
  const vs = `#version 300 es
in vec4 ar; in vec4 ad; in vec4 br; in vec4 bd; in vec3 p; in vec4 aa; in vec4 q;
out vec3 o_point; out vec3 o_dir; out vec4 o_mr; out vec4 o_md;
out vec4 o_c0; out vec4 o_c1; out vec4 o_c2; out vec4 o_c3; out vec4 o_q;
out vec4 o_aar; out vec4 o_aad; out vec4 o_tr; out vec4 o_td; out vec4 o_rtr; out vec4 o_rtd;
${motorGLSL}
void main() {
  o_point = chs_applyPoint(ar, ad, p);
  o_dir = chs_applyDirection(ar, p);
  chs_mul(ar, ad, br, bd, o_mr, o_md);
  mat4 m = chs_toMat4(ar, ad);
  o_c0 = m[0]; o_c1 = m[1]; o_c2 = m[2]; o_c3 = m[3];
  o_q = chs_toQuat(ar);
  chs_fromAxisAngle(aa.xyz, aa.w, o_aar, o_aad);
  chs_fromTranslation(p, o_tr, o_td);
  chs_fromRotationTranslation(q, p, o_rtr, o_rtd);
  gl_Position = vec4(0.0);
}`;
  const fs = `#version 300 es
precision highp float; out vec4 color; void main() { color = vec4(0.0); }`;
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fs));
  const varyings = [
    'o_point',
    'o_dir',
    'o_mr',
    'o_md',
    'o_c0',
    'o_c1',
    'o_c2',
    'o_c3',
    'o_q',
    'o_aar',
    'o_aad',
    'o_tr',
    'o_td',
    'o_rtr',
    'o_rtd',
  ];
  gl.transformFeedbackVaryings(program, varyings, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`GLSL no enlaza: ${gl.getProgramInfoLog(program)}`);
  }
  gl.useProgram(program);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  attribute(
    gl,
    program,
    'ar',
    4,
    cases.flatMap((c) => [...c.a.subarray(0, 4)]),
  );
  attribute(
    gl,
    program,
    'ad',
    4,
    cases.flatMap((c) => [...c.a.subarray(4, 8)]),
  );
  attribute(
    gl,
    program,
    'br',
    4,
    cases.flatMap((c) => [...c.b.subarray(0, 4)]),
  );
  attribute(
    gl,
    program,
    'bd',
    4,
    cases.flatMap((c) => [...c.b.subarray(4, 8)]),
  );
  attribute(
    gl,
    program,
    'p',
    3,
    cases.flatMap((c) => c.p),
  );
  attribute(
    gl,
    program,
    'aa',
    4,
    cases.flatMap((c) => c.aa),
  );
  attribute(
    gl,
    program,
    'q',
    4,
    cases.flatMap((c) => c.q),
  );
  const out = gl.createBuffer();
  gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, out);
  gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, N * OUT * 4, gl.STATIC_READ);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, out);
  gl.enable(gl.RASTERIZER_DISCARD);
  gl.beginTransformFeedback(gl.POINTS);
  gl.drawArrays(gl.POINTS, 0, N);
  gl.endTransformFeedback();
  gl.disable(gl.RASTERIZER_DISCARD);
  const result = new Float32Array(N * OUT);
  gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, result);
  return {
    renderer: gl.getParameter(gl.RENDERER),
    worst: compare(result),
  };
}

function kernel(library, v4, v3, scalar) {
  return `${library}
struct Case { ar: vec4f, ad: vec4f, br: vec4f, bd: vec4f, p: vec4f, aa: vec4f, q: vec4f }
@group(0) @binding(0) var<storage, read> cases: array<Case>;
@group(0) @binding(1) var<storage, read_write> outv: array<f32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&cases)) { return; }
  let c = cases[i];
  let a = Motor(${v4}(c.ar), ${v4}(c.ad));
  let b = Motor(${v4}(c.br), ${v4}(c.bd));
  let p = ${v3}(c.p.xyz);
  let o = i * ${OUT}u;
  let pt = chs_apply_point(a, p);
  let dir = chs_apply_direction(a, p);
  let ab = chs_mul(a, b);
  let m = chs_to_mat4(a);
  let q = chs_to_quat(a);
  let faa = chs_from_axis_angle(${v3}(c.aa.xyz), ${scalar}(c.aa.w));
  let ft = chs_from_translation(p);
  let frt = chs_from_rotation_translation(${v4}(c.q), p);
  for (var k = 0u; k < 3u; k++) { outv[o + k] = f32(pt[k]); outv[o + 3u + k] = f32(dir[k]); }
  for (var k = 0u; k < 4u; k++) {
    outv[o + 6u + k] = f32(ab.r[k]);
    outv[o + 10u + k] = f32(ab.d[k]);
    outv[o + 30u + k] = f32(q[k]);
    outv[o + 34u + k] = f32(faa.r[k]);
    outv[o + 38u + k] = f32(faa.d[k]);
    outv[o + 42u + k] = f32(ft.r[k]);
    outv[o + 46u + k] = f32(ft.d[k]);
    outv[o + 50u + k] = f32(frt.r[k]);
    outv[o + 54u + k] = f32(frt.d[k]);
    for (var col = 0u; col < 4u; col++) { outv[o + 14u + col * 4u + k] = f32(m[col][k]); }
  }
}`;
}

async function runWebGPU(device, source) {
  const module = device.createShaderModule({ code: source });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === 'error');
  if (errors.length > 0) {
    throw new Error(
      `WGSL no compila: ${errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join('; ')}`,
    );
  }
  const STRIDE = 28;
  const input = new Float32Array(N * STRIDE);
  cases.forEach(({ a, b, p, aa, q }, i) => {
    input.set(a, i * STRIDE);
    input.set(b, i * STRIDE + 8);
    input.set([...p, 1], i * STRIDE + 16);
    input.set(aa, i * STRIDE + 20);
    input.set(q, i * STRIDE + 24);
  });
  const inBuf = device.createBuffer({
    size: input.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(inBuf, 0, input);
  const size = N * OUT * 4;
  const outBuf = device.createBuffer({
    size,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const readBuf = device.createBuffer({
    size,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module, entryPoint: 'main' },
  });
  const bind = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: inBuf } },
      { binding: 1, resource: { buffer: outBuf } },
    ],
  });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bind);
  pass.dispatchWorkgroups(Math.ceil(N / 64));
  pass.end();
  encoder.copyBufferToBuffer(outBuf, 0, readBuf, 0, size);
  device.queue.submit([encoder.finish()]);
  await readBuf.mapAsync(GPUMapMode.READ);
  const result = new Float32Array(readBuf.getMappedRange().slice(0));
  readBuf.unmap();
  return compare(result);
}

async function runAllWebGPU() {
  if (!navigator.gpu) return { skipped: 'este navegador no tiene WebGPU' };
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) return { skipped: 'no hay adaptador WebGPU' };
  const hasF16 = adapter.features.has('shader-f16');
  const device = await adapter.requestDevice({ requiredFeatures: hasF16 ? ['shader-f16'] : [] });
  const info = adapter.info ?? {};
  const f32 = await runWebGPU(device, kernel(motorWGSL, 'vec4f', 'vec3f', 'f32'));
  const f16 = hasF16
    ? await runWebGPU(device, `enable f16;\n${kernel(motorWGSLf16, 'vec4h', 'vec3h', 'f16')}`)
    : { skipped: 'la GPU no admite shader-f16' };
  return {
    adapter: `${info.vendor ?? ''} ${info.architecture ?? ''} ${info.description ?? ''}`.trim(),
    f32,
    f16,
  };
}

const TOL_F32 = 1e-4;
const TOL_F16 = 2e-2;

function verdict(worst, tol) {
  if (!worst || worst.skipped) return worst?.skipped ?? 'no se ejecutó';
  const bad = Object.entries(worst).filter(([, e]) => !(e <= tol));
  return bad.length === 0 ? `OK (tolerancia ${tol})` : `FALLA: ${bad.map(([n]) => n).join(', ')}`;
}

async function main() {
  const results = { cases: N };
  try {
    results.webgl2 = runWebGL2();
  } catch (e) {
    results.webgl2 = { error: String(e) };
  }
  try {
    results.webgpu = await runAllWebGPU();
  } catch (e) {
    results.webgpu = { error: String(e) };
  }
  results.summary = {
    glsl: results.webgl2.error ?? verdict(results.webgl2.worst ?? results.webgl2, TOL_F32),
    wgsl: results.webgpu.error ?? verdict(results.webgpu.f32 ?? results.webgpu, TOL_F32),
    wgslF16: results.webgpu.error ?? verdict(results.webgpu.f16 ?? results.webgpu, TOL_F16),
  };
  window.chsResults = results;
  document.getElementById('out').textContent = JSON.stringify(results, null, 2);
}

main();
