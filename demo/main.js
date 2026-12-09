// Demo de chasles con three.js: el teorema de Chasles (interpolar por el tornillo) y 20 000
// instancias movidas por motores. Usa la librería publicada en npm (ver el importmap).
import { line, motor } from 'chasles';
import { applyMotorToObject3D, createMotorInstances, patchMaterialForMotors } from 'chasles/three';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = { screw: 0xffb547, naive: 0x5cc8ff, axis: 0xff5d8f };

/** Renderer, cámara y controles dentro de `container`, ajustados a su tamaño. */
function stage(container, cameraPosition) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.append(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  camera.position.set(...cameraPosition);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  // La rueda del ratón baja por la página en vez de hacer zoom (hay dos escenas apiladas).
  controls.enableZoom = false;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdde6ff, 0x20242c, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(5, 8, 6);
  scene.add(sun);
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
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
{
  const { renderer, camera, controls, scene, isVisible } = stage(
    document.getElementById('screw-canvas'),
    [7, 6, 11],
  );
  scene.add(new THREE.GridHelper(16, 16, 0x2a2f3a, 0x1d2129));

  // Un objeto con "morro" para que se vea hacia dónde mira. Su punta está en TIP (local).
  const TIP = [1.35, 0, 0];
  function makeShip(material) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.35, 0.7), material);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.55, 16), material);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 1.075;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.08), material);
    fin.position.set(-0.55, 0.4, 0);
    group.add(body, nose, fin);
    return group;
  }
  const ship = makeShip(new THREE.MeshStandardMaterial({ color: 0xe9edf5, roughness: 0.5 }));
  const ghostMaterial = new THREE.MeshStandardMaterial({
    color: 0x9aa3b2,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  const ghostA = makeShip(ghostMaterial);
  const ghostB = makeShip(ghostMaterial);
  scene.add(ship, ghostA, ghostB);

  const SAMPLES = 200;
  const makeLine = (color, count) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const l = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }));
    l.frustumCulled = false;
    scene.add(l);
    return l;
  };
  const screwPath = makeLine(COLORS.screw, SAMPLES + 1);
  const naivePath = makeLine(COLORS.naive, SAMPLES + 1);
  const axisLine = makeLine(COLORS.axis, 2);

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
  const tip = new THREE.Vector3();
  const out = [0, 0, 0];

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
      between(-2.5, -1.5),
      between(1, 2),
      between(-1.5, 1.5),
    ]);
    pose(B, randomAxis(), between(2, 3), [between(1.5, 2.5), between(1, 3), between(-1.5, 1.5)]);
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

    // Los dos caminos que recorre la punta.
    const screwPos = screwPath.geometry.attributes.position;
    const naivePos = naivePath.geometry.attributes.position;
    for (let i = 0; i <= SAMPLES; i++) {
      const t = i / SAMPLES;
      motor.sandwichVec3(out, motor.slerp(M, A, B, t), TIP);
      screwPos.setXYZ(i, out[0], out[1], out[2]);
      naiveTip(t, tip);
      naivePos.setXYZ(i, tip.x, tip.y, tip.z);
    }
    screwPos.needsUpdate = true;
    naivePos.needsUpdate = true;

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

    // Comprobación: los dos caminos empiezan y terminan en el mismo sitio.
    motor.sandwichVec3(out, B, TIP);
    const endGap = naiveTip(1, tip).distanceTo(new THREE.Vector3(...out));
    document.getElementById('screw-readout').textContent =
      `Giro alrededor del eje: ${((params[0] * 180) / Math.PI).toFixed(1)}°\n` +
      `Avance a lo largo del eje: ${params[1].toFixed(2)}\n` +
      `Distancia entre los dos finales: ${endGap.toExponential(1)}`;
  }

  const slider = document.getElementById('t');
  const playButton = document.getElementById('play');
  let playing = true;
  let t = 0;
  let clockStart = performance.now();
  playButton.addEventListener('click', () => {
    playing = !playing;
    playButton.textContent = playing ? 'Pausa' : 'Reproducir';
    clockStart = performance.now() - Math.acos(1 - 2 * t) * (2000 / Math.PI);
  });
  slider.addEventListener('input', () => {
    playing = false;
    playButton.textContent = 'Reproducir';
    t = Number(slider.value);
  });
  document.getElementById('random').addEventListener('click', newMotion);

  const naiveMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 16, 8),
    new THREE.MeshBasicMaterial({ color: COLORS.naive }),
  );
  scene.add(naiveMarker);

  newMotion();
  renderer.setAnimationLoop((now) => {
    if (!isVisible()) return;
    if (playing) {
      // Va y vuelve cada 4 s, despacio en los extremos.
      t = (1 - Math.cos(((now - clockStart) / 2000) * Math.PI)) / 2;
      slider.value = String(t);
    }
    applyMotorToObject3D(ship, motor.slerp(M, A, B, t));
    naiveTip(t, naiveMarker.position);
    controls.update();
    renderer.render(scene, camera);
  });
}

// ─── 2. 20 000 instancias ───────────────────────────────────────────────────────────────────
{
  const COUNT = 20000;
  const { renderer, camera, controls, scene, isVisible } = stage(
    document.getElementById('swarm-canvas'),
    [0, 6, 22],
  );
  controls.autoRotate = true;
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
    mesh.setColorAt(i, color.setHSL(0.55 + 0.45 * (r / 6), 0.7, 0.62));
  }
  mesh.instanceColor.needsUpdate = true;

  const screw = motor.create();
  let cpuAverage = 0;
  let frames = 0;
  const readout = document.getElementById('swarm-readout');
  const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;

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
      readout.textContent =
        `${String(COUNT).replace(/\B(?=(\d{3})+$)/g, ' ')} motores por fotograma en JavaScript: ${cpuAverage.toFixed(2)} ms\n` +
        `Memoria en la GPU: ${kb(COUNT * 32)} (con mat4 serían ${kb(COUNT * 64)})`;
    }
    controls.update();
    renderer.render(scene, camera);
  });
}
