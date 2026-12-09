# Changelog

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
