// La escena del tornillo: una pieza entre dos posiciones, por su tornillo y por el camino de
// interpolar el giro y la posición por separado. La usan la demo y la página del teorema de
// Chasles; cada una pone los elementos con estos id: screw-canvas, screw-readout, t, play y random.
import { line, motor } from 'chasles';
import { applyMotorToObject3D } from 'chasles/three';
import * as THREE from 'three';
import {
  between,
  dec,
  INK,
  LANG,
  mount,
  PAPER,
  randomAxis,
  reducedMotion,
  sci,
  stage,
} from './common.js';

const TEXT = {
  en: {
    pause: 'Pause',
    play: 'Play',
    screw: (angle, advance, gap) =>
      `Turns ${dec(angle, 1)}° about the axis and advances ${dec(advance, 2)} along it.\n` +
      `Distance between where the two paths end: ${gap}.`,
  },
  es: {
    pause: 'Pausa',
    play: 'Reproducir',
    screw: (angle, advance, gap) =>
      `Gira ${dec(angle, 1)}° alrededor del eje y avanza ${dec(advance, 2)} a lo largo de él.\n` +
      `Distancia entre los finales de los dos caminos: ${gap}.`,
  },
}[LANG];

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
  let playing = !reducedMotion;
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
