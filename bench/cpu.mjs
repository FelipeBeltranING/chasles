// Mediciones de CPU: chasles frente a glMatrix 3.4 (mat4, y quat2: sus cuaterniones duales).
// Ejecutar con `npm run bench` (compila antes). Resultados: docs/BENCHMARKS.md.
//
// Cada caso hace OPS operaciones por vuelta sobre una reserva de entradas distintas, para que
// el compilador no pueda reutilizar resultados. Se calienta 300 ms (para que V8 optimice) y
// luego se toman SAMPLES muestras de ~100 ms; se informa la mediana en ns por operación.
import os from 'node:os';
import { mat4, quat, quat2, vec3 } from 'gl-matrix';
import { motor } from '../dist/index.js';

const OPS = 1000;
const POOL = 1024; // potencia de 2: el índice es i & (POOL − 1)
const SAMPLES = 15;
const mask = POOL - 1;

// Entradas pseudoaleatorias con semilla fija (mulberry32), iguales para todos.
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
const random = rng(42);
const between = (lo, hi) => lo + (hi - lo) * random();

// El mismo movimiento rígido en cada formato: cuaternión + vector, motor, mat4 y quat2.
const qs = [];
const vs = [];
const motors = [];
const mats = [];
const duals = [];
const points = [];
const homogeneous = [];
for (let i = 0; i < POOL; i++) {
  const axis = vec3.normalize(vec3.create(), [between(-1, 1), between(-1, 1), between(-1, 1)]);
  const q = quat.setAxisAngle(quat.create(), axis, between(-Math.PI, Math.PI));
  const v = vec3.fromValues(between(-10, 10), between(-10, 10), between(-10, 10));
  qs.push(q);
  vs.push(v);
  motors.push(motor.fromRotationTranslation(motor.create(), q, v));
  mats.push(mat4.fromRotationTranslation(mat4.create(), q, v));
  duals.push(quat2.fromRotationTranslation(quat2.create(), q, v));
  const p = vec3.fromValues(between(-10, 10), between(-10, 10), between(-10, 10));
  points.push(p);
  homogeneous.push(Float32Array.of(p[0], p[1], p[2], 1));
}
const outMotor = motor.create();
const outMat = mat4.create();
const outDual = quat2.create();
const outVec = vec3.create();
const outQ = quat.create();
const outPoint = Float32Array.of(0, 0, 0, 1);

// Como en una aplicación real: antes de medir se usan también las demás funciones, con salidas
// de tipos distintos (Float32Array, arrays normales). Sin esto, una función interna compartida
// puede parecer rápida aquí y ser varias veces más lenta en una aplicación (pasó con el sándwich).
{
  const line = new Float32Array(6);
  const plane = new Float32Array(4);
  const plain = [0, 0, 0];
  const plainQ = [0, 0, 0, 1];
  for (let i = 0; i < 200000; i++) {
    const m = motors[i & mask];
    motor.toMat4(outMat, m);
    motor.toMat4(new Array(16), m);
    motor.sandwichPoint(outPoint, m, homogeneous[i & mask]);
    motor.sandwichVec3(plain, m, points[i & mask]);
    motor.sandwichDirection(plain, m, points[i & mask]);
    motor.sandwichLine(line, m, line);
    motor.sandwichPlane(plane, m, plane);
    motor.getTranslation(plain, m);
    motor.toRotationTranslation(plainQ, plain, m);
  }
}

/** Grupos de casos: [nombre del grupo, [[nombre, función que hace OPS operaciones]]]. */
const groups = [
  [
    'Componer dos movimientos',
    [
      [
        'chasles motor.mul',
        () => {
          for (let i = 0; i < OPS; i++)
            motor.mul(outMotor, motors[i & mask], motors[(i + 1) & mask]);
        },
      ],
      [
        'glMatrix quat2.multiply',
        () => {
          for (let i = 0; i < OPS; i++)
            quat2.multiply(outDual, duals[i & mask], duals[(i + 1) & mask]);
        },
      ],
      [
        'glMatrix mat4.multiply',
        () => {
          for (let i = 0; i < OPS; i++) mat4.multiply(outMat, mats[i & mask], mats[(i + 1) & mask]);
        },
      ],
    ],
  ],
  [
    'Mover un punto',
    [
      [
        'chasles motor.sandwichVec3',
        () => {
          for (let i = 0; i < OPS; i++)
            motor.sandwichVec3(outVec, motors[i & mask], points[(i + 7) & mask]);
        },
      ],
      [
        'chasles motor.sandwichPoint',
        () => {
          for (let i = 0; i < OPS; i++)
            motor.sandwichPoint(outPoint, motors[i & mask], homogeneous[(i + 7) & mask]);
        },
      ],
      [
        'glMatrix vec3.transformMat4',
        () => {
          for (let i = 0; i < OPS; i++)
            vec3.transformMat4(outVec, points[(i + 7) & mask], mats[i & mask]);
        },
      ],
      [
        'glMatrix vec3.transformQuat + vec3.add',
        () => {
          for (let i = 0; i < OPS; i++)
            vec3.add(
              outVec,
              vec3.transformQuat(outVec, points[(i + 7) & mask], qs[i & mask]),
              vs[i & mask],
            );
        },
      ],
    ],
  ],
  [
    'Construir desde cuaternión + traslación',
    [
      [
        'chasles motor.fromRotationTranslation',
        () => {
          for (let i = 0; i < OPS; i++)
            motor.fromRotationTranslation(outMotor, qs[i & mask], vs[i & mask]);
        },
      ],
      [
        'glMatrix quat2.fromRotationTranslation',
        () => {
          for (let i = 0; i < OPS; i++)
            quat2.fromRotationTranslation(outDual, qs[i & mask], vs[i & mask]);
        },
      ],
      [
        'glMatrix mat4.fromRotationTranslation',
        () => {
          for (let i = 0; i < OPS; i++)
            mat4.fromRotationTranslation(outMat, qs[i & mask], vs[i & mask]);
        },
      ],
    ],
  ],
  [
    'Deshacer el movimiento',
    [
      [
        'chasles motor.reverse (normalizado)',
        () => {
          for (let i = 0; i < OPS; i++) motor.reverse(outMotor, motors[i & mask]);
        },
      ],
      [
        'chasles motor.invert (cualquiera)',
        () => {
          for (let i = 0; i < OPS; i++) motor.invert(outMotor, motors[i & mask]);
        },
      ],
      [
        'glMatrix quat2.conjugate (normalizado)',
        () => {
          for (let i = 0; i < OPS; i++) quat2.conjugate(outDual, duals[i & mask]);
        },
      ],
      [
        'glMatrix mat4.invert (cualquiera)',
        () => {
          for (let i = 0; i < OPS; i++) mat4.invert(outMat, mats[i & mask]);
        },
      ],
    ],
  ],
  [
    'Normalizar',
    [
      [
        'chasles motor.normalize',
        () => {
          for (let i = 0; i < OPS; i++) motor.normalize(outMotor, motors[i & mask]);
        },
      ],
      [
        'glMatrix quat2.normalize',
        () => {
          for (let i = 0; i < OPS; i++) quat2.normalize(outDual, duals[i & mask]);
        },
      ],
    ],
  ],
  [
    'Interpolar (t = 0.37)',
    [
      [
        'chasles motor.slerp (tornillo, velocidad constante)',
        () => {
          for (let i = 0; i < OPS; i++)
            motor.slerp(outMotor, motors[i & mask], motors[(i + 1) & mask], 0.37);
        },
      ],
      [
        'chasles motor.nlerp',
        () => {
          for (let i = 0; i < OPS; i++)
            motor.nlerp(outMotor, motors[i & mask], motors[(i + 1) & mask], 0.37);
        },
      ],
      [
        'chasles motor.sqrt (solo t = 0.5)',
        () => {
          for (let i = 0; i < OPS; i++) motor.sqrt(outMotor, motors[i & mask]);
        },
      ],
      [
        'glMatrix quat2.lerp + quat2.normalize',
        () => {
          for (let i = 0; i < OPS; i++)
            quat2.normalize(
              outDual,
              quat2.lerp(outDual, duals[i & mask], duals[(i + 1) & mask], 0.37),
            );
        },
      ],
      [
        'glMatrix quat.slerp + vec3.lerp',
        () => {
          for (let i = 0; i < OPS; i++) {
            quat.slerp(outQ, qs[i & mask], qs[(i + 1) & mask], 0.37);
            vec3.lerp(outVec, vs[i & mask], vs[(i + 1) & mask], 0.37);
          }
        },
      ],
    ],
  ],
  [
    'Pasar a matriz',
    [
      [
        'chasles motor.toMat4',
        () => {
          for (let i = 0; i < OPS; i++) motor.toMat4(outMat, motors[i & mask]);
        },
      ],
      [
        'glMatrix mat4.fromQuat2',
        () => {
          for (let i = 0; i < OPS; i++) mat4.fromQuat2(outMat, duals[i & mask]);
        },
      ],
    ],
  ],
];

const now = () => Number(process.hrtime.bigint());

/** Vueltas de `fn` que caben en ~100 ms (después de calentarla 300 ms). */
function calibrate(fn) {
  const end = now() + 300e6;
  while (now() < end) fn();
  let laps = 1;
  for (;;) {
    const t = now();
    for (let k = 0; k < laps; k++) fn();
    if (now() - t > 20e6) return laps * 5;
    laps *= 2;
  }
}

/**
 * Mide los casos de un grupo por rondas, alternando entre ellos en cada ronda, para que el
 * orden, la temperatura o la frecuencia del procesador no favorezcan a ninguno.
 * Devuelve, por caso, la mediana, el mínimo y el máximo en ns por operación.
 */
function measureGroup(cases) {
  const laps = cases.map(([, fn]) => calibrate(fn));
  const samples = cases.map(() => []);
  for (let s = 0; s < SAMPLES; s++) {
    cases.forEach(([, fn], c) => {
      const t = now();
      for (let k = 0; k < laps[c]; k++) fn();
      samples[c].push((now() - t) / (laps[c] * OPS));
    });
  }
  return samples.map((list) => {
    list.sort((x, y) => x - y);
    return { median: list[SAMPLES >> 1], min: list[0], max: list[SAMPLES - 1] };
  });
}

const fmt = (x) => x.toFixed(1).padStart(6);
console.log(`CPU: ${os.cpus()[0]?.model} · Node ${process.version} · ${os.platform()}`);
console.log(
  `ns por operación (mediana de ${SAMPLES} muestras; entre corchetes, mínimo y máximo)\n`,
);
const results = {};
for (const [group, cases] of groups) {
  console.log(group);
  const measured = measureGroup(cases);
  const rows = cases.map(([name], c) => [name, measured[c]]);
  const base = rows[0][1].median;
  for (const [name, r] of rows) {
    const ratio = r.median / base;
    console.log(
      `  ${name.padEnd(52)} ${fmt(r.median)} ns  [${fmt(r.min)} – ${fmt(r.max)}]  ×${ratio.toFixed(2)}`,
    );
    results[`${group} / ${name}`] = r;
  }
  console.log('');
}
