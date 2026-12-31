// Lo que comparten las escenas de la demo: el idioma y el formato de los números, y el escenario
// de three.js (renderer, cámara y controles) con su aviso cuando no hay WebGL.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const LANG = document.documentElement.lang.startsWith('es') ? 'es' : 'en';
export const dec = (x, digits) => {
  const s = x.toFixed(digits).replace('-', '\u2212');
  return LANG === 'es' ? s.replace('.', ',') : s;
};
export const whole = (x) => {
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
export const sci = (x) => {
  if (x === 0) return '0';
  const e = Math.floor(Math.log10(x));
  const exponent = [...String(e)].map((c) => SUPERSCRIPT[c]).join('');
  return `${dec(x / 10 ** e, 1)} × 10${exponent}`;
};
export const size = (bytes) =>
  bytes < 1e6 ? `${whole(bytes / 1000)} KB` : `${dec(bytes / 1e6, 2)} MB`;

export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const NO_WEBGL = {
  en: 'This scene needs WebGL, which this browser does not offer.',
  es: 'Esta escena necesita WebGL, y este navegador no lo ofrece.',
}[LANG];

export const INK = 0x232323;
export const PAPER = 0xffffff;
export const ACCENT = 0xa1ffcb;

/** Renderer, cámara y controles sobre el `canvas`, ajustados al tamaño de su escenario. */
export function stage(canvas, cameraPosition, light) {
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
export function mount(canvasId, build) {
  const canvas = document.getElementById(canvasId);
  try {
    build(canvas);
  } catch (error) {
    console.error(error);
    const note = document.createElement('p');
    note.className = 'demo-stage-note';
    note.textContent = NO_WEBGL;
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
export const random = rng(2026);
export const between = (lo, hi) => lo + (hi - lo) * random();
export function randomAxis() {
  const v = new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1));
  return v.lengthSq() < 1e-3 ? [0, 1, 0] : v.normalize().toArray();
}
