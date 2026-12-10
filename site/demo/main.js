// Demo de chasles con three.js: el teorema de Chasles (interpolar por el tornillo) y 20 000
// instancias movidas por motores. Usa la librería publicada en npm (ver el importmap). La misma
// página sirve en inglés (/demo/) y en español (/es/demo/): los textos salen de TEXT según el
// atributo lang del documento.
import { line, motor } from 'chasles';
import { applyMotorToObject3D, createMotorInstances, patchMaterialForMotors } from 'chasles/three';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const LANG = document.documentElement.lang.startsWith('es') ? 'es' : 'en';
const dec = (x, digits) => {
  const s = x.toFixed(digits).replace('-', '\u2212');
  return LANG === 'es' ? s.replace('.', ',') : s;
};
const whole = (x) => {
  const s = Math.round(x).toLocaleString('en');
  return LANG === 'es' ? s.replaceAll(',', ' ') : s;
};
const SUPERSCRIPT = {
  '-': '⁻',
  0: '⁰',
  1: '¹',
  2: '²',
  3: '³',
  4: '⁴',
  5: '⁵',
  6: '⁶',
  7: '⁷',
  8: '⁸',
  9: '⁹',
};
/** 2.3 × 10⁻⁷ */
const sci = (x) => {
  if (x === 0) return '0';
  const e = Math.floor(Math.log10(x));
  const exponent = [...String(e)].map((c) => SUPERSCRIPT[c]).join('');
  return `${dec(x / 10 ** e, 1)} × 10${exponent}`;
};
const size = (bytes) => (bytes < 1e6 ? `${whole(bytes / 1000)} KB` : `${dec(bytes / 1e6, 2)} MB`);

const TEXT = {
  en: {
    pause: 'Pause',
    play: 'Play',
    screw: (angle, advance, gap) =>
      `Turns ${dec(angle, 1)}° about the axis and advances ${dec(advance, 2)} along it.\n` +
      `Distance between where the two paths end: ${gap}.`,
    swarm: (count, ms, motors, matrices) =>
      `${count} motors per frame in JavaScript: ${ms} ms.\n` +
      `On the GPU: ${motors} of motors (${matrices} as mat4).`,
    noWebGL: 'This scene needs WebGL, which this browser does not offer.',
  },
  es: {
    pause: 'Pausa',
    play: 'Reproducir',
    screw: (angle, advance, gap) =>
      `Gira ${dec(angle, 1)}° alrededor del eje y avanza ${dec(advance, 2)} a lo largo de él.\n` +
      `Distancia entre los finales de los dos caminos: ${gap}.`,
    swarm: (count, ms, motors, matrices) =>
      `${count} motores por fotograma en JavaScript: ${ms} ms.\n` +
      `En la GPU: ${motors} de motores (${matrices} con mat4).`,
    noWebGL: 'Esta escena necesita WebGL, y este navegador no lo ofrece.',
  },
}[LANG];

const INK = 0x232323;
const PAPER = 0xffffff;

/** Renderer, cámara y controles sobre el `canvas`, ajustados al tamaño de su escenario. */
function stage(canvas, cameraPosition, light) {
  const container = canvas.parentElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  camera.position.set(...cameraPosition);
  const distance = camera.position.length();
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  // La rueda del ratón baja por la página en vez de hacer zoom (hay dos escenas apiladas).
  controls.enableZoom = false;
  controls.enablePan = false;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(PAPER, light, 2.2));
  const sun = new THREE.DirectionalLight(PAPER, 1.6);
  sun.position.set(4, 9, 6);
  scene.add(sun);
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // En un escenario alto y estrecho, alejarse para que quepa todo.
    camera.position.setLength(w / h < 0.9 ? distance * 1.3 : distance);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(container);
  resize();
  // Solo se dibuja mientras la escena está en pantalla.
  let visible = true;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  }).observe(container);
  return { renderer, camera, controls, scene, isVisible: () => visible };
}

/** Monta una escena; si no hay WebGL, lo dice dentro del escenario en vez de romper la página. */
function mount(canvasId, build) {
  const canvas = document.getElementById(canvasId);
  try {
    build(canvas);
  } catch (error) {
    console.error(error);
    const note = document.createElement('p');
    note.className = 'demo-stage-note';
    note.textContent = TEXT.noWebGL;
    canvas.replaceWith(note);
  }
}

// Generador con semilla, para que "Otro movimiento" sea repetible al recargar.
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
const random = rng(2026);
const between = (lo, hi) => lo + (hi - lo) * random();
function randomAxis() {
  const v = new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1));
  return v.lengthSq() < 1e-3 ? [0, 1, 0] : v.normalize().toArray();
}

// ─── 1. El tornillo ─────────────────────────────────────────────────────────────────────────
mount('screw-canvas', (canvas) => {
  const { renderer, camera, controls, scene, isVisible } = stage(canvas, [8, 5.5, 12], 0x6fbf93);
  controls.target.set(0, 1.5, 0);

  // Un objeto con "morro" para que se vea hacia dónde mira. Su punta está en TIP (local).
  const TIP = [1.35, 0, 0];
  function makePart(material) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.36, 0.7), material);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.55, 20), material);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 1.075;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.08), material);
    fin.position.set(-0.55, 0.4, 0);
    group.add(body, nose, fin);
    return group;
  }
  const part = makePart(new THREE.MeshStandardMaterial({ color: INK, roughness: 0.55 }));
  const ghostMaterial = new THREE.MeshStandardMaterial({
    color: PAPER,
    roughness: 0.8,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const ghostA = makePart(ghostMaterial);
  const ghostB = makePart(ghostMaterial);
  scene.add(part, ghostA, ghostB);

  // Los dos caminos de la punta, como tubos: el del motor en tinta, el ingenuo en blanco.
  const screwMaterial = new THREE.MeshBasicMaterial({ color: INK });
  const naiveMaterial = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.6 });
  let screwTube = null;
  let naiveTube = null;
  const tube = (old, points, radius, material) => {
    if (old) {
      old.geometry.dispose();
      scene.remove(old);
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, radius, 8, false), material);
    scene.add(mesh);
    return mesh;
  };
  const axisLine = new THREE.Line(
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(6), 3),
    ),
    new THREE.LineDashedMaterial({ color: INK, dashSize: 0.35, gapSize: 0.25 }),
  );
  axisLine.frustumCulled = false;
  scene.add(axisLine);
  const naiveMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 20, 10),
    new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.6 }),
  );
  scene.add(naiveMarker);

  const SAMPLES = 200;
  const A = motor.create();
  const B = motor.create();
  const M = motor.create();
  const delta = motor.create();
  const tmp = motor.create();
  const axis = line.create();
  const params = [0, 0];
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const out = [0, 0, 0];
  const readout = document.getElementById('screw-readout');

  /** Pose: girar `angle` alrededor de `axis` (por el origen) y luego trasladar `v`. */
  function pose(outMotor, axisDir, angle, v) {
    motor.fromAxisAngle(tmp, axisDir, angle);
    motor.fromTranslation(outMotor, v);
    return motor.mul(outMotor, outMotor, tmp);
  }

  /** Lo que hace la interpolación ingenua: slerp del giro y lerp de la posición, por separado. */
  function naiveTip(t, target) {
    q.slerpQuaternions(qa, qb, t);
    p.lerpVectors(pa, pb, t);
    return target
      .set(...TIP)
      .applyQuaternion(q)
      .add(p);
  }

  function newMotion() {
    pose(A, randomAxis(), between(-0.6, 0.6), [
      between(-3, -2),
      between(0, 1.5),
      between(-1.5, 1.5),
    ]);
    pose(B, randomAxis(), between(2.2, 3), [between(2, 3), between(1.5, 3.5), between(-1.5, 1.5)]);
    applyMotorToObject3D(ghostA, A);
    applyMotorToObject3D(ghostB, B);

    const qArr = [0, 0, 0, 1];
    const vArr = [0, 0, 0];
    motor.toRotationTranslation(qArr, vArr, A);
    qa.fromArray(qArr);
    pa.fromArray(vArr);
    motor.toRotationTranslation(qArr, vArr, B);
    qb.fromArray(qArr);
    pb.fromArray(vArr);

    const screwPoints = [];
    const naivePoints = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const t = i / SAMPLES;
      motor.sandwichVec3(out, motor.slerp(M, A, B, t), TIP);
      screwPoints.push(new THREE.Vector3(...out));
      naivePoints.push(naiveTip(t, new THREE.Vector3()));
    }
    screwTube = tube(screwTube, screwPoints, 0.045, screwMaterial);
    naiveTube = tube(naiveTube, naivePoints, 0.035, naiveMaterial);

    // El tornillo que lleva A a B: Δ = B·Ã (A está normalizado, así que Ã es su inverso).
    motor.mul(delta, B, motor.reverse(tmp, A));
    motor.getScrew(axis, params, delta);
    // Un punto del eje: d × m (con |d| = 1, el más cercano al origen).
    const [dx, dy, dz, mx, my, mz] = axis;
    const c = new THREE.Vector3(dy * mz - dz * my, dz * mx - dx * mz, dx * my - dy * mx);
    const d = new THREE.Vector3(dx, dy, dz);
    const axisPos = axisLine.geometry.attributes.position;
    axisPos.setXYZ(0, ...c.clone().addScaledVector(d, -14).toArray());
    axisPos.setXYZ(1, ...c.clone().addScaledVector(d, 14).toArray());
    axisPos.needsUpdate = true;
    axisLine.computeLineDistances();

    // Comprobación: los dos caminos empiezan y terminan en el mismo sitio.
    motor.sandwichVec3(out, B, TIP);
    const endGap = naivePoints[SAMPLES].distanceTo(new THREE.Vector3(...out));
    readout.textContent = TEXT.screw((params[0] * 180) / Math.PI, params[1], sci(endGap));
  }

  const slider = document.getElementById('t');
  const playButton = document.getElementById('play');
  let playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let t = playing ? 0 : 0.5;
  let clockStart = performance.now();
  const showPlaying = () => {
    playButton.textContent = playing ? TEXT.pause : TEXT.play;
  };
  showPlaying();
  playButton.addEventListener('click', () => {
    playing = !playing;
    showPlaying();
    clockStart = performance.now() - Math.acos(1 - 2 * t) * (2000 / Math.PI);
  });
  slider.addEventListener('input', () => {
    playing = false;
    showPlaying();
    t = Number(slider.value);
  });
  document.getElementById('random').addEventListener('click', newMotion);

  newMotion();
  renderer.setAnimationLoop((now) => {
    if (!isVisible()) return;
    if (playing) {
      // Va y vuelve cada 4 s, despacio en los extremos.
      t = (1 - Math.cos(((now - clockStart) / 2000) * Math.PI)) / 2;
      slider.value = String(t);
    }
    applyMotorToObject3D(part, motor.slerp(M, A, B, t));
    naiveTip(t, naiveMarker.position);
    controls.update();
    renderer.render(scene, camera);
  });
});

// ─── 2. 20 000 instancias ───────────────────────────────────────────────────────────────────
mount('swarm-canvas', (canvas) => {
  const COUNT = 20000;
  const { renderer, camera, controls, scene, isVisible } = stage(canvas, [0, 6, 22], INK);
  controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
      readout.textContent = TEXT.swarm(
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
