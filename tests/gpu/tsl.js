// Comprueba en una GPU que patchNodeMaterialForMotors (chasles/tsl) dibuja lo mismo que
// instanceMatrix con WebGPURenderer: en WebGPU y en su WebGL2 de reserva. Deja el resultado en la
// página y en `window.chsTsl`.

import {
  attributeArray,
  Fn,
  instanceIndex,
  mrt,
  output,
  positionLocal,
  vec3,
  vec4,
  velocity,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { motor } from '/dist/index.js';
import { applyMotorToObject3D, createMotorInstances, motorToMatrix4 } from '/dist/three/index.js';
import {
  motorApplyDirection,
  motorApplyPoint,
  patchNodeMaterialForMotors,
} from '/dist/tsl/index.js';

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

function writeMotors(inst, count) {
  for (let i = 0; i < count; i++) inst.motors.set(motors[i], i * 8);
  inst.update();
}

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
camera.position.set(0, 0, 30);

function makeScene(...objects) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(3, 5, 8);
  scene.add(light, ...objects);
  return { scene, light };
}

const knot = () => new THREE.TorusKnotGeometry(0.6, 0.2, 64, 8);

function withMotors(geometry, material, setup = () => {}) {
  const inst = createMotorInstances(geometry, COUNT);
  writeMotors(inst, COUNT);
  const mesh = new THREE.InstancedMesh(geometry, patchNodeMaterialForMotors(material), COUNT);
  mesh.frustumCulled = false;
  setup(mesh);
  return mesh;
}

function withMatrices(geometry, material, setup = () => {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  const mat = new THREE.Matrix4();
  motors.forEach((m, i) => {
    mesh.setMatrixAt(i, motorToMatrix4(mat, motor.normalize(motor.create(), m)));
  });
  mesh.frustumCulled = false;
  setup(mesh);
  return mesh;
}

// Textura pequeña con relieve, para normalMap y displacementMap.
function bumps(normal) {
  const n = 16;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = 4 * (y * n + x);
      const s = Math.sin((x / n) * 2 * Math.PI);
      const c = Math.cos((y / n) * 2 * Math.PI);
      data.set(normal ? [128 + 70 * s, 128 + 40 * c, 220, 255] : [128 + 120 * s * c, 0, 0, 255], i);
    }
  }
  const texture = new THREE.DataTexture(data, n, n);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function morphed() {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.attributes.position.clone();
  for (let i = 0; i < p.count; i++) p.setXYZ(i, 0, p.getY(i) * 1.5, 0);
  g.morphAttributes.position = [p];
  // Relativos: con los absolutos, three 0.187 falla en cualquier InstancedMesh (lee
  // morphTargetInfluences, que no existe ahí).
  g.morphTargetsRelative = true;
  return g;
}

// Una caja alta con dos huesos; el segundo se dobla.
function skinnedParts(geometry) {
  const pos = geometry.attributes.position;
  const index = [];
  const weight = [];
  for (let i = 0; i < pos.count; i++) {
    const w = Math.min(1, Math.max(0, pos.getY(i) / 1.5 + 0.5));
    index.push(0, 1, 0, 0);
    weight.push(1 - w, w, 0, 0);
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  return geometry;
}
function skinnedMesh(geometry, material) {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  const root = new THREE.Bone();
  const tip = new THREE.Bone();
  root.add(tip);
  mesh.add(root);
  mesh.bind(new THREE.Skeleton([root, tip]));
  tip.rotation.z = 0.9;
  mesh.frustumCulled = false;
  return mesh;
}
const SKINNED = 40;

const standard = (extra) =>
  new THREE.MeshStandardNodeMaterial({ color: 0x88aaff, roughness: 0.4, ...extra });

/** Cada caso devuelve [escena con motores, escena de referencia]. */
const cases = {
  normales: () => [
    makeScene(withMotors(knot(), new THREE.MeshNormalNodeMaterial())),
    makeScene(withMatrices(knot(), new THREE.MeshNormalNodeMaterial())),
  ],
  standard: () => [
    makeScene(withMotors(knot(), standard())),
    makeScene(withMatrices(knot(), standard())),
  ],
  // Un material normal, que WebGPURenderer convierte en uno de nodos. Comparte escena con otro
  // igual sin parchear: no se tienen que confundir en la caché de shaders de three.js.
  materialClasico: () => {
    const plain = () => new THREE.MeshStandardMaterial({ color: 0x88aaff, roughness: 0.4 });
    const other = () => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), plain());
      box.position.set(-9, 0, 9);
      return box;
    };
    return [
      makeScene(other(), withMotors(knot(), plain())),
      makeScene(other(), withMatrices(knot(), plain())),
    ];
  },
  flatShading: () => [
    makeScene(withMotors(knot(), standard({ flatShading: true }))),
    makeScene(withMatrices(knot(), standard({ flatShading: true }))),
  ],
  // instanceMatrix no gira la tangente en los materiales de nodos: la referencia son objetos sueltos.
  tangentes: () => {
    const geometry = () => {
      const g = new THREE.SphereGeometry(0.8, 24, 16);
      g.computeTangents();
      return g;
    };
    const material = () => standard({ normalMap: bumps(true) });
    const g = geometry();
    const m = material();
    return [
      makeScene(withMotors(geometry(), material())),
      makeScene(...motors.map((M) => applyMotorToObject3D(new THREE.Mesh(g, m), M))),
    ];
  },
  displacementMap: () => {
    const material = () => standard({ displacementMap: bumps(false), displacementScale: 0.6 });
    return [
      makeScene(withMotors(new THREE.SphereGeometry(0.7, 24, 16), material())),
      makeScene(withMatrices(new THREE.SphereGeometry(0.7, 24, 16), material())),
    ];
  },
  morphTargets: () => {
    const setup = (mesh) => {
      for (let i = 0; i < COUNT; i++) mesh.setMorphAt(i, { morphTargetInfluences: [i / COUNT] });
      mesh.morphTexture.needsUpdate = true;
    };
    return [
      makeScene(withMotors(morphed(), standard(), setup)),
      makeScene(withMatrices(morphed(), standard(), setup)),
    ];
  },
  skinning: () => {
    const box = () => skinnedParts(new THREE.BoxGeometry(0.7, 2.4, 0.7, 1, 12, 1));
    const g = new THREE.InstancedBufferGeometry().copy(box());
    writeMotors(createMotorInstances(g, SKINNED), SKINNED);
    const shared = standard();
    return [
      makeScene(skinnedMesh(g, patchNodeMaterialForMotors(standard()))),
      makeScene(
        ...motors.slice(0, SKINNED).map((M) => applyMotorToObject3D(skinnedMesh(box(), shared), M)),
      ),
    ];
  },
  // El positionNode que ya hubiera se conserva y va antes que el motor.
  positionNodePrevio: () => {
    const material = standard();
    material.positionNode = positionLocal.mul(vec3(1, 2, 0.5));
    const stretched = knot();
    const p = stretched.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) * 2, p.getZ(i) * 0.5);
    return [
      makeScene(withMotors(knot(), material)),
      makeScene(withMatrices(stretched, standard())),
    ];
  },
  sombras: () => {
    const build = (mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), standard({ color: 0xffffff }));
      floor.position.z = -10;
      floor.receiveShadow = true;
      const s = makeScene(mesh, floor);
      s.light.castShadow = true;
      s.light.position.set(6, 10, 24);
      s.light.shadow.mapSize.set(1024, 1024);
      Object.assign(s.light.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 60 });
      return s;
    };
    return [build(withMotors(knot(), standard())), build(withMatrices(knot(), standard()))];
  },
};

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
  return { drawn, different, maxChannel };
}

function show(pixels, title) {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  canvas.title = title;
  canvas
    .getContext('2d')
    .putImageData(new ImageData(new Uint8ClampedArray(pixels), SIZE, SIZE), 0, 0);
  document.getElementById('canvases').append(canvas);
}

async function run(forceWebGL) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
  renderer.setSize(SIZE, SIZE);
  await renderer.init();
  renderer.shadowMap.enabled = true;
  const target = new THREE.RenderTarget(SIZE, SIZE);
  const shoot = async ({ scene }, title) => {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE);
    show(pixels, title);
    return pixels.slice(0, SIZE * SIZE * 4);
  };
  const out = { backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2' };
  const check = async (name, fn) => {
    try {
      out[name] = await fn();
    } catch (e) {
      out[name] = { ok: false, error: String(e) };
    }
  };

  for (const [name, make] of Object.entries(cases)) {
    await check(name, async () => {
      const [a, b] = make();
      const r = diff(await shoot(a, `${name}: motores`), await shoot(b, `${name}: referencia`));
      return { ok: r.drawn > 1000 && r.different <= r.drawn * 0.001, ...r };
    });
  }

  // Los nodos sueltos, en un compute shader, frente a la librería en TypeScript.
  await check('numerico', async () => {
    const n = 1000;
    const inputs = { r: [], d: [], v: [] };
    const expected = { point: [], direction: [] };
    for (let i = 0; i < n; i++) {
      const m = motors[i % COUNT];
      const v = [between(-5, 5), between(-5, 5), between(-5, 5)];
      inputs.r.push(...m.subarray(0, 4));
      inputs.d.push(...m.subarray(4, 8));
      inputs.v.push(...v, 0);
      expected.point.push(motor.sandwichVec3(new Float32Array(3), m, v));
      expected.direction.push(motor.sandwichDirection(new Float32Array(3), m, v));
    }
    const load = (list) => attributeArray(new Float32Array(list), 'vec4').element(instanceIndex);
    const r = load(inputs.r);
    const d = load(inputs.d);
    const v = load(inputs.v).xyz;
    const nodes = { point: motorApplyPoint(r, d, v), direction: motorApplyDirection(r, v) };
    const result = { ok: true, cases: n };
    for (const [name, node] of Object.entries(nodes)) {
      const buffer = attributeArray(n, 'vec4');
      const kernel = Fn(() => {
        buffer.element(instanceIndex).assign(vec4(node, 0));
      })().compute(n);
      await renderer.computeAsync(kernel);
      const got = new Float32Array(await renderer.getArrayBufferAsync(buffer.value));
      let maxError = 0;
      expected[name].forEach((e, i) => {
        for (let c = 0; c < 3; c++) maxError = Math.max(maxError, Math.abs(got[4 * i + c] - e[c]));
      });
      result[name] = maxError;
      if (!(maxError < 2e-5)) result.ok = false;
    }
    return result;
  });

  // Control: sin el parche, la imagen tiene que ser otra.
  await check('controlSinParche', async () => {
    const geometry = knot();
    writeMotors(createMotorInstances(geometry, COUNT), COUNT);
    const mesh = new THREE.InstancedMesh(geometry, standard(), COUNT);
    const r = diff(
      await shoot(makeScene(withMatrices(knot(), standard())), 'control: referencia'),
      await shoot(makeScene(mesh), 'control: sin parche'),
    );
    return { ok: r.different > r.drawn * 0.5, ...r };
  });

  // Cambiar los motores entre dos fotogramas: update() los vuelve a subir a la GPU.
  await check('update', async () => {
    const geometry = knot();
    const inst = createMotorInstances(geometry, COUNT);
    const mesh = new THREE.InstancedMesh(geometry, patchNodeMaterialForMotors(standard()), COUNT);
    mesh.frustumCulled = false;
    const s = makeScene(mesh);
    const before = await shoot(s, 'update: antes');
    writeMotors(inst, COUNT);
    const after = await shoot(s, 'update: después');
    const reference = await shoot(
      makeScene(withMatrices(knot(), standard())),
      'update: referencia',
    );
    const r = diff(after, reference);
    const moved = diff(before, after).different;
    return { ok: moved > 1000 && r.different <= r.drawn * 0.001, moved, ...r };
  });

  // Vectores de movimiento (TAA, motion blur): cero con todo quieto, y los mismos que con
  // instanceMatrix cuando se mueven el objeto y la cámara.
  await check('velocity', async () => {
    const rt = new THREE.RenderTarget(SIZE, SIZE, { count: 2, type: THREE.HalfFloatType });
    rt.textures[0].name = 'output';
    rt.textures[1].name = 'velocity';
    const measure = async (mesh) => {
      const { scene } = makeScene(mesh);
      const view = camera.clone();
      const read = async () => {
        renderer.render(scene, view);
        const v = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, SIZE, SIZE, 1);
        return Array.from(v, (h) => THREE.DataUtils.fromHalfFloat(h));
      };
      await read();
      const still = await read();
      mesh.rotation.y = 0.05;
      view.position.x = 0.4;
      return { still, moving: await read() };
    };
    renderer.setMRT(mrt({ output, velocity }));
    renderer.setRenderTarget(rt);
    const a = await measure(withMotors(knot(), standard()));
    const b = await measure(withMatrices(knot(), standard()));
    renderer.setMRT(null);
    const r = { still: 0, moving: 0, different: 0 };
    for (let i = 0; i < a.still.length; i += 4) {
      let d = 0;
      for (let c = i; c < i + 2; c++) {
        r.still = Math.max(r.still, Math.abs(a.still[c]));
        r.moving = Math.max(r.moving, Math.abs(a.moving[c]));
        d = Math.max(d, Math.abs(a.moving[c] - b.moving[c]));
      }
      if (d > 1e-3) r.different++;
    }
    return { ok: r.still < 1e-3 && r.moving > 0.01 && r.different <= 30, ...r };
  });

  renderer.dispose();
  return out;
}

const results = { three: THREE.REVISION, instances: COUNT, size: SIZE, runs: [] };
for (const forceWebGL of [false, true]) {
  try {
    results.runs.push(await run(forceWebGL));
  } catch (e) {
    results.runs.push({ forceWebGL, ok: false, error: String(e) });
  }
}
results.failed = results.runs.flatMap((run) =>
  Object.entries(run)
    .filter(([key, r]) => (key === 'ok' ? r === false : r?.ok === false))
    .map(([key]) => `${run.backend}/${key}`),
);
window.chsTsl = results;
document.getElementById('out').textContent = JSON.stringify(results, null, 2);
