// El brazo robótico: cinemática directa como producto de motores (la fórmula de producto de
// exponenciales). Cada articulación gira alrededor de una recta Lᵢ, dada en la postura de reposo;
// la articulación i es el motor fromScrew(Lᵢ, θᵢ, 0) y cada eslabón se mueve con el producto de
// las articulaciones anteriores: Cᵢ = M₁·M₂·…·Mᵢ. Los ejes actuales se mueven con sandwichLine.
import { line, motor, point } from 'chasles';
import { applyMotorToObject3D } from 'chasles/three';
import * as THREE from 'three';
import { dec, INK, LANG, mount, PAPER, reducedMotion, stage } from './common.js';

const TEXT = {
  en: {
    joints: ['Base', 'Shoulder', 'Elbow', 'Forearm roll', 'Wrist', 'Tool roll'],
    pause: 'Pause',
    play: 'Play',
    readout: (x, y, z, angle, advance) =>
      `Tool tip at (${x}, ${y}, ${z}).\n` +
      `From its rest pose the tool turns ${angle}° about one axis and advances ${advance} along it.`,
  },
  es: {
    joints: ['Base', 'Hombro', 'Codo', 'Giro del antebrazo', 'Muñeca', 'Giro de la herramienta'],
    pause: 'Pausa',
    play: 'Reproducir',
    readout: (x, y, z, angle, advance) =>
      `Punta de la herramienta en (${x}; ${y}; ${z}).\n` +
      `Desde su postura de reposo, la herramienta gira ${angle}° alrededor de un eje y avanza ${advance} a lo largo de él.`,
  },
}[LANG];

// Las articulaciones en la postura de reposo (Y hacia arriba): un punto del eje, su dirección y
// el recorrido permitido, en grados.
const JOINTS = [
  { p: [0, 0, 0], d: [0, 1, 0], range: 180 },
  { p: [0, 1, 0], d: [0, 0, 1], range: 90 },
  { p: [0, 3, 0], d: [0, 0, 1], range: 150 },
  { p: [1, 3, 0], d: [1, 0, 0], range: 180 },
  { p: [1.8, 3, 0], d: [0, 0, 1], range: 120 },
  { p: [1.8, 3, 0], d: [1, 0, 0], range: 180 },
];
const TIP = [2.5, 3, 0];
const N = JOINTS.length;

// Movimiento de demostración: cada articulación oscila con su amplitud, frecuencia y fase.
const SWING = [
  [1.3, 0.31, 0],
  [0.45, 0.47, 1.1],
  [0.8, 0.59, 2.3],
  [1.2, 0.83, 0.4],
  [0.9, 0.71, 1.7],
  [1.6, 1.07, 0.9],
];

mount('arm-canvas', (canvas) => {
  const { renderer, camera, controls, scene, isVisible } = stage(canvas, [5.2, 4.4, 6.8], 0x6fbf93);
  controls.target.set(0.5, 1.9, 0);

  // ─── Las piezas, dibujadas en la postura de reposo ───
  const inkMaterial = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.55 });
  const jointMaterial = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.7 });

  /** Barra alineada con un eje de coordenadas, de `from` a `to`. */
  function beam(from, to, thickness) {
    const size = [0, 1, 2].map((k) => Math.abs(to[k] - from[k]) || thickness);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), inkMaterial);
    mesh.position.set(...[0, 1, 2].map((k) => (from[k] + to[k]) / 2));
    return mesh;
  }
  /** Cilindro blanco centrado en `at`, con su eje en la dirección `d` (X, Y o Z). */
  function housing(at, d, radius, length) {
    const geometry = new THREE.CylinderGeometry(radius, radius, length, 32);
    if (d[0]) geometry.rotateZ(Math.PI / 2);
    if (d[2]) geometry.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, jointMaterial);
    mesh.position.set(...at);
    return mesh;
  }
  const group = (...children) => {
    const g = new THREE.Group();
    g.add(...children);
    scene.add(g);
    return g;
  };

  // links[k] se mueve con Cₖ, el producto de las k primeras articulaciones (C₀ es la identidad).
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.3, 40), inkMaterial);
  pedestal.position.y = 0.15;
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 64),
    new THREE.MeshBasicMaterial({ color: PAPER, transparent: true, opacity: 0.4 }),
  );
  floor.rotation.x = -Math.PI / 2;
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.7, 32), inkMaterial);
  turret.position.y = 0.65;
  const fingers = [-1, 1].map((side) =>
    beam([2.2, 3 + side * 0.09, -0.05], [2.5, 3 + side * 0.15, 0.05], 0.05),
  );
  const links = [
    group(floor, pedestal),
    group(turret, housing([0, 1, 0], [0, 0, 1], 0.26, 0.62)),
    group(beam([0, 1, 0], [0, 3, 0], 0.3), housing([0, 3, 0], [0, 0, 1], 0.23, 0.56)),
    group(beam([0, 3, 0], [1, 3, 0], 0.26), housing([1, 3, 0], [1, 0, 0], 0.17, 0.16)),
    group(beam([1, 3, 0], [1.8, 3, 0], 0.22), housing([1.8, 3, 0], [0, 0, 1], 0.17, 0.44)),
    group(beam([1.8, 3, 0], [2.05, 3, 0], 0.2), housing([2.05, 3, 0], [1, 0, 0], 0.15, 0.1)),
    group(beam([2.1, 2.82, -0.12], [2.2, 3.18, 0.12], 0.1), ...fingers),
  ];

  // Los ejes de las articulaciones, discontinuos, y el rastro de la punta.
  const axisMaterial = new THREE.LineDashedMaterial({ color: INK, dashSize: 0.12, gapSize: 0.09 });
  const axisLines = JOINTS.map(() => {
    const l = new THREE.Line(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(6), 3),
      ),
      axisMaterial,
    );
    l.frustumCulled = false;
    scene.add(l);
    return l;
  });
  const TRAIL = 400;
  const trailGeometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3),
  );
  const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: PAPER }));
  trail.frustumCulled = false;
  scene.add(trail);
  let trailLength = 0;

  // ─── La cinemática ───
  const axes = JOINTS.map((j) =>
    line.fromPointDirection(line.create(), point.fromValues(...j.p, 1), j.d),
  );
  const chain = Array.from({ length: N + 1 }, () => motor.create()); // C₀ … C₆
  const jointMotor = motor.create();
  const movedAxis = line.create();
  const screwAxis = line.create();
  const screw = [0, 0];
  const tip = [0, 0, 0];
  const anchor = [0, 0, 0];
  const lastTip = new THREE.Vector3(Number.NaN, 0, 0);
  const angles = new Float64Array(N);

  function pose() {
    for (let i = 0; i < N; i++) {
      // Cᵢ₊₁ = Cᵢ · Mᵢ₊₁: aplica primero la articulación i + 1 y después todas las anteriores.
      motor.fromScrew(jointMotor, axes[i], angles[i], 0);
      motor.mul(chain[i + 1], chain[i], jointMotor);
    }
    for (let k = 0; k <= N; k++) applyMotorToObject3D(links[k], chain[k]);

    // El eje i está donde lo han llevado las articulaciones anteriores: Cᵢ₋₁ · Lᵢ · C̃ᵢ₋₁.
    for (let i = 0; i < N; i++) {
      motor.sandwichLine(movedAxis, chain[i], axes[i]);
      motor.sandwichVec3(anchor, chain[i], JOINTS[i].p);
      const position = axisLines[i].geometry.attributes.position;
      for (const [end, s] of [
        [0, -0.9],
        [1, 0.9],
      ]) {
        position.setXYZ(
          end,
          anchor[0] + s * movedAxis[0],
          anchor[1] + s * movedAxis[1],
          anchor[2] + s * movedAxis[2],
        );
      }
      position.needsUpdate = true;
      axisLines[i].computeLineDistances();
    }

    motor.sandwichVec3(tip, chain[N], TIP);
    if (lastTip.distanceToSquared(new THREE.Vector3(...tip)) > 1e-6 || Number.isNaN(lastTip.x)) {
      const position = trailGeometry.attributes.position;
      position.array.copyWithin(3, 0, (TRAIL - 1) * 3);
      position.setXYZ(0, ...tip);
      position.needsUpdate = true;
      trailLength = Math.min(TRAIL, trailLength + 1);
      trailGeometry.setDrawRange(0, trailLength);
      lastTip.set(...tip);
    }
  }

  // ─── Los controles ───
  const form = document.getElementById('arm-joints');
  const readout = document.getElementById('arm-readout');
  const sliders = JOINTS.map((joint, i) => {
    const id = `arm-j${i + 1}`;
    const row = document.createElement('div');
    row.className = 'joint';
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = TEXT.joints[i];
    const input = document.createElement('input');
    Object.assign(input, {
      type: 'range',
      id,
      min: -joint.range,
      max: joint.range,
      step: 0.5,
      value: 0,
    });
    const output = document.createElement('output');
    output.htmlFor = id;
    row.append(label, input, output);
    form.append(row);
    input.addEventListener('input', () => {
      setPlaying(false);
      angles[i] = (Number(input.value) * Math.PI) / 180;
    });
    return { input, output };
  });

  const playButton = document.getElementById('arm-play');
  let playing = !reducedMotion;
  // El reloj del movimiento solo corre mientras se reproduce, así que al reanudar sigue donde iba.
  let clock = 0;
  let lastNow = performance.now();
  function setPlaying(value) {
    playing = value;
    playButton.textContent = playing ? TEXT.pause : TEXT.play;
  }
  setPlaying(playing);
  playButton.addEventListener('click', () => setPlaying(!playing));
  document.getElementById('arm-home').addEventListener('click', () => {
    setPlaying(false);
    angles.fill(0);
    trailLength = 0;
    trailGeometry.setDrawRange(0, 0);
    lastTip.set(Number.NaN, 0, 0);
  });

  let frames = 0;
  renderer.setAnimationLoop((now) => {
    if (!isVisible()) return;
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    if (playing) {
      clock += dt;
      for (let i = 0; i < N; i++) {
        const [amplitude, frequency, phase] = SWING[i];
        angles[i] = amplitude * Math.sin(frequency * clock + phase);
      }
    }
    pose();
    if (frames++ % 4 === 0) {
      for (let i = 0; i < N; i++) {
        const degrees = (angles[i] * 180) / Math.PI;
        // El deslizador sigue al ángulo, salvo mientras se arrastra.
        if (document.activeElement !== sliders[i].input) sliders[i].input.value = String(degrees);
        sliders[i].output.textContent = `${dec(degrees, 0)}°`;
      }
      // El tornillo que lleva la herramienta de su reposo a donde está (teorema de Chasles).
      motor.getScrew(screwAxis, screw, chain[N]);
      readout.textContent = TEXT.readout(
        dec(tip[0], 2),
        dec(tip[1], 2),
        dec(tip[2], 2),
        dec((screw[0] * 180) / Math.PI, 1),
        dec(screw[1], 2),
      );
    }
    controls.update();
    renderer.render(scene, camera);
  });
});
