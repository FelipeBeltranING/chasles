// Deriva numérica al encadenar muchos movimientos pequeños en Float32: motor (8 floats) frente
// a mat4 (16 floats, glMatrix). Ejecutar con `npm run bench`. Resultados: docs/BENCHMARKS.md.
//
// Se componen N pasos (giro de hasta ±0.05 rad y traslación de hasta ±0.05 en cada eje) y se
// compara con la misma cadena calculada en doble precisión (Float64, la referencia). Se mide:
// - posición: distancia máxima entre donde acaban 8 puntos de prueba (las esquinas de un cubo
//   de lado 2 centrado en el origen) y donde deberían acabar;
// - rigidez: cuánto se aleja la parte 3×3 de ser una rotación, max |RᵀR − I|. En una mat4 eso
//   es escala o cizalla que deforma el objeto. Un motor no se puede deformar: el sándwich divide
//   entre |r|² y siempre da un movimiento rígido, así que su deriva solo puede ser de posición.
import { mat4, quat, vec3 } from 'gl-matrix';
import { motor } from '../dist/index.js';

const STEPS = 1000; // pasos distintos, que se repiten en ciclo
const CHECKPOINTS = [1e2, 1e3, 1e4, 1e5, 1e6];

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
const random = rng(Number(process.env.SEED ?? 2026));
const between = (lo, hi) => lo + (hi - lo) * random();

// Cada paso en doble precisión (arrays normales) y en Float32.
const steps64 = { motor: [], mat: [] };
const steps32 = { motor: [], mat: [] };
for (let i = 0; i < STEPS; i++) {
  const axis = vec3.normalize([0, 0, 0], [between(-1, 1), between(-1, 1), between(-1, 1)]);
  const q = quat.setAxisAngle([0, 0, 0, 1], axis, between(-0.05, 0.05));
  const v = [between(-0.05, 0.05), between(-0.05, 0.05), between(-0.05, 0.05)];
  const m64 = motor.fromRotationTranslation(new Array(8).fill(0), q, v);
  const a64 = mat4.fromRotationTranslation(new Array(16).fill(0), q, v);
  steps64.motor.push(m64);
  steps64.mat.push(a64);
  steps32.motor.push(Float32Array.from(m64));
  steps32.mat.push(Float32Array.from(a64));
}

const corners = [];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x, y, z]);

/** Mayor distancia entre los puntos movidos por `apply` y por la referencia. */
function positionError(apply, reference) {
  let worst = 0;
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  for (const c of corners) {
    apply(a, c);
    reference(b, c);
    worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  }
  return worst;
}

/** max |RᵀR − I| de la parte 3×3 de una matriz por columnas (dividida entre m[15]). */
function rigidityError(m) {
  let worst = 0;
  const w = m[15];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let dot = 0;
      for (let k = 0; k < 3; k++) dot += (m[i * 4 + k] / w) * (m[j * 4 + k] / w);
      worst = Math.max(worst, Math.abs(dot - (i === j ? 1 : 0)));
    }
  }
  return worst;
}

// Acumuladores: acc ← paso · acc (el paso se aplica después de lo acumulado).
const ref = motor.identity(new Array(8).fill(0)); // referencia en Float64
const refMat = mat4.identity(new Array(16).fill(0)); // la misma en mat4 Float64 (control)
const accMat = mat4.create(); // Float32
const accMotor = motor.create(); // Float32
const accMotorNorm = motor.create(); // Float32, normalizado tras cada paso
const accMotorNorm100 = motor.create(); // Float32, normalizado cada 100 pasos
const tmp16 = new Array(16).fill(0);

const rows = [];
let next = 0;
for (let n = 1; n <= CHECKPOINTS[CHECKPOINTS.length - 1]; n++) {
  const k = (n - 1) % STEPS;
  motor.mul(ref, steps64.motor[k], ref);
  mat4.multiply(refMat, steps64.mat[k], refMat);
  mat4.multiply(accMat, steps32.mat[k], accMat);
  motor.mul(accMotor, steps32.motor[k], accMotor);
  motor.normalize(accMotorNorm, motor.mul(accMotorNorm, steps32.motor[k], accMotorNorm));
  motor.mul(accMotorNorm100, steps32.motor[k], accMotorNorm100);
  if (n % 100 === 0) motor.normalize(accMotorNorm100, accMotorNorm100);

  if (n === CHECKPOINTS[next]) {
    next++;
    const refApply = (out, p) => motor.sandwichVec3(out, ref, p);
    const viaMotor = (m) => [
      positionError((out, p) => motor.sandwichVec3(out, m, p), refApply),
      rigidityError(motor.toMat4(tmp16, m)),
      Math.abs(m[0] ** 2 + m[1] ** 2 + m[2] ** 2 + m[3] ** 2 - 1),
    ];
    rows.push({
      n,
      control: positionError((out, p) => vec3.transformMat4(out, p, refMat), refApply),
      mat4: [
        positionError((out, p) => vec3.transformMat4(out, p, accMat), refApply),
        rigidityError(accMat),
      ],
      motor: viaMotor(accMotor),
      motorNorm: viaMotor(accMotorNorm),
      motorNorm100: viaMotor(accMotorNorm100),
      distance: Math.hypot(...motor.getTranslation([0, 0, 0], ref)),
    });
  }
}

const e = (x) => x.toExponential(1).padStart(8);
console.log('Deriva en Float32 frente a la misma cadena en Float64');
console.log('(posición: error máximo de 8 puntos; rigidez: max |RᵀR − I|; |r|²: desvío de 1)\n');
console.log(
  '      pasos │ mat4 posición  rigidez │ motor posición   |r|² │ motor+normalize posición │ normalize/100 posición │ control f64',
);
for (const r of rows) {
  console.log(
    `${String(r.n).padStart(11)} │ ${e(r.mat4[0])}   ${e(r.mat4[1])} │ ${e(r.motor[0])} ${e(r.motor[2])} │ ${e(r.motorNorm[0]).padStart(24)} │ ${e(r.motorNorm100[0]).padStart(22)} │ ${e(r.control)}`,
  );
}
const rigid = Math.max(...rows.flatMap((r) => [r.motor[1], r.motorNorm[1], r.motorNorm100[1]]));
console.log(`\nRigidez de los motores (todas las filas): ${rigid.toExponential(1)}`);
console.log(`Distancia del origen al final: ${rows[rows.length - 1].distance.toFixed(2)}`);
