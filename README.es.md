<h1><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/logo-dark.svg" /><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/logo.svg" width="44" height="44" align="top" alt="" /></picture> chasles</h1>

[![npm](https://img.shields.io/npm/v/chasles)](https://www.npmjs.com/package/chasles)
[![CI](https://github.com/FelipeBeltranING/chasles/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FelipeBeltranING/chasles/actions/workflows/ci.yml)
[![types: TypeScript](https://img.shields.io/npm/types/chasles)](https://www.npmjs.com/package/chasles)
[![minified size (gzip)](https://img.shields.io/bundlejs/size/chasles)](https://bundlejs.com/?q=chasles)
[![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)](package.json)
[![license: MIT](https://img.shields.io/npm/l/chasles)](LICENSE)

**Álgebra geométrica proyectiva 3D (PGA) para la web.** Motores, puntos, rectas y planos en
TypeScript, con shaders GLSL/WGSL y un adaptador para three.js. Es como glMatrix, pero para la
PGA.

_[Read in English](README.md)_

<p align="center">
  <a href="https://felipebeltraning.github.io/chasles/demo/#skin-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/skinning.jpg" width="440" alt="Dos tubos con franjas girados 165° en la articulación: el blanco, con mezcla de matrices, se estrecha al 13 % de su grosor; el verde, con mezcla de motores, conserva el 100 %" /></a>
  <br />
  <sub>Mismos huesos, mismos pesos. Mezclar matrices estrecha una articulación girada; mezclar motores la conserva. <a href="https://felipebeltraning.github.io/chasles/demo/#skin-title">Demo en vivo</a></sub>
</p>

El nombre viene del **teorema de Chasles**: todo movimiento rígido es un movimiento de tornillo,
un giro alrededor de un eje combinado con un avance a lo largo de él. Un **motor** guarda
exactamente eso en 8 números. Una matriz 4×4 necesita 16.

- **Sin dependencias en tiempo de ejecución.** three.js es una dependencia _peer_ opcional que
  solo usan `chasles/three` y `chasles/tsl`.
- **API al estilo de glMatrix.** Funciones puras sobre `Float32Array` con el parámetro de salida
  `out` primero. No reserva memoria en el camino rápido, y el empaquetador puede quitar lo que
  no uses.
- **El mismo formato en CPU y GPU.** Un motor se sube a un shader tal cual, como dos `vec4`.
- **Comprobada contra las referencias.** Las fórmulas están escritas a mano a partir de la
  literatura de PGA y se prueban con tests de propiedades (miles de casos al azar) contra
  [ganja.js](https://github.com/enkimute/ganja.js). Los shaders y el adaptador de three.js están
  verificados en una GPU real.

> **Estado:** 0.1, la primera versión. La API todavía puede cambiar antes de la 1.0.

## Sitio web y demo

El sitio web está en **[felipebeltraning.github.io/chasles/es](https://felipebeltraning.github.io/chasles/es/)**.

**[Prueba la demo en el navegador](https://felipebeltraning.github.io/chasles/es/demo/).** Muestra el teorema
de Chasles: un motor interpola por el tornillo, comparado con interpolar el giro y la posición por
separado. También muestra la deriva de una matriz y de un motor en Float32 durante millones de
pasos, un brazo robótico de seis articulaciones cuya cinemática directa es un producto de motores,
skinning que mezcla motores en vez de matrices, y 20 000 instancias movidas por motores con
three.js.

Por qué mezclar matrices estrecha una articulación torcida, y por qué los motores no, explicado paso
a paso: [Why twisted joints pinch in skinning, and how blending motors fixes it](https://dev.to/felipebeltraning/why-twisted-joints-pinch-in-skinning-and-how-blending-motors-fixes-it-1opp) (DEV
Community, en inglés).

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://felipebeltraning.github.io/chasles/demo/#screw-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/screw.jpg" alt="Un cuerpo que pasa de una pose a otra siguiendo un tornillo, junto a un camino que interpola por separado la rotación y la posición" /></a>
      <br />
      <sub><b>Todo movimiento es un tornillo.</b> El motor sigue el tornillo; interpolar por separado toma otro camino.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://felipebeltraning.github.io/chasles/demo/#drift-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/drift.jpg" alt="Dos cajas tras millones de pasos en Float32: la blanca, con una matriz, está deformada; la verde, con un motor, sigue siendo una caja" /></a>
      <br />
      <sub><b>Deriva en Float32.</b> Tras millones de pasos la matriz deforma la caja; el motor la mantiene rígida.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://felipebeltraning.github.io/chasles/demo/#arm-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/arm.jpg" alt="Un brazo robótico de seis articulaciones cuya pose es un producto de motores, con la trayectoria de su herramienta" /></a>
      <br />
      <sub><b>Un brazo robótico.</b> Cinemática directa como producto de seis motores.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://felipebeltraning.github.io/chasles/demo/#swarm-title"><img src="https://raw.githubusercontent.com/FelipeBeltranING/chasles/main/docs/media/swarm.jpg" alt="Una nube de 20 000 pequeñas formas verdes, cada una movida por su propio motor" /></a>
      <br />
      <sub><b>20 000 instancias.</b> Cada una movida por su propio motor en el shader de vértices.</sub>
    </td>
  </tr>
</table>

El código está en [`site/`](site/), con la demo en [`site/demo/`](site/demo/) (la página en español
está en [`site/es/demo/`](site/es/demo/)). Los dos cargan
`chasles` desde npm, así que para verlos en local basta con cualquier servidor estático:

```sh
python -m http.server 5180    # y abrir http://localhost:5180/site/
```

## Instalación

```sh
npm install chasles
npm install three @types/three # solo si usas chasles/three
```

Solo ESM. Funciona en navegadores, en Node 22 o posterior y con empaquetadores.

## Primeros pasos

```ts
import { motor, point } from 'chasles';

// 90° alrededor del eje Y y luego 2 unidades en X.
const R = motor.fromAxisAngle(motor.create(), [0, 1, 0], Math.PI / 2);
const T = motor.fromTranslation(motor.create(), [2, 0, 0]);
const M = motor.mul(motor.create(), T, R); // primero R, luego T (como las matrices)

const p = point.fromValues(1, 0, 0, 1); // [x, y, z, w]
motor.sandwichPoint(point.create(), M, p); // → [2, 0, -1, 1]
motor.sandwichVec3([0, 0, 0], M, [1, 0, 0]); // → [2, 0, -1]

// Interpolar a lo largo del tornillo: velocidad constante y el mismo camino que el movimiento.
const half = motor.slerp(motor.create(), motor.create(), M, 0.5); // half aplicado dos veces = M

// A matriz 4×4 por columnas (WebGL, three.js, glMatrix).
const matrix = motor.toMat4(new Float32Array(16), M);
```

### Tornillos

```ts
import { line, motor, point } from 'chasles';

// Eje por (1, 0, 0) en dirección +Z: girar 90° y avanzar 3.
const axis = line.fromPointDirection(line.create(), point.fromValues(1, 0, 0, 1), [0, 0, 1]);
const S = motor.fromScrew(motor.create(), axis, Math.PI / 2, 3);
motor.sandwichVec3([0, 0, 0], S, [0, 0, 0]); // → [1, -1, 3]

// Y al revés: el eje, el ángulo y la distancia de cualquier motor.
const params = [0, 0];
motor.getScrew(line.create(), params, S); // params → [π/2, 3]
```

### Puntos, rectas y planos

Unir e intersecar funciona igual para cualquier combinación, sin casos especiales.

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

## Módulos

| Import          | Qué hace                                                                                                                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `motor`         | Movimientos rígidos (8 floats): componer, invertir, normalizar, `exp`/`log`, `slerp`/`nlerp`/`sqrt`, tornillos, llevar un punto, recta o plano a otro, aplicarlos a puntos, rectas y planos, y pasar de y a matrices y cuaterniones |
| `rotor`         | Giros alrededor de ejes por el origen (4 floats). Un motor más barato                                                                                                                                                               |
| `translator`    | Traslaciones (3 floats). Componer dos es una suma                                                                                                                                                                                   |
| `point`         | Puntos `[x, y, z, w]` (con `w = 0` es una dirección): intersecar tres planos o una recta y un plano, proyectar, medir distancias                                                                                                    |
| `line`          | Rectas en coordenadas de Plücker (6 floats): unir dos puntos, intersecar dos planos, distancia, ángulo                                                                                                                              |
| `plane`         | Planos `[a, b, c, d]` con `ax + by + cz + d = 0`: por tres puntos o por una recta y un punto, distancia con signo                                                                                                                   |
| `chasles/glsl`  | `motorGLSL`: el motor en GLSL para WebGL (`chs_applyPoint`, `chs_mul`, `chs_toMat4`…)                                                                                                                                               |
| `chasles/wgsl`  | `motorWGSL` y `motorWGSLf16`: lo mismo para WebGPU, en f32 y f16                                                                                                                                                                    |
| `chasles/three` | Adaptador para three.js: `Object3D` y `Matrix4` ⇄ motor, e _instancing_ con 8 floats por instancia en vez de 16                                                                                                                     |
| `chasles/tsl`   | El motor en TSL, para el `WebGPURenderer` de three.js (0.185 o posterior)                                                                                                                                                           |

La [guía](https://felipebeltraning.github.io/chasles/es/docs/) y la
[referencia de la API](https://felipebeltraning.github.io/chasles/es/docs/api/), con todas las
funciones, están en el sitio web. La especificación del diseño, con las deducciones, está en
[docs/API.md](docs/API.md).

## En la GPU

```glsl
// ShaderMaterial de three.js (position, viewMatrix y projectionMatrix los pone three.js).
// Pega motorGLSL antes de main().
uniform vec4 uMotorR; // los 4 primeros números del motor
uniform vec4 uMotorD; // los 4 últimos
void main() {
  vec3 p = chs_applyPoint(uMotorR, uMotorD, position);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
```

```wgsl
// WebGPU: motorWGSL define `struct Motor { r: vec4f, d: vec4f }`.
let p = chs_apply_point(motors[i], position);
```

Los motores también se pueden construir dentro del shader con `chs_fromAxisAngle`,
`chs_fromTranslation` y `chs_fromRotationTranslation` (en WGSL, `chs_from_*`), igual que sus
equivalentes `motor.from*`.

## Con three.js

```ts
import * as THREE from 'three';
import { motor } from 'chasles';
import { applyMotorToObject3D, createMotorInstances, patchMaterialForMotors } from 'chasles/three';

// Mover un objeto: escribe su position y su quaternion (no toca la escala).
applyMotorToObject3D(object, M);

// Miles de instancias, cada una movida por su motor (32 bytes en vez de 64).
const count = 10000;
const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
const instances = createMotorInstances(geometry, count);
const swarm = new THREE.InstancedMesh(
  geometry,
  patchMaterialForMotors(new THREE.MeshStandardMaterial()),
  count,
);
swarm.frustumCulled = false; // three.js no sabe dónde ponen los motores a las instancias

const m = motor.create();
for (let i = 0; i < count; i++) {
  motor.fromAxisAngle(m, [0, 1, 0], i * 0.01);
  instances.motors.set(m, i * 8);
}
instances.update();
```

Sombras: hay que parchear también el `customDepthMaterial`.

`WebGPURenderer` ignora ese parche: con él, usa `patchNodeMaterialForMotors` de `chasles/tsl`
(three.js 0.185 o posterior). Lo demás es igual, y las sombras no necesitan nada más. Ver
[Con three.js](https://felipebeltraning.github.io/chasles/es/docs/#three) en la guía.

## Rendimiento y precisión

Números completos y método: [docs/BENCHMARKS.md](docs/BENCHMARKS.md). En resumen:

- **CPU:** a la par que glMatrix en la mayoría de operaciones. Invertir es más barato que
  `mat4.invert`. Aplicar un motor a un punto cuesta más que `vec3.transformMat4`, porque también
  acepta motores sin normalizar y nunca deforma el resultado.
- **GPU:** la mitad de memoria que una `mat4`. Hasta un 30 % más rápido cuando limita la
  memoria, y unas 2,5 veces más rápido cuando cada hilo lee muchas transformaciones, como en el
  skinning. En el _instancing_ clásico empatan.
- **Precisión:** después de encadenar un millón de movimientos en Float32, el error de posición
  es de 4 a 40 veces menor que con una `mat4`, y un motor nunca puede estirar ni torcer el
  objeto.

## Convenciones

- Mano derecha: ángulo positivo según la regla de la mano derecha, como three.js y glMatrix.
- `mul(out, a, b)` aplica primero `b` y luego `a`, como las matrices.
- Matrices `Float32Array(16)` por columnas. Cuaterniones `[x, y, z, w]`.
- Base de Klein / bivector.net: un punto es literalmente `[x, y, z, w]` y un plano `[a, b, c, d]`.
- `M` y `-M` son el mismo movimiento.

## Desarrollo

```sh
npm install
npm run check      # tipos, lint, tests y build
npm run bench      # mediciones de CPU y de precisión
```

Los tests de GPU (`tests/gpu/`) y las mediciones de GPU (`bench/gpu.html`) se ejecutan en el
navegador: sirve la raíz del repositorio y ábrelos. Antes de abrir un pull request, lee
[CONTRIBUTING.es.md](CONTRIBUTING.es.md).

## Proyecto relacionado

chasles nació del **[pga-3d-visualizer](https://felipebeltraning.github.io/pga-3d-visualizer/)**
([código](https://github.com/FelipeBeltranING/pga-3d-visualizer)), un sitio web educativo de
Martin Pineda y David Beltrán. Explica la PGA con una historia
interactiva, gira y traslada modelos 3D con motores en la GPU, mide el rendimiento con miles de
figuras y compara la PGA con las matrices en varios experimentos. El visualizador sirve para _ver_
y _aprender_ la PGA; chasles, para _usarla_ en tus propios proyectos.

## Referencias

- C. Gunn y S. De Keninck, _3D PGA Cheat Sheet_, curso de SIGGRAPH 2019.
- L. Dorst y S. De Keninck, _A Guided Tour to the Plane-Based Geometric Algebra PGA_, 2022.
- [bivector.net](https://bivector.net), [Klein](https://www.jeremyong.com/klein/) y
  [ganja.js](https://github.com/enkimute/ganja.js) (solo como oráculo en los tests).

## Licencia

[MIT](LICENSE) © 2026 Felipe Beltrán
