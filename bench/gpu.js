// Mediciones en GPU con WebGPU: cuánto cuesta mover puntos con un motor (8 números) frente a una
// mat4 (16 números), en f32 y en f16. Deja el resultado en la página y en `window.chsBench`.
//
// Tres escenarios:
// - "1 punto por transformación": cada uno de los N puntos tiene su propia transformación
//   (partículas, muchos objetos) y el resultado se escribe en memoria. Domina mover memoria:
//   importa cuántos bytes ocupa cada transformación.
// - "instancing, solo la cuenta": 4096 instancias de 512 vértices. La transformación y el
//   vértice se leen de la caché y el resultado casi nunca se escribe, como en un vertex shader
//   (que pasa el vértice al rasterizador, no a memoria).
// - "varias transformaciones por hilo": cada hilo aplica 64 transformaciones distintas, elegidas
//   entre 256 que caben en la caché L1, y suma los resultados (como el skinning, que mezcla
//   varios huesos por vértice). Cada hilo de un grupo carga una transformación distinta.
//
// Cada medida: 20 dispatch seguidos en un submit, tiempo de reloj hasta onSubmittedWorkDone,
// mediana de 15 rondas; las variantes se alternan en cada ronda. Después se leen 4096 resultados
// de cada variante y se comparan con motor.sandwichVec3 en JavaScript, para no medir algo que
// calcula mal.
import { motor } from '/dist/index.js';
import { motorWGSL, motorWGSLf16 } from '/dist/wgsl/index.js';

const N = 1 << 21; // transformaciones (y puntos) en el escenario 1
const INSTANCES = 4096;
const VERTICES = 512;
const REPS = 20;
const ROUNDS = 15;
const CHECK = 4096;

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
const random = rng(99);
const between = (lo, hi) => lo + (hi - lo) * random();

// Datos: N motores rígidos normalizados, su mat4 y N puntos.
const motors = new Float32Array(N * 8);
const mats = new Float32Array(N * 16);
const points = new Float32Array(N * 4);
{
  const m = motor.create();
  const mat = new Float32Array(16);
  for (let i = 0; i < N; i++) {
    let x = between(-1, 1);
    let y = between(-1, 1);
    let z = between(-1, 1);
    let w = between(-1, 1);
    const len = Math.hypot(x, y, z, w);
    [x, y, z, w] = [x / len, y / len, z / len, w / len];
    motor.fromRotationTranslation(
      m,
      [x, y, z, w],
      [between(-8, 8), between(-8, 8), between(-8, 8)],
    );
    motors.set(m, i * 8);
    mats.set(motor.toMat4(mat, m), i * 16);
    points.set([between(-2, 2), between(-2, 2), between(-2, 2), 1], i * 4);
  }
}

// f32 → f16 (bits). Usa Float16Array si el navegador la tiene.
function toHalfArray(src) {
  if (typeof Float16Array !== 'undefined') return new Uint16Array(new Float16Array(src).buffer);
  const out = new Uint16Array(src.length);
  const f = new Float32Array(1);
  const u = new Uint32Array(f.buffer);
  for (let i = 0; i < src.length; i++) {
    f[0] = src[i];
    const x = u[0];
    const sign = (x >>> 16) & 0x8000;
    const e = ((x >>> 23) & 0xff) - 112;
    const mant = x & 0x7fffff;
    if (e <= 0)
      out[i] = sign; // demasiado pequeño para f16 normal: cero
    else if (e >= 31) out[i] = sign | 0x7c00;
    else out[i] = (sign | (e << 10) | (mant >>> 13)) + ((mant >>> 12) & 1); // redondeo
  }
  return out;
}

const LOOP = 64; // transformaciones por hilo en el tercer escenario
const HOT = 256; // transformaciones distintas que usa ese escenario: caben en la caché L1

const main = (transform) => `
override VPI: u32 = 1u;
override TOTAL: u32 = 1u;
override LOOP: u32 = 0u;
override WRITE: bool = true;
@group(0) @binding(1) var<storage, read> pts: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> outp: array<vec4f>;
fn xform(inst: u32, p: vec3f) -> vec3f { return ${transform}; }
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= TOTAL) { return; }
  var q = vec3f(0.0);
  if (LOOP == 0u) {
    q = xform(i / VPI, pts[select(i, i % VPI, VPI > 1u)].xyz);
  } else {
    // Cada vuelta usa otra transformación y otro punto (de la caché): el compilador no puede
    // sacar de la vuelta la parte de la cuenta que solo depende de la transformación.
    for (var k = 0u; k < LOOP; k++) {
      q += xform((i + k * 977u) % ${HOT}u, pts[(i + k) % ${VERTICES}u].xyz);
    }
  }
  // Sin WRITE solo se escribe si q.x vale 1e30, que no pasa nunca: el compilador no puede
  // quitar la cuenta, pero casi no hay escrituras en memoria (como en un vertex shader).
  if (WRITE || q.x == 1e30) { outp[i] = vec4f(q, 1.0); }
}`;

const variants = [
  {
    name: 'mat4 f32',
    bytes: 64,
    data: mats,
    code: `@group(0) @binding(0) var<storage, read> xf: array<mat4x4f>;
${main('(xf[inst] * vec4f(p, 1.0)).xyz')}`,
  },
  {
    name: 'motor f32',
    bytes: 32,
    data: motors,
    code: `${motorWGSL}
@group(0) @binding(0) var<storage, read> xf: array<Motor>;
${main('chs_apply_point(xf[inst], p)')}`,
  },
  {
    name: 'mat4 f16',
    bytes: 32,
    f16: true,
    data: mats,
    code: `enable f16;
@group(0) @binding(0) var<storage, read> xf: array<mat4x4h>;
${main('vec3f((xf[inst] * vec4h(vec3h(p), 1.0h)).xyz)')}`,
  },
  {
    name: 'motor f16',
    bytes: 16,
    f16: true,
    data: motors,
    code: `enable f16;
${motorWGSLf16}
@group(0) @binding(0) var<storage, read> xf: array<Motor>;
${main('vec3f(chs_apply_point(xf[inst], vec3h(p)))')}`,
  },
];

async function run() {
  if (!navigator.gpu) return { skipped: 'este navegador no tiene WebGPU' };
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return { skipped: 'no hay adaptador WebGPU' };
  const hasF16 = adapter.features.has('shader-f16');
  const device = await adapter.requestDevice({
    requiredFeatures: hasF16 ? ['shader-f16'] : [],
    requiredLimits: {
      maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
      maxBufferSize: adapter.limits.maxBufferSize,
    },
  });
  const buffer = (data, usage) => {
    const b = device.createBuffer({
      size: data.byteLength,
      usage: usage | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(b, 0, data);
    return b;
  };
  const ptsBuf = buffer(points, GPUBufferUsage.STORAGE);
  const outBuf = device.createBuffer({
    size: Math.max(N, INSTANCES * VERTICES) * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const readBuf = device.createBuffer({
    size: CHECK * 16,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });

  const scenarios = [
    {
      name: '1 punto por transformación, leyendo y escribiendo en memoria',
      total: N,
      vpi: 1,
      loop: 0,
      write: true,
    },
    {
      name: `instancing: ${INSTANCES} instancias × ${VERTICES} vértices, sin escribir`,
      total: INSTANCES * VERTICES,
      vpi: VERTICES,
      loop: 0,
      write: false,
    },
    {
      name: `${LOOP} transformaciones por hilo leídas de la caché (como en skinning), sin escribir`,
      total: 1 << 18,
      vpi: 1,
      loop: LOOP,
      write: false,
    },
  ];
  const jobs = [];
  for (const v of variants) {
    if (v.f16 && !hasF16) continue;
    const module = device.createShaderModule({ code: v.code });
    const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
    if (errors.length) throw new Error(`${v.name}: ${errors.map((m) => m.message).join('; ')}`);
    const xfBuf = buffer(v.f16 ? toHalfArray(v.data) : v.data, GPUBufferUsage.STORAGE);
    for (const s of scenarios) {
      const make = (write) => {
        const pipeline = device.createComputePipeline({
          layout: 'auto',
          compute: {
            module,
            entryPoint: 'main',
            constants: { VPI: s.vpi, TOTAL: s.total, LOOP: s.loop, WRITE: write ? 1 : 0 },
          },
        });
        const bind = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: xfBuf } },
            { binding: 1, resource: { buffer: ptsBuf } },
            { binding: 2, resource: { buffer: outBuf } },
          ],
        });
        return { pipeline, bind };
      };
      jobs.push({ variant: v, scenario: s, ...make(s.write), checker: make(true), samples: [] });
    }
  }

  const submit = (job, reps, { pipeline, bind } = job) => {
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind);
    for (let r = 0; r < reps; r++) pass.dispatchWorkgroups(Math.ceil(job.scenario.total / 256));
    pass.end();
    device.queue.submit([encoder.finish()]);
    return device.queue.onSubmittedWorkDone();
  };

  for (const job of jobs) for (let k = 0; k < 3; k++) await submit(job, REPS); // calentar
  for (let round = 0; round < ROUNDS; round++) {
    for (const job of jobs) {
      const t = performance.now();
      await submit(job, REPS);
      job.samples.push(
        ((performance.now() - t) * 1e6) /
          (REPS * job.scenario.total * Math.max(1, job.scenario.loop)),
      );
    }
  }

  // Comprobación: los primeros CHECK resultados frente a motor.sandwichVec3 en JavaScript.
  // Para eso se usa la misma variante con WRITE = true.
  const check = async (job) => {
    await submit(job, 1, job.checker);
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(outBuf, 0, readBuf, 0, CHECK * 16);
    device.queue.submit([encoder.finish()]);
    await readBuf.mapAsync(GPUMapMode.READ);
    const got = new Float32Array(readBuf.getMappedRange().slice(0));
    readBuf.unmap();
    let worst = 0;
    const expected = [0, 0, 0];
    const sum = [0, 0, 0];
    const apply = (inst, pi) => {
      motor.sandwichVec3(
        expected,
        motors.subarray(inst * 8, inst * 8 + 8),
        points.subarray(pi * 4, pi * 4 + 3),
      );
      for (let c = 0; c < 3; c++) sum[c] += expected[c];
    };
    for (let i = 0; i < CHECK; i++) {
      sum.fill(0);
      const { vpi, loop } = job.scenario;
      if (loop === 0) apply(Math.floor(i / vpi), vpi > 1 ? i % vpi : i);
      else for (let k = 0; k < loop; k++) apply((i + k * 977) % HOT, (i + k) % VERTICES);
      for (let c = 0; c < 3; c++) {
        worst = Math.max(worst, Math.abs(got[i * 4 + c] - sum[c]) / (1 + Math.abs(sum[c])));
      }
    }
    return worst;
  };

  const results = [];
  jobs.sort((a, b) => scenarios.indexOf(a.scenario) - scenarios.indexOf(b.scenario));
  for (const job of jobs) {
    job.samples.sort((a, b) => a - b);
    results.push({
      scenario: job.scenario.name,
      variant: job.variant.name,
      bytesPerTransform: job.variant.bytes,
      nsPerPoint: job.samples[ROUNDS >> 1],
      min: job.samples[0],
      max: job.samples[ROUNDS - 1],
      worstRelativeError: await check(job),
    });
  }
  const info = adapter.info ?? {};
  return {
    adapter: `${info.vendor ?? ''} ${info.architecture ?? ''} ${info.description ?? ''}`.trim(),
    points: N,
    results,
  };
}

function table(r) {
  if (r.skipped) return r.skipped;
  const lines = [`GPU: ${r.adapter}`, ''];
  let scenario = '';
  for (const x of r.results) {
    if (x.scenario !== scenario) {
      scenario = x.scenario;
      lines.push(scenario);
    }
    const base = r.results.find((y) => y.scenario === scenario).nsPerPoint;
    lines.push(
      `  ${x.variant.padEnd(10)} ${String(x.bytesPerTransform).padStart(3)} B  ${(x.nsPerPoint * 1000).toFixed(1).padStart(7)} ps/transformación  [${(x.min * 1000).toFixed(1)} – ${(x.max * 1000).toFixed(1)}]  ×${(x.nsPerPoint / base).toFixed(2)}  error ${x.worstRelativeError.toExponential(1)}`,
    );
  }
  return lines.join('\n');
}

run()
  .then((r) => {
    window.chsBench = r;
    document.getElementById('out').textContent = table(r);
  })
  .catch((e) => {
    window.chsBench = { error: String(e) };
    document.getElementById('out').textContent = String(e);
  });
