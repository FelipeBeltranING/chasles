<h1><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/logo-dark.svg" /><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/logo.svg" width="44" height="44" align="top" alt="" /></picture> chasles</h1>

[![npm](https://img.shields.io/npm/v/chasles)](https://www.npmjs.com/package/chasles)
[![CI](https://github.com/FelipeBeltranING/chasles/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FelipeBeltranING/chasles/actions/workflows/ci.yml)
[![types: TypeScript](https://img.shields.io/npm/types/chasles)](https://www.npmjs.com/package/chasles)
[![minified size (gzip)](https://img.shields.io/bundlejs/size/chasles)](https://bundlejs.com/?q=chasles)
[![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)](package.json)
[![license: MIT](https://img.shields.io/npm/l/chasles)](LICENSE)

**3D projective geometric algebra (PGA) for the web.** Motors, points, lines and planes in
TypeScript, with GLSL/WGSL shaders and a three.js adapter. Think of it as the glMatrix of PGA.

_[Leer en español](README.es.md)_

<p align="center">
  <a href="https://felipebeltraning.github.io/chasles/demo/#skin-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/skinning.jpg" width="440" alt="Two striped tubes twisted 165° at the joint: the white one, skinned by blending matrices, pinches to 13 % of its thickness; the green one, skinned by blending motors, keeps 100 %" /></a>
  <br />
  <sub>Same bones, same weights. Blending matrices pinches a twisted joint; blending motors keeps it. <a href="https://felipebeltraning.github.io/chasles/demo/#skin-title">Live demo</a></sub>
</p>

The name comes from **Chasles' theorem**: every rigid motion is a screw motion, a rotation about
an axis combined with a slide along it. A **motor** stores exactly that in 8 numbers. A 4×4
matrix needs 16.

- **Zero runtime dependencies.** three.js is an optional peer dependency, used only by
  `chasles/three` and `chasles/tsl`.
- **glMatrix-style API.** Pure functions on `Float32Array` with an `out` parameter first. Nothing
  is allocated on the hot path, and it is tree-shakeable.
- **Same layout on CPU and GPU.** A motor uploads to a shader as two `vec4` without reordering.
- **Checked against references.** The formulas are written by hand from the PGA literature and
  tested with property-based tests (thousands of random cases) against
  [ganja.js](https://github.com/enkimute/ganja.js). The shaders and the three.js adapter are
  verified on a real GPU.

> **Status:** 0.1, the first release. The API may still change before 1.0.

## Website and demo

The website is at **[felipebeltraning.github.io/chasles](https://felipebeltraning.github.io/chasles/)**.

**[Try the demo in your browser](https://felipebeltraning.github.io/chasles/demo/)**. It shows
Chasles' theorem: a motor interpolates along the screw, compared with interpolating rotation and
position separately. It also shows a matrix and a motor drifting in Float32 over millions of steps,
a six-joint robot arm whose forward kinematics is a product of motors, skinning that blends motors
instead of matrices, and 20 000 instances moved by motors with three.js.

Why blending matrices pinches a twisted joint, and why motors don't, explained step by step:
[Why twisted joints pinch in skinning, and how blending motors fixes it](https://dev.to/felipebeltraning/why-twisted-joints-pinch-in-skinning-and-how-blending-motors-fixes-it-1opp) (DEV Community).

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://felipebeltraning.github.io/chasles/demo/#screw-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/screw.jpg" alt="A body moving between two poses along a screw, next to a path that interpolates rotation and position separately" /></a>
      <br />
      <sub><b>Every motion is a screw.</b> The motor follows the screw; separate interpolation takes another path.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://felipebeltraning.github.io/chasles/demo/#drift-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/drift.jpg" alt="Two boxes after millions of Float32 steps: the white one, a matrix, is sheared; the green one, a motor, is still a box" /></a>
      <br />
      <sub><b>Float32 drift.</b> After millions of steps the matrix shears the box; the motor keeps it rigid.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://felipebeltraning.github.io/chasles/demo/#arm-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/arm.jpg" alt="A six-joint robot arm whose pose is a product of motors, with the path of its tool" /></a>
      <br />
      <sub><b>A robot arm.</b> Forward kinematics as a product of six motors.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://felipebeltraning.github.io/chasles/demo/#swarm-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/swarm.jpg" alt="A cloud of 20 000 small green shapes, each moved by its own motor" /></a>
      <br />
      <sub><b>20 000 instances.</b> Each moved by its own motor in the vertex shader.</sub>
    </td>
  </tr>
</table>

The code is in [`site/`](site/), with the demo in [`site/demo/`](site/demo/) (its Spanish page is
[`site/es/demo/`](site/es/demo/)). Both load `chasles`
from npm, so any static server can run them locally:

```sh
python -m http.server 5180    # then open http://localhost:5180/site/
```

## Install

```sh
npm install chasles
npm install three @types/three # only if you use chasles/three
```

ESM only. Works in browsers, Node 22+ and bundlers.

## Quick start

```ts
import { motor, point } from 'chasles';

// 90° about the Y axis, then 2 units along X.
const R = motor.fromAxisAngle(motor.create(), [0, 1, 0], Math.PI / 2);
const T = motor.fromTranslation(motor.create(), [2, 0, 0]);
const M = motor.mul(motor.create(), T, R); // first R, then T (like matrices)

const p = point.fromValues(1, 0, 0, 1); // [x, y, z, w]
motor.sandwichPoint(point.create(), M, p); // → [2, 0, -1, 1]
motor.sandwichVec3([0, 0, 0], M, [1, 0, 0]); // → [2, 0, -1]

// Interpolate along the screw: constant speed, the same path as the real motion.
const half = motor.slerp(motor.create(), motor.create(), M, 0.5); // half applied twice = M

// To a 4×4 column-major matrix (WebGL, three.js, glMatrix).
const matrix = motor.toMat4(new Float32Array(16), M);
```

### Screws

```ts
import { line, motor, point } from 'chasles';

// Axis through (1, 0, 0) pointing along +Z: turn 90° and advance 3.
const axis = line.fromPointDirection(line.create(), point.fromValues(1, 0, 0, 1), [0, 0, 1]);
const S = motor.fromScrew(motor.create(), axis, Math.PI / 2, 3);
motor.sandwichVec3([0, 0, 0], S, [0, 0, 0]); // → [1, -1, 3]

// And back: axis, angle and distance of any motor.
const params = [0, 0];
motor.getScrew(line.create(), params, S); // params → [π/2, 3]
```

### Points, lines and planes

Joining and intersecting work the same way for any combination, with no special cases.

```ts
import { line, plane, point } from 'chasles';

const a = point.fromVec3(point.create(), [0, 0, 0]);
const b = point.fromVec3(point.create(), [1, 0, 0]);
const c = point.fromVec3(point.create(), [0, 1, 0]);

const ground = plane.join(plane.create(), a, b, c); // z = 0, normal +Z
const ray = line.join(
  line.create(),
  point.fromVec3(point.create(), [3, 4, 5]),
  point.fromVec3(point.create(), [3, 4, -5]),
);
const hit = point.meetLinePlane(point.create(), ray, ground);
point.toVec3([0, 0, 0], hit); // → [3, 4, 0]

plane.signedDistance(ground, point.fromVec3(point.create(), [0, 0, 2])); // → 2
```

## Modules

| Import          | What it does                                                                                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `motor`         | Rigid motions (8 floats): compose, invert, normalize, `exp`/`log`, `slerp`/`nlerp`/`sqrt`, screws, take one point, line or plane to another, apply to points, lines and planes, to and from matrices and quaternions |
| `rotor`         | Rotations about axes through the origin (4 floats). A cheaper motor                                                                                                                                                  |
| `translator`    | Translations (3 floats). Composing two is an addition                                                                                                                                                                |
| `point`         | Points `[x, y, z, w]` (`w = 0` is a direction): intersect three planes or a line and a plane, project, measure distance                                                                                              |
| `line`          | Lines in Plücker coordinates (6 floats): join two points, intersect two planes, distance, angle                                                                                                                      |
| `plane`         | Planes `[a, b, c, d]` with `ax + by + cz + d = 0`: through three points or a line and a point, signed distance                                                                                                       |
| `chasles/glsl`  | `motorGLSL`: the motor in GLSL for WebGL (`chs_applyPoint`, `chs_mul`, `chs_toMat4`…)                                                                                                                                |
| `chasles/wgsl`  | `motorWGSL` and `motorWGSLf16`: the same for WebGPU, in f32 and f16                                                                                                                                                  |
| `chasles/three` | three.js adapter: `Object3D` and `Matrix4` ⇄ motor, and instancing with 8 floats per instance instead of 16                                                                                                          |
| `chasles/tsl`   | The motor in TSL, for the `WebGPURenderer` of three.js (0.185 or later)                                                                                                                                              |

The [guide](https://felipebeltraning.github.io/chasles/docs/) and the
[API reference](https://felipebeltraning.github.io/chasles/docs/api/), with every function, are on
the website. The design specification, with the derivations, is in [docs/API.md](docs/API.md)
(in Spanish).

## On the GPU

```glsl
// three.js ShaderMaterial (position, viewMatrix and projectionMatrix come from three.js).
// Paste motorGLSL before main().
uniform vec4 uMotorR; // the motor's first 4 numbers
uniform vec4 uMotorD; // the last 4
void main() {
  vec3 p = chs_applyPoint(uMotorR, uMotorD, position);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
```

```wgsl
// WebGPU: motorWGSL defines `struct Motor { r: vec4f, d: vec4f }`.
let p = chs_apply_point(motors[i], position);
```

Motors can also be built inside the shader with `chs_fromAxisAngle`, `chs_fromTranslation` and
`chs_fromRotationTranslation` (`chs_from_*` in WGSL), the same as their `motor.from*` counterparts.

## With three.js

```ts
import * as THREE from 'three';
import { motor } from 'chasles';
import { applyMotorToObject3D, createMotorInstances, patchMaterialForMotors } from 'chasles/three';

// Move one object: sets its position and quaternion (scale is untouched).
applyMotorToObject3D(object, M);

// Thousands of instances, each moved by its own motor (32 bytes instead of 64).
const count = 10000;
const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
const instances = createMotorInstances(geometry, count);
const swarm = new THREE.InstancedMesh(
  geometry,
  patchMaterialForMotors(new THREE.MeshStandardMaterial()),
  count,
);
swarm.frustumCulled = false; // three.js cannot see where the motors put the instances

const m = motor.create();
for (let i = 0; i < count; i++) {
  motor.fromAxisAngle(m, [0, 1, 0], i * 0.01);
  instances.motors.set(m, i * 8);
}
instances.update();
```

Shadows: also patch the `customDepthMaterial`.

`WebGPURenderer` ignores that patch: there, use `patchNodeMaterialForMotors` from `chasles/tsl`
(three.js 0.185 or later). The rest is the same, and shadows need nothing else. See
[With three.js](https://felipebeltraning.github.io/chasles/docs/#three) in the guide.

## Performance and precision

Full numbers and methodology: [docs/BENCHMARKS.md](docs/BENCHMARKS.md). In short:

- **CPU:** on par with glMatrix for most operations. Inverting is cheaper than `mat4.invert`.
  Applying a motor to a point costs more than `vec3.transformMat4`, because it also accepts
  motors that are not normalized and never deforms the result.
- **GPU:** half the memory of a `mat4`. Up to 30 % faster when memory is the bottleneck, and
  about 2.5 times faster when each thread reads many transforms, as in skinning. Classic
  instancing is a tie.
- **Precision:** after a million chained Float32 motions, the position error is 4 to 40 times
  smaller than with a `mat4`, and a motor can never shear or scale the object.

## Conventions

- Right-handed, positive angle by the right-hand rule, like three.js and glMatrix.
- `mul(out, a, b)` applies `b` first and then `a`, like matrices.
- Matrices are column-major `Float32Array(16)`. Quaternions are `[x, y, z, w]`.
- Klein / bivector.net basis: a point is literally `[x, y, z, w]` and a plane `[a, b, c, d]`.
- `M` and `-M` are the same motion.

## Development

```sh
npm install
npm run check      # types, lint, tests and build
npm run bench      # CPU and precision benchmarks
```

The GPU tests (`tests/gpu/`) and the GPU benchmark (`bench/gpu.html`) run in a browser: serve the
repository root and open them. See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Related project

chasles grew out of **[pga-3d-visualizer](https://felipebeltraning.github.io/pga-3d-visualizer/)**
([code](https://github.com/FelipeBeltranING/pga-3d-visualizer)), an educational website by
Martin Pineda and David Beltrán. It explains PGA with an interactive
story, rotates and translates 3D models with motors on the GPU, benchmarks thousands of figures,
and compares PGA with matrices in experiments. The visualizer is where to _see_ and _learn_ PGA;
chasles is the library to _use_ it in your own projects.

## References

- C. Gunn and S. De Keninck, _3D PGA Cheat Sheet_, SIGGRAPH 2019 course.
- L. Dorst and S. De Keninck, _A Guided Tour to the Plane-Based Geometric Algebra PGA_, 2022.
- [bivector.net](https://bivector.net), [Klein](https://www.jeremyong.com/klein/) and
  [ganja.js](https://github.com/enkimute/ganja.js) (used only as the test oracle).

## License

[MIT](LICENSE) © 2026 Felipe Beltrán
