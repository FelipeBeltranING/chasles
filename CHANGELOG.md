# Changelog

## 0.2.0 (2026-12-24)

- New module `chasles/tsl`, for the `WebGPURenderer` of three.js (0.185 or later), which ignores
  `patchMaterialForMotors`. `patchNodeMaterialForMotors` makes a material move each instance by its
  motor, with shadows included, and `motorApplyPoint` and `motorApplyDirection` are the same
  arithmetic as TSL nodes. The GPU tests compare it with `instanceMatrix` pixel by pixel, in WebGPU
  and in the WebGL2 fallback.
- `motor.betweenPoints`, `motor.betweenLines` and `motor.betweenPlanes`: the simplest
  motor that takes one element onto another, orientation included. The inputs need not be
  normalized, and opposite orientations, where there is no single answer, still give a valid motor.

## 0.1.3 (2026-12-11)

- `chasles/glsl` and `chasles/wgsl` can build motors inside the shader: `chs_fromAxisAngle`,
  `chs_fromTranslation` and `chs_fromRotationTranslation` (`chs_from_axis_angle`,
  `chs_from_translation` and `chs_from_rotation_translation` in WGSL, also in f16). Each does the
  same arithmetic as its `motor.from*` counterpart; the GPU tests compare them on 1000 cases.
- `three` is now accepted from 0.150 (it was 0.187). The adapter draws the same pixels as
  `instanceMatrix` with 0.150, 0.160, 0.174 and 0.187, and CI builds the library and runs the
  `chasles/three` tests against 0.150 too.
- New demo scene: skinning a twisting tube with two bones. Blending matrices pinches the joint
  (cos(θ/2) of its thickness at a twist θ); blending motors with `motor.nlerp` keeps every vertex
  rigid, as dual quaternion skinning does.
- README (English and Spanish): an image of the skinning scene at the top and a gallery of the
  other four scenes, each linking to it in the demo. The images are in `docs/media/` and are not
  part of the npm package.

## 0.1.2 (2026-12-10)

- `applyMotorToObject3D` (`chasles/three`) accepts motors that are not normalized. It used to hand
  three.js the quaternion as it was, and three.js assumes length 1, so a motor that had drifted
  drew the object scaled and sheared. Now the quaternion is normalized and the object moves the
  way the motor's sandwich moves points.
- The doc comments of every export are now in English, so editors show them in English.
- The website has documentation in English and Spanish: a guide at
  <https://felipebeltraning.github.io/chasles/docs/> and an API reference generated from the code.
- `chasles/three` warns in English when a material is not a mesh material, and the comments inside
  `motorGLSL` and `motorWGSL` are in English.
- The demo is in English at <https://felipebeltraning.github.io/chasles/demo/> and in Spanish at
  `/es/demo/`, with the design of the rest of the website.
- New demo scene: a six-joint robot arm whose forward kinematics is a product of motors, with its
  joint axes moved by `motor.sandwichLine`.
- New demo scene: the same small turn repeated millions of times in Float32, accumulated in a 4×4
  matrix and in a motor. The matrix scales and shears the box; the motor keeps it rigid, and
  `motor.normalize` resets its numbers without changing the motion.
- Every page of the website carries a Content Security Policy, and the pages that load chasles and
  three.js from jsDelivr check each module against a pinned hash (subresource integrity), so the
  browser refuses a file changed on the CDN.

## 0.1.1 (2026-12-09)

- The package homepage on npm now points to the demo,
  <https://felipebeltraning.github.io/chasles/>.
- Releases are published from GitHub Actions with npm trusted publishing, so each version carries
  provenance.

## 0.1.0 (2026-12-09)

First release.

- `motor`: rigid motions in 8 floats. Composition, inverse, normalization, `exp`/`log`,
  `slerp`, `nlerp` and `sqrt`, screws (`fromScrew`/`getScrew`), sandwich products on points,
  lines and planes, and conversions to and from matrices (`toMat4`, `toMat3x4`, `fromMat4`) and
  quaternions.
- `rotor` (4 floats) and `translator` (3 floats), the cheap special cases.
- `point`, `line` and `plane`: join, meet, projections and distances.
- `chasles/glsl` and `chasles/wgsl` (f32 and f16): the motor in shaders, verified on a GPU.
- `chasles/three`: `Object3D`/`Matrix4` ⇄ motor and instancing with 8 floats per instance.
