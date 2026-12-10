// La deriva: el mismo giro pequeño, repetido millones de veces en Float32, acumulado en una matriz
// 4×4 y en un motor. Los dos pasos salen del mismo motor en Float64, redondeado una sola vez a
// Float32. El redondeo de cada producto se acumula: la matriz empieza a escalar y a cizallar la
// caja; los números del motor también se desvían (|r|² deja de ser 1), pero su sándwich divide
// entre |r|², así que mueve la caja de forma rígida. Las medidas se toman igual en los dos: el
// volumen y lo que se apartan de 90° las esquinas, de la parte 3×3 dividida entre m[15].
//
// Cada fotograma da miles de pasos, así que las cajas se dibujan tras deshacer el giro exacto de
// los n pasos (en Float64) y con un giro lento, igual para las dos, para verlas en 3D: lo que
// queda es el error de cada una.
import { motor } from 'chasles';
import * as THREE from 'three';
import { dec, INK, LANG, mount, PAPER, reducedMotion, stage, whole } from './common.js';

const TEXT = {
  en: {
    pause: 'Pause',
    play: 'Play',
    readout: (steps, angle, matrix, rotor, r2) =>
      `${steps} steps of ${angle}°.\n` +
      `Matrix: volume ${matrix[0]} %, corners up to ${matrix[1]}° off square.\n` +
      `Motor: volume ${rotor[0]} %, corners up to ${rotor[1]}° off square, with |r|² = ${r2}.`,
  },
  es: {
    pause: 'Pausa',
    play: 'Reproducir',
    readout: (steps, angle, matrix, rotor, r2) =>
      `${steps} pasos de ${angle}°.\n` +
      `Matriz: volumen del ${matrix[0]} %, esquinas hasta ${matrix[1]}° fuera de escuadra.\n` +
      `Motor: volumen del ${rotor[0]} %, esquinas hasta ${rotor[1]}° fuera de escuadra, con |r|² = ${r2}.`,
  },
}[LANG];

const AXIS = (() => {
  const a = [0.3, 1, 0.2];
  const length = Math.hypot(...a);
  return a.map((x) => x / length);
})();
const LIMIT = 20_000_000; // pasos; a 60 fotogramas por segundo serían casi cuatro días
const PER_FRAME = 20_000; // como mucho, y solo mientras quepan en ~5 ms
const ACCENT = 0xa1ffcb;

/** out = a·b, matrices 4×4 por columnas. */
function mul4(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4];
    const b1 = b[c * 4 + 1];
    const b2 = b[c * 4 + 2];
    const b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++)
      out[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
  }
  return out;
}

/** Volumen y mayor desvío de 90° entre columnas de la parte 3×3 (dividida entre m[15]). */
function shape(m) {
  const w = m[15];
  const c = [0, 1, 2].map((i) => [m[i * 4] / w, m[i * 4 + 1] / w, m[i * 4 + 2] / w]);
  const volume =
    c[0][0] * (c[1][1] * c[2][2] - c[1][2] * c[2][1]) -
    c[1][0] * (c[0][1] * c[2][2] - c[0][2] * c[2][1]) +
    c[2][0] * (c[0][1] * c[1][2] - c[0][2] * c[1][1]);
  let corner = 0;
  for (const [i, j] of [
    [0, 1],
    [0, 2],
    [1, 2],
  ]) {
    const dot = c[i][0] * c[j][0] + c[i][1] * c[j][1] + c[i][2] * c[j][2];
    const cos = dot / Math.hypot(...c[i]) / Math.hypot(...c[j]);
    corner = Math.max(corner, Math.abs((Math.acos(cos) * 180) / Math.PI - 90));
  }
  return [volume, corner];
}

mount('drift-canvas', (canvas) => {
  const { renderer, camera, controls, scene, isVisible } = stage(canvas, [0, 2.2, 7.5], INK);
  // Las cajas, en la mitad de arriba: abajo van los controles.
  controls.target.set(0, -0.8, 0);

  // ─── Las dos cajas: la de la matriz (blanca) y la del motor (color de acento) ───
  const geometry = new THREE.BoxGeometry(1.4, 0.9, 0.6);
  const edges = new THREE.EdgesGeometry(geometry);
  const edgeMaterial = new THREE.LineBasicMaterial({ color: INK });
  function box(color, x) {
    const holder = new THREE.Group();
    holder.position.x = x;
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color, roughness: 0.6 }),
    );
    mesh.add(new THREE.LineSegments(edges, edgeMaterial));
    mesh.matrixAutoUpdate = false;
    holder.add(mesh);
    scene.add(holder);
    return mesh;
  }
  const matrixBox = box(PAPER, -1.5);
  const motorBox = box(ACCENT, 1.5);

  // ─── El estado: el paso y lo acumulado, todo en Float32 ───
  let stepMatrix = new Float32Array(16);
  let stepMotor = motor.create();
  let A = new Float32Array(16);
  let scratch = new Float32Array(16);
  const M = motor.create();
  let steps = 0;
  let degrees = 1;
  const view = new Array(16).fill(0);
  const undo = new Array(8).fill(0);
  const spin = new Array(8).fill(0);
  const shown = new Array(8).fill(0);
  const frame = new Array(16).fill(0);
  let spinAngle = 0;

  function start() {
    const exact = motor.fromAxisAngle(new Array(8).fill(0), AXIS, (degrees * Math.PI) / 180);
    stepMatrix = Float32Array.from(motor.toMat4(new Array(16).fill(0), exact));
    stepMotor = Float32Array.from(exact);
    A = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    scratch = new Float32Array(16);
    motor.identity(M);
    steps = 0;
  }

  function draw() {
    // Lo que se muestra: el giro lento por el inverso del giro exacto de los n pasos.
    const turned = (steps * degrees * Math.PI) / 180;
    motor.fromAxisAngle(undo, AXIS, -(turned % (2 * Math.PI)));
    motor.fromAxisAngle(spin, [0, 1, 0], spinAngle);
    motor.mul(shown, spin, undo);
    motor.toMat4(frame, shown);
    matrixBox.matrix.fromArray(mul4(view, frame, A));
    // El motor se dibuja con su sándwich: su matriz dividida entre m[15] = |r|².
    motor.toMat4(view, motor.mul(shown, shown, M));
    const w = view[15];
    for (let i = 0; i < 16; i++) view[i] /= w;
    motorBox.matrix.fromArray(view);
  }

  // ─── Los controles ───
  const readout = document.getElementById('drift-readout');
  const slider = document.getElementById('drift-step');
  const sliderOutput = document.getElementById('drift-step-value');
  const playButton = document.getElementById('drift-play');
  let playing = !reducedMotion;
  function setPlaying(value) {
    playing = value;
    playButton.textContent = playing ? TEXT.pause : TEXT.play;
  }
  function report() {
    const [mv, mc] = shape(A);
    const [rv, rc] = shape(motor.toMat4(view, M));
    const r2 = M[0] ** 2 + M[1] ** 2 + M[2] ** 2 + M[3] ** 2;
    readout.textContent = TEXT.readout(
      whole(steps),
      dec(degrees, 1),
      [dec(mv * 100, 1), dec(mc, 2)],
      [dec(rv * 100, 1), dec(rc, 2)],
      dec(r2, 3),
    );
  }

  setPlaying(playing);
  playButton.addEventListener('click', () => {
    if (!playing && steps >= LIMIT) start();
    setPlaying(!playing);
  });
  document.getElementById('drift-restart').addEventListener('click', () => {
    start();
    draw();
    report();
  });
  document.getElementById('drift-normalize').addEventListener('click', () => {
    motor.normalize(M, M);
    report();
  });
  slider.addEventListener('input', () => {
    degrees = Number(slider.value);
    sliderOutput.textContent = `${dec(degrees, 1)}°`;
    start();
    draw();
    report();
  });
  sliderOutput.textContent = `${dec(degrees, 1)}°`;

  start();
  draw();
  report();

  let frames = 0;
  let lastNow = performance.now();
  renderer.setAnimationLoop((now) => {
    if (!isVisible()) return;
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    if (!reducedMotion) spinAngle += 0.25 * dt;
    if (playing) {
      // Pasos en tandas de 1000 hasta llenar el fotograma o llegar al límite.
      const begin = performance.now();
      let done = 0;
      while (done < PER_FRAME && steps < LIMIT && performance.now() - begin < 5) {
        for (let i = 0; i < 1000; i++) {
          mul4(scratch, stepMatrix, A);
          [A, scratch] = [scratch, A];
          motor.mul(M, stepMotor, M);
        }
        steps += 1000;
        done += 1000;
      }
      if (steps >= LIMIT) setPlaying(false);
      if (frames++ % 6 === 0 || !playing) report();
    }
    draw();
    controls.update();
    renderer.render(scene, camera);
  });
});
