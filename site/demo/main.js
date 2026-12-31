// Demo de chasles con three.js: el teorema de Chasles (screw.js), un brazo
// robótico (arm.js) y 20 000 instancias movidas por motores. Usa la librería publicada en npm (ver
// el importmap). La misma página sirve en inglés (/demo/) y en español (/es/demo/): los textos
// salen de TEXT según el atributo lang del documento.
import { line, motor } from 'chasles';
import { createMotorInstances, patchMaterialForMotors } from 'chasles/three';
import * as THREE from 'three';
import {
  between,
  dec,
  INK,
  LANG,
  mount,
  random,
  randomAxis,
  reducedMotion,
  size,
  stage,
  whole,
} from './common.js';
import './screw.js';
import './drift.js';
import './arm.js';
import './skinning.js';

const TEXT = {
  en: (count, ms, motors, matrices) =>
    `${count} motors per frame in JavaScript: ${ms} ms.\n` +
    `On the GPU: ${motors} of motors (${matrices} as mat4).`,
  es: (count, ms, motors, matrices) =>
    `${count} motores por fotograma en JavaScript: ${ms} ms.\n` +
    `En la GPU: ${motors} de motores (${matrices} con mat4).`,
}[LANG];

// ─── 20 000 instancias ───────────────────────────────────────────────────────────────────────
mount('swarm-canvas', (canvas) => {
  const COUNT = 20000;
  const { renderer, camera, controls, scene, isVisible } = stage(canvas, [0, 6, 22], INK);
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.6;

  const geometry = new THREE.ConeGeometry(0.07, 0.24, 5);
  geometry.rotateZ(-Math.PI / 2); // que apunten hacia +X, la dirección en la que avanzan
  const instances = createMotorInstances(geometry, COUNT);
  const material = patchMaterialForMotors(new THREE.MeshStandardMaterial({ roughness: 0.6 }));
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  mesh.frustumCulled = false; // three.js no sabe dónde ponen los motores las instancias
  scene.add(mesh);

  // Cada instancia: un eje de tornillo (recta), una velocidad de giro, una amplitud de avance a
  // lo largo del eje y una posición de partida. Su motor en el instante t es
  // fromScrew(eje, ω·t + φ, a·sin(ω·t + φ)) · (traslación a la posición de partida).
  const axes = [];
  const rests = [];
  const speeds = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  const amplitudes = new Float32Array(COUNT);
  const views = [];
  const color = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const dir = randomAxis();
    // El eje pasa por un punto de una esfera de radio 6 (más denso hacia el centro).
    const r = 6 * Math.cbrt(random());
    const on = randomAxis().map((x) => x * r);
    axes.push(line.fromPointDirection(line.create(), [...on, 1], dir));
    const rest = randomAxis().map((x) => x * between(0.4, 2.2));
    rests.push(
      motor.fromTranslation(motor.create(), [on[0] + rest[0], on[1] + rest[1], on[2] + rest[2]]),
    );
    speeds[i] = (random() < 0.5 ? -1 : 1) * between(0.25, 1.1);
    phases[i] = between(0, 2 * Math.PI);
    amplitudes[i] = between(0, 1.2);
    views.push(instances.motors.subarray(i * 8, i * 8 + 8));
    // Del blanco en el centro al verde del sitio hacia fuera.
    const k = r / 6;
    mesh.setColorAt(i, color.setHSL(0.41, 0.35 + 0.6 * k, 0.92 - 0.2 * k));
  }
  mesh.instanceColor.needsUpdate = true;

  const screw = motor.create();
  let cpuAverage = 0;
  let frames = 0;
  const readout = document.getElementById('swarm-readout');

  renderer.setAnimationLoop((now) => {
    if (!isVisible()) return;
    const time = now / 1000;
    const start = performance.now();
    for (let i = 0; i < COUNT; i++) {
      const angle = speeds[i] * time + phases[i];
      motor.fromScrew(screw, axes[i], angle, amplitudes[i] * Math.sin(angle));
      motor.mul(views[i], screw, rests[i]);
    }
    instances.update();
    const elapsed = performance.now() - start;
    cpuAverage = frames === 0 ? elapsed : cpuAverage * 0.95 + elapsed * 0.05;
    if (frames++ % 15 === 0) {
      readout.textContent = TEXT(
        whole(COUNT),
        dec(cpuAverage, 2),
        size(COUNT * 32),
        size(COUNT * 64),
      );
    }
    controls.update();
    renderer.render(scene, camera);
  });
});
