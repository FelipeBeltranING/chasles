// Comprueba en una GPU que el instancing con motores de chasles/three dibuja exactamente lo
// mismo que el instancing normal de three.js con instanceMatrix. Deja el resultado en la página
// y en `window.chsThree`.
import * as THREE from 'three';
import { motor } from '/dist/index.js';
import { createMotorInstances, motorToMatrix4, patchMaterialForMotors } from '/dist/three/index.js';

const SIZE = 256;
const COUNT = 400;

// Generador con semilla fija (mulberry32), para que la escena sea repetible.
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
const random = rng(7);
const between = (lo, hi) => lo + (hi - lo) * random();

// Motores rígidos al azar; la mitad, además, sin normalizar (escalados por k).
const motors = [];
for (let i = 0; i < COUNT; i++) {
  const axis = new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize();
  const R = motor.fromAxisAngle(motor.create(), axis.toArray(), between(-Math.PI, Math.PI));
  const T = motor.fromTranslation(motor.create(), [between(-8, 8), between(-8, 8), between(-8, 8)]);
  const m = motor.mul(motor.create(), T, R);
  if (i % 2 === 1) {
    const k = between(0.5, 2);
    for (let j = 0; j < 8; j++) m[j] *= k;
  }
  motors.push(m);
}

const canvas = document.createElement('canvas');
document.getElementById('canvases').append(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(SIZE, SIZE);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
camera.position.set(0, 0, 30);

function render(mesh) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(3, 5, 8);
  scene.add(light, mesh);
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  // Copia visible de la imagen, para mirarla.
  const shot = document.createElement('canvas');
  shot.width = SIZE;
  shot.height = SIZE;
  shot.getContext('2d').drawImage(canvas, 0, 0);
  document.getElementById('canvases').append(shot);
  return pixels;
}

function withMotors(makeMaterial) {
  const geometry = new THREE.TorusKnotGeometry(0.6, 0.2, 64, 8);
  const inst = createMotorInstances(geometry, COUNT);
  motors.forEach((m, i) => {
    inst.motors.set(m, i * 8);
  });
  inst.update();
  const mesh = new THREE.InstancedMesh(geometry, patchMaterialForMotors(makeMaterial()), COUNT);
  mesh.frustumCulled = false;
  return mesh;
}

function withMatrices(makeMaterial) {
  const geometry = new THREE.TorusKnotGeometry(0.6, 0.2, 64, 8);
  const mesh = new THREE.InstancedMesh(geometry, makeMaterial(), COUNT);
  const mat = new THREE.Matrix4();
  motors.forEach((m, i) => {
    motorToMatrix4(mat, motor.normalize(motor.create(), m));
    mesh.setMatrixAt(i, mat);
  });
  mesh.frustumCulled = false;
  return mesh;
}

/** Píxeles distintos (algún canal difiere en más de 2 de 255) y píxeles con algo dibujado. */
function diff(a, b) {
  let different = 0;
  let drawn = 0;
  let maxChannel = 0;
  for (let i = 0; i < a.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a[i + c] - b[i + c]));
    maxChannel = Math.max(maxChannel, d);
    if (d > 2) different++;
    if (a[i] + a[i + 1] + a[i + 2] > 0) drawn++;
  }
  return { pixels: SIZE * SIZE, drawn, different, maxChannel };
}

const materials = {
  MeshNormalMaterial: () => new THREE.MeshNormalMaterial(),
  MeshStandardMaterial: () => new THREE.MeshStandardMaterial({ color: 0x88aaff, roughness: 0.4 }),
};

const results = { instances: COUNT, size: SIZE };
for (const [name, make] of Object.entries(materials)) {
  try {
    const a = render(withMotors(make));
    const b = render(withMatrices(make));
    const r = diff(a, b);
    r.ok = r.drawn > 1000 && r.different <= r.drawn * 0.001;
    results[name] = r;
  } catch (e) {
    results[name] = { error: String(e) };
  }
}
results.renderer = renderer.getContext().getParameter(renderer.getContext().RENDERER);
window.chsThree = results;
document.getElementById('out').textContent = JSON.stringify(results, null, 2);
