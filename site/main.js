// chasles: the site. The live screw in the hero uses the published library (see the import map).
import { line, motor } from 'chasles';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ─── Language ───────────────────────────────────────────────────────────────────────────────
// The same script serves / (English) and /es/ (Spanish); <html lang> picks the strings.

const LANG = document.documentElement.lang.startsWith('es') ? 'es' : 'en';

/** A number with `digits` decimals: 1.28 in English, 1,28 in Spanish. */
const dec = (x, digits) => {
  const s = x.toFixed(digits);
  return LANG === 'es' ? s.replace('.', ',') : s;
};

/** A whole number with thousands grouped: 20,000 in English, 20 000 in Spanish. */
const whole = (x) => {
  const s = Math.round(x).toLocaleString('en');
  return LANG === 'es' ? s.replaceAll(',', '\u00a0') : s;
};

/** Up to three significant figures, with the decimal mark of the page's language. */
const sig = (x) => {
  const s = String(Number(x.toPrecision(3)));
  return LANG === 'es' ? s.replace('.', ',') : s;
};

const TEXT = {
  en: {
    readout: (deg, adv) => `Turns ${deg}° about the axis and advances ${adv} along it.`,
    noWebGL: 'The live screw needs WebGL.',
    facts: {
      motor: 'Composes, inverts and interpolates in 8 numbers. A 4×4 matrix needs 16.',
      screw: 'Any motor gives back its screw: the axis, the angle and the advance.',
      geometry:
        'Joins and meets points, lines and planes in any combination, with no special cases.',
      shaders: 'GLSL and WGSL, in f32 and f16, tested on a real GPU.',
      three: 'Each instance takes 32 bytes instead of the 64 of a matrix.',
    },
    memory: (count, size) =>
      `of motors to upload each frame: ${count} × 8 float32 × 4 bytes. ` +
      `The same transforms as 4×4 matrices take ${size}.`,
    copied: 'Copied. Paste it in your terminal.',
    selected: 'Selected. Press Ctrl+C or ⌘C to copy.',
  },
  es: {
    readout: (deg, adv) => `Gira ${deg}° alrededor del eje y avanza ${adv} a lo largo de él.`,
    noWebGL: 'El tornillo en vivo necesita WebGL.',
    facts: {
      motor: 'Compone, invierte e interpola con 8 números. Una matriz 4×4 necesita 16.',
      screw: 'Cualquier motor devuelve su tornillo: el eje, el ángulo y el avance.',
      geometry:
        'Une y corta puntos, rectas y planos en cualquier combinación, sin casos especiales.',
      shaders: 'GLSL y WGSL, en f32 y f16, probados en una GPU real.',
      three: 'Cada instancia ocupa 32 bytes en vez de los 64 de una matriz.',
    },
    memory: (count, size) =>
      `de motores que subir en cada fotograma: ${count} × 8 float32 × 4 bytes. ` +
      `Las mismas transformaciones como matrices 4×4 ocupan ${size}.`,
    copied: 'Copiado. Pégalo en tu terminal.',
    selected: 'Seleccionado. Pulsa Ctrl+C o ⌘C para copiar.',
  },
}[LANG];

// ─── The live screw ─────────────────────────────────────────────────────────────────────────
// A part goes from pose A to pose B along the screw that joins them (motor.slerp). Its tip
// traces a helix around the screw axis; faint copies show it at equal steps of the motion.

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

function startScrew() {
  const canvas = document.getElementById('screw-canvas');
  const container = canvas.parentElement;
  const readout = document.getElementById('screw-readout');
  const INK = 0x232323;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  camera.position.set(8, 5.5, 12);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.target.set(0, 1.5, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6fbf93, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(4, 9, 6);
  scene.add(sun);

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole motion in view on a tall, narrow stage.
    camera.position.setLength(w / h < 0.9 ? 19 : 15);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(container);
  resize();

  let visible = true;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  }).observe(container);

  // The part: a block with a nose, so its heading reads at a glance. Its tip is at TIP.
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
  scene.add(part);
  const STROBES = 7;
  const strobeMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.8,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const strobes = Array.from({ length: STROBES }, () => {
    const s = makePart(strobeMaterial);
    scene.add(s);
    return s;
  });

  const helixMaterial = new THREE.MeshBasicMaterial({ color: INK });
  let helix = null;
  const axisLine = new THREE.Line(
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(6), 3),
    ),
    new THREE.LineDashedMaterial({ color: INK, dashSize: 0.35, gapSize: 0.25 }),
  );
  axisLine.frustumCulled = false;
  scene.add(axisLine);

  const A = motor.create();
  const B = motor.create();
  const M = motor.create();
  const delta = motor.create();
  const tmp = motor.create();
  const axis = line.create();
  const params = [0, 0];
  const out = [0, 0, 0];
  const quat = [0, 0, 0, 1];
  const pos = [0, 0, 0];

  const random = rng(1830);
  const between = (lo, hi) => lo + (hi - lo) * random();
  const randomAxis = () => {
    const v = new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1));
    return v.lengthSq() < 1e-3 ? [0, 1, 0] : v.normalize().toArray();
  };

  /** Turn `angle` about `axisDir` (through the origin), then translate by `v`. */
  function pose(outMotor, axisDir, angle, v) {
    motor.fromAxisAngle(tmp, axisDir, angle);
    motor.fromTranslation(outMotor, v);
    return motor.mul(outMotor, outMotor, tmp);
  }

  /** Place a three.js object at a motor's pose. */
  function place(object, m) {
    motor.toRotationTranslation(quat, pos, m);
    object.quaternion.fromArray(quat);
    object.position.fromArray(pos);
  }

  function newMotion() {
    pose(A, randomAxis(), between(-0.6, 0.6), [
      between(-3, -2),
      between(0, 1.5),
      between(-1.5, 1.5),
    ]);
    pose(B, randomAxis(), between(2.2, 3), [between(2, 3), between(1.5, 3.5), between(-1.5, 1.5)]);

    // The tip's path along the screw.
    const points = [];
    for (let i = 0; i <= 160; i++) {
      motor.sandwichVec3(out, motor.slerp(M, A, B, i / 160), TIP);
      points.push(new THREE.Vector3(...out));
    }
    if (helix) {
      helix.geometry.dispose();
      scene.remove(helix);
    }
    helix = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 240, 0.045, 8, false),
      helixMaterial,
    );
    scene.add(helix);

    strobes.forEach((s, i) => {
      place(s, motor.slerp(M, A, B, i / (STROBES - 1)));
    });

    // The screw that takes A to B: Δ = B·Ã (A is normalized, so Ã is its inverse).
    motor.mul(delta, B, motor.reverse(tmp, A));
    motor.getScrew(axis, params, delta);
    // A point on the axis: d × m, with |d| = 1.
    const [dx, dy, dz, mx, my, mz] = axis;
    const c = new THREE.Vector3(dy * mz - dz * my, dz * mx - dx * mz, dx * my - dy * mx);
    const d = new THREE.Vector3(dx, dy, dz);
    const at = axisLine.geometry.attributes.position;
    at.setXYZ(0, ...c.clone().addScaledVector(d, -16).toArray());
    at.setXYZ(1, ...c.clone().addScaledVector(d, 16).toArray());
    at.needsUpdate = true;
    axisLine.computeLineDistances();

    readout.textContent = TEXT.readout(
      dec((params[0] * 180) / Math.PI, 1),
      dec(Math.abs(params[1]), 2),
    );
  }

  let start = performance.now();
  document.getElementById('new-motion').addEventListener('click', () => {
    newMotion();
    start = performance.now();
    if (reduceMotion) frame(performance.now());
  });
  newMotion();

  // Ping-pong along the screw: 4 s each way, easing at the ends.
  function frame(now) {
    const phase = ((now - start) / 4000) % 2;
    const s = phase < 1 ? phase : 2 - phase;
    const t = reduceMotion ? 1 : (1 - Math.cos(Math.PI * s)) / 2;
    place(part, motor.slerp(M, A, B, t));
    controls.update();
    renderer.render(scene, camera);
  }

  if (reduceMotion) {
    controls.addEventListener('change', () => frame(performance.now()));
    frame(performance.now());
  } else {
    renderer.setAnimationLoop((now) => {
      if (visible && !document.hidden) frame(now);
    });
  }
}

try {
  startScrew();
} catch (error) {
  document.getElementById('screw-readout').textContent = TEXT.noWebGL;
  console.error(error);
}

// ─── What it moves ──────────────────────────────────────────────────────────────────────────

{
  const DISCS = {
    motor: '#a1ffcb',
    screw: '#e8e8e8',
    geometry: '#a1ffcb',
    shaders: '#e8e8e8',
    three: '#a1ffcb',
  };
  const buttons = [...document.querySelectorAll('.showcase-list button')];
  const panels = [...document.querySelectorAll('.code-card pre')];
  const fact = document.querySelector('[data-fact]');
  const disc = document.querySelector('.disc');

  function select(item) {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.item === item));
    for (const p of panels) {
      const on = p.dataset.panel === item;
      p.hidden = !on;
      p.classList.toggle('is-entering', on && !reduceMotion);
    }
    fact.textContent = TEXT.facts[item];
    disc.style.backgroundColor = DISCS[item];
  }
  for (const b of buttons) b.addEventListener('click', () => select(b.dataset.item));
}

// ─── Workshop plates: a slow crossfade ──────────────────────────────────────────────────────

{
  const plates = [...document.querySelectorAll('.plate')];
  let current = 0;
  if (!reduceMotion && plates.length > 1) {
    setInterval(() => {
      if (document.hidden) return;
      plates[current].classList.remove('is-on');
      current = (current + 1) % plates.length;
      plates[current].classList.add('is-on');
    }, 6000);
  }
}

// ─── How many objects move? ─────────────────────────────────────────────────────────────────

{
  const input = document.getElementById('count');
  const countOut = document.getElementById('count-out');
  const value = document.getElementById('figure-value');
  const unit = document.getElementById('figure-unit');
  const note = document.getElementById('figure-note');

  /** Bytes as decimal KB or MB, with up to three significant figures: "640 KB". */
  function size(bytes) {
    const [n, u] = bytes >= 1e6 ? [bytes / 1e6, 'MB'] : [bytes / 1e3, 'KB'];
    return `${sig(n)} ${u}`;
  }

  function update() {
    // 1,000 to 1,000,000 on a logarithmic scale, rounded to two significant figures.
    const raw = 10 ** (3 + (3 * Number(input.value)) / 1000);
    const count = Number(raw.toPrecision(2));
    const [n, u] = size(count * 32).split(' ');
    countOut.textContent = whole(count);
    value.textContent = n;
    unit.textContent = u;
    note.textContent = TEXT.memory(whole(count), size(count * 64));
  }
  input.addEventListener('input', update);
  update();
}

// ─── Install ────────────────────────────────────────────────────────────────────────────────

{
  const field = document.getElementById('command');
  const status = document.getElementById('copy-status');
  const form = document.getElementById('install');
  form.addEventListener('change', (event) => {
    field.value = event.target.value;
    status.textContent = '';
  });
  // The form never leaves the page: sending it copies the command.
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = TEXT.copied;
    } catch {
      field.select();
      status.textContent = TEXT.selected;
    }
  });
}

// ─── Entrances ──────────────────────────────────────────────────────────────────────────────

{
  for (const section of document.querySelectorAll('section, footer')) {
    section.querySelectorAll('[data-reveal]').forEach((el, i) => {
      el.style.setProperty('--delay', `${i * 80}ms`);
    });
  }
  document.querySelectorAll('.blocks span').forEach((el, i) => {
    el.style.setProperty('--i', i);
  });
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -10% 0px' },
  );
  document.querySelectorAll('[data-reveal], .blocks').forEach((el) => {
    observer.observe(el);
  });
}
