// El skinning: cada vértice de un tubo se mueve con una mezcla de dos huesos. El hueso 0 está
// quieto; el hueso 1 gira en la articulación (el origen): primero alrededor del eje del tubo (X) y
// luego dobla alrededor de Z. El peso del hueso 1 pasa de 0 a 1 a lo largo de la articulación.
//
// - Mezcla de matrices (linear blend skinning): v' = (1 − w)·A₀v + w·A₁v, con Aᵢ = motor.toMat4(Mᵢ).
//   En medio de un giro, esa mezcla ya no es una rotación: el tubo se estrecha ("envoltorio de
//   caramelo"); con giro θ, el anillo de la articulación conserva cos(θ/2) de su grosor.
// - Mezcla de motores: motor.nlerp(M₀, M₁, w), que suma con el signo alineado y normaliza; luego su
//   sándwich. Es la idea del dual quaternion skinning (Kavan et al., 2007), y cada vértice se mueve
//   de forma rígida.
// Los dos tubos usan los mismos huesos y los mismos pesos: solo cambia la mezcla.
import { motor } from 'chasles';
import * as THREE from 'three';
import { ACCENT, dec, INK, LANG, mount, PAPER, reducedMotion, stage } from './common.js';

const TEXT = {
  en: {
    pause: 'Pause',
    play: 'Play',
    readout: (twist, bend, matrix, rotor) =>
      `Twist ${twist}°, bend ${bend}°.\n` +
      `At the joint, the matrix blend keeps ${matrix} % of the tube's thickness; the motor blend keeps ${rotor} %.`,
  },
  es: {
    pause: 'Pausa',
    play: 'Reproducir',
    readout: (twist, bend, matrix, rotor) =>
      `Giro de ${twist}°, flexión de ${bend}°.\n` +
      `En la articulación, la mezcla de matrices conserva el ${matrix} % del grosor del tubo; la de motores, el ${rotor} %.`,
  },
}[LANG];

const LENGTH = 4.8;
const RADIUS = 0.45;
const RINGS = 96; // anillos a lo largo; el del medio cae justo en la articulación
const SIDES = 48;
const STRIPES = 8;
const BLEND = 0.8; // el peso pasa de 0 a 1 entre x = −BLEND y x = +BLEND
const GAP = 1.4; // cada tubo, a esta distancia del centro
const DEG = Math.PI / 180;

/** Peso del hueso 1: 0 a la izquierda de la articulación, 1 a la derecha, suave en medio. */
function weight(x) {
  const t = Math.min(1, Math.max(0, (x + BLEND) / (2 * BLEND)));
  return t * t * (3 - 2 * t);
}

mount('skin-canvas', (canvas) => {
  const { renderer, camera, controls, scene, isVisible } = stage(canvas, [0, 1.5, 9.5], INK);
  controls.target.set(0, -0.3, 0);

  // ─── El tubo en reposo, a lo largo de X, con franjas para que se vea el giro ───
  const rest = new THREE.CylinderGeometry(RADIUS, RADIUS, LENGTH, SIDES, RINGS, false);
  rest.rotateZ(-Math.PI / 2);
  const restPositions = rest.attributes.position.array.slice();
  const count = restPositions.length / 3;
  const colors = new Float32Array(count * 3);
  const weights = new Float32Array(count);
  const middle = []; // los vértices del anillo de la articulación
  const stripe = new THREE.Color(INK);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [restPositions[3 * i], restPositions[3 * i + 1], restPositions[3 * i + 2]];
    weights[i] = weight(x);
    const around = (Math.atan2(z, y) / (2 * Math.PI) + 1) % 1;
    const dark = Math.floor(around * STRIPES * 2) % 2 === 0 && Math.hypot(y, z) > RADIUS * 0.99;
    const c = dark ? stripe : new THREE.Color(1, 1, 1);
    colors.set([c.r, c.g, c.b], 3 * i);
    // El anillo de la articulación, sin el vértice repetido de la costura del cilindro.
    const seam = middle.some(
      (j) => Math.hypot(restPositions[3 * j + 1] - y, restPositions[3 * j + 2] - z) < 1e-6,
    );
    if (Math.abs(x) < 1e-6 && Math.hypot(y, z) > RADIUS * 0.99 && !seam) middle.push(i);
  }

  function tube(color, y) {
    const geometry = rest.clone();
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.6 }),
    );
    mesh.position.y = y;
    scene.add(mesh);
    return geometry;
  }
  const matrixTube = tube(PAPER, GAP);
  const motorTube = tube(ACCENT, -GAP);

  // ─── Los huesos y las dos mezclas ───
  const M0 = motor.identity(motor.create());
  const M1 = motor.create();
  const twistMotor = motor.create();
  const bendMotor = motor.create();
  const A0 = motor.toMat4(new Float32Array(16), M0);
  const A1 = new Float32Array(16);
  const blended = motor.create();
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  const angles = [0, 0]; // giro y flexión, en radianes

  function pose() {
    // Hueso 1: primero gira alrededor del eje del tubo, luego dobla (los dos por el origen).
    motor.fromAxisAngle(twistMotor, [1, 0, 0], angles[0]);
    motor.fromAxisAngle(bendMotor, [0, 0, 1], angles[1]);
    motor.mul(M1, bendMotor, twistMotor);
    motor.toMat4(A1, M1);

    const matrixOut = matrixTube.attributes.position.array;
    const motorOut = motorTube.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const x = restPositions[3 * i];
      const y = restPositions[3 * i + 1];
      const z = restPositions[3 * i + 2];
      const w = weights[i];
      // Mezcla de matrices: (1 − w)·A₀v + w·A₁v.
      for (let r = 0; r < 3; r++) {
        const a = A0[r] * x + A0[4 + r] * y + A0[8 + r] * z + A0[12 + r];
        const b = A1[r] * x + A1[4 + r] * y + A1[8 + r] * z + A1[12 + r];
        matrixOut[3 * i + r] = (1 - w) * a + w * b;
      }
      // Mezcla de motores: nlerp y sándwich.
      p[0] = x;
      p[1] = y;
      p[2] = z;
      motor.nlerp(blended, M0, M1, w);
      motor.sandwichVec3(q, blended, p);
      motorOut[3 * i] = q[0];
      motorOut[3 * i + 1] = q[1];
      motorOut[3 * i + 2] = q[2];
    }
    for (const geometry of [matrixTube, motorTube]) {
      geometry.attributes.position.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
  }

  /** Grosor del anillo de la articulación: la menor distancia a su centro, sobre el radio. */
  function thickness(positions) {
    const c = [0, 0, 0];
    for (const i of middle)
      for (let k = 0; k < 3; k++) c[k] += positions[3 * i + k] / middle.length;
    let least = Number.POSITIVE_INFINITY;
    for (const i of middle) {
      const d = Math.hypot(
        positions[3 * i] - c[0],
        positions[3 * i + 1] - c[1],
        positions[3 * i + 2] - c[2],
      );
      least = Math.min(least, d);
    }
    return least / RADIUS;
  }

  // ─── Los controles ───
  const readout = document.getElementById('skin-readout');
  const sliders = ['skin-twist', 'skin-bend'].map((id, k) => {
    const input = document.getElementById(id);
    const output = document.querySelector(`output[for="${id}"]`);
    input.addEventListener('input', () => {
      setPlaying(false);
      angles[k] = Number(input.value) * DEG;
    });
    return { input, output };
  });

  const playButton = document.getElementById('skin-play');
  let playing = !reducedMotion;
  let clock = 0;
  let lastNow = performance.now();
  function setPlaying(value) {
    playing = value;
    playButton.textContent = playing ? TEXT.pause : TEXT.play;
  }
  setPlaying(playing);
  playButton.addEventListener('click', () => setPlaying(!playing));
  document.getElementById('skin-rest').addEventListener('click', () => {
    setPlaying(false);
    angles.fill(0);
  });

  let frames = 0;
  renderer.setAnimationLoop((now) => {
    if (!isVisible()) return;
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    if (playing) {
      clock += dt;
      angles[0] = 165 * DEG * Math.sin(0.55 * clock);
      angles[1] = 40 * DEG * Math.sin(0.37 * clock + 1);
    }
    pose();
    if (frames++ % 4 === 0) {
      for (let k = 0; k < 2; k++) {
        const degrees = angles[k] / DEG;
        // El deslizador sigue al ángulo, salvo mientras se arrastra.
        if (document.activeElement !== sliders[k].input) sliders[k].input.value = String(degrees);
        sliders[k].output.textContent = `${dec(degrees, 0)}°`;
      }
      readout.textContent = TEXT.readout(
        dec(angles[0] / DEG, 0),
        dec(angles[1] / DEG, 0),
        dec(thickness(matrixTube.attributes.position.array) * 100, 0),
        dec(thickness(motorTube.attributes.position.array) * 100, 0),
      );
    }
    controls.update();
    renderer.render(scene, camera);
  });
});
