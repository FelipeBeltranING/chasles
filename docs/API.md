# chasles: API pública (v0.1)

> **Estado:** implementada (v0.1 en desarrollo). Este documento empezó como borrador del diseño;
> las notas de cada sección recogen lo que se decidió y se verificó al implementarlo.

`chasles` es una librería de álgebra geométrica proyectiva 3D (PGA, Cl(3,0,1)) para la web,
en TypeScript, sin dependencias en tiempo de ejecución. El nombre viene del teorema de Chasles:
todo movimiento rígido es un movimiento helicoidal, que es exactamente lo que representa un motor.

## 1. Principios

1. **Cero dependencias en runtime.** `three` es una _peer dependency_ opcional y solo la usan `chasles/three` y `chasles/tsl`.
2. **Tipos especializados, no multivectores genéricos.** Cada objeto guarda solo los componentes
   que puede tener (un motor tiene 8, no 16).
3. **Estilo glMatrix:** funciones puras sobre `Float32Array`, con parámetro de salida `out` como
   primer argumento. No se crean objetos en las operaciones; solo `create`/`clone` reservan memoria.
   Todas las funciones devuelven `out` para poder encadenar.
4. **Fórmulas cerradas**, escritas a mano (Klein y g3 como referencia). ganja.js **solo** se usa en
   los tests, como oráculo.
5. **El mismo orden de componentes en CPU y GPU.** Un `Motor` se sube tal cual a un uniform o a un
   buffer de instancias (dos `vec4`), sin reordenar.
6. **Nunca lanza excepciones en el camino rápido.** Las entradas degeneradas dan un resultado
   documentado (ver §6) o propagan `NaN`.

## 2. Convenciones

| Convención      | Propuesta                                                                                 | Alternativa                                                           |
| --------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Base            | Estilo Klein / bivector.net: `e23, e31, e12` y `e032, e013, e021` **(decidido)**          | Orden lexicográfico de ganja.js: `e12, e13, e23` y `e012, e013, e023` |
| Métrica         | `e0² = 0`, `e1² = e2² = e3² = 1`                                                          | —                                                                     |
| Sentido de giro | Ángulo positivo = regla de la mano derecha (igual que three.js y glMatrix) **(decidido)** | Signo de Klein (por verificar con tests)                              |
| Composición     | `mul(out, a, b)` = aplicar primero `b` y luego `a` (como matrices y como glMatrix)        | Al revés (primero `a`)                                                |
| Matrices        | `Float32Array(16)` por columnas (como WebGL, three.js y glMatrix)                         | —                                                                     |
| Cuaterniones    | `[x, y, z, w]` (como three.js y glMatrix)                                                 | —                                                                     |

Con la base propuesta, un punto se guarda literalmente como `[x, y, z, w]` y un plano como
`[a, b, c, d]` de la ecuación `ax + by + cz + d = 0`. Además cada componente euclidiano del motor
queda emparejado con su dual ideal en la misma posición del segundo `vec4`
(`e23 ↔ e01`, `e31 ↔ e02`, `e12 ↔ e03`, `s ↔ e0123`).

## 3. Tipos y orden de componentes

Todos son `Float32Array` con una marca nominal en TypeScript, para que el compilador no deje
pasar un `Plane` donde se espera un `Point` aunque ambos midan 4. La marca no existe en runtime.

```ts
declare const kind: unique symbol;
type Tagged<K extends string> = Float32Array & { readonly [kind]: K };

export type Motor = Tagged<'Motor'>; // 8 floats
export type Rotor = Tagged<'Rotor'>; // 4 floats
export type Translator = Tagged<'Translator'>; // 3 floats
export type Point = Tagged<'Point'>; // 4 floats
export type Line = Tagged<'Line'>; // 6 floats (también sirve como bivector general)
export type Plane = Tagged<'Plane'>; // 4 floats

// Entradas de solo lectura (como ReadonlyVec3 de glMatrix)
export type ReadonlyMotor = Readonly<Motor>; // ídem ReadonlyRotor, ReadonlyPoint, ...

// Tipos "de fuera" (glMatrix, three.js .toArray(), arrays normales)
export type Vec3Like = ArrayLike<number>; // [x, y, z]
export type QuatLike = ArrayLike<number>; // [x, y, z, w]
export type Mat4Like = ArrayLike<number>; // 16, por columnas
export type OutArray = { [i: number]: number };
```

| Tipo         | Floats | Índice → componente                                       | Notas                                                                                                                            |
| ------------ | ------ | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `Motor`      | 8      | `0:s  1:e23  2:e31  3:e12 │ 4:e01  5:e02  6:e03  7:e0123` | Dos `vec4`: parte que rota (`r`) y parte ideal (`d`). Los 4 primeros son un `Rotor`.                                             |
| `Rotor`      | 4      | `0:s  1:e23  2:e31  3:e12`                                | Con la convención propuesta, cuaternión `q = (−e23, −e31, −e12, s)`.                                                             |
| `Translator` | 3      | `0:e01  1:e02  2:e03`                                     | El escalar vale 1 implícitamente. Trasladar por `t` da `[−tx/2, −ty/2, −tz/2]`.                                                  |
| `Point`      | 4      | `0:e032  1:e013  2:e021  3:e123`                          | `= [x, y, z, w]`. Con `w = 0` es un punto ideal (una dirección).                                                                 |
| `Line`       | 6      | `0:e23  1:e31  2:e12 │ 3:e01  4:e02  5:e03`               | Parte euclidiana (dirección) y parte ideal (momento = p × dirección, con p cualquier punto de la recta): coordenadas de Plücker. |
| `Plane`      | 4      | `0:e1  1:e2  2:e3  3:e0`                                  | `= [a, b, c, d]` con `ax + by + cz + d = 0`.                                                                                     |

¿Por qué `Translator` tiene 3 y no 4? Un traslador siempre puede escribirse con escalar 1;
guardar ese 1 no aporta nada y así componer dos trasladores es una suma. Si prefieres 4 por
simetría con `vec4`, se cambia.

## 4. Módulos y firmas

Cada tipo tiene su módulo con nombre en minúscula (`motor`, `rotor`, `translator`, `point`,
`line`, `plane`), como `vec3`/`quat`/`mat4` en glMatrix.

### 4.1 Comunes a todos los módulos

```ts
create(): T                                  // identidad / origen / valor neutro
clone(a: Readonly<T>): T
copy(out: T, a: Readonly<T>): T
fromValues(...componentes: number[]): T     // en el orden de la tabla de §3
set(out: T, ...componentes: number[]): T
equals(a: Readonly<T>, b: Readonly<T>, epsilon?: number): boolean   // tolerancia relativa
exactEquals(a: Readonly<T>, b: Readonly<T>): boolean
str(a: Readonly<T>): string                  // "Motor(s, e23, e31, e12 | e01, e02, e03, e0123)", con los números
```

### 4.2 `motor`

```ts
// Construcción
identity(out: Motor): Motor
fromAxisAngle(out: Motor, axis: Vec3Like, angle: number): Motor          // eje por el origen; axis unitario
fromTranslation(out: Motor, v: Vec3Like): Motor
fromRotationTranslation(out: Motor, q: QuatLike, v: Vec3Like): Motor     // primero rota, luego traslada
fromRotor(out: Motor, r: ReadonlyRotor): Motor
fromTranslator(out: Motor, t: ReadonlyTranslator): Motor
fromScrew(out: Motor, axis: ReadonlyLine, angle: number, distance: number): Motor  // movimiento helicoidal (Chasles)
fromMat4(out: Motor, m: Mat4Like): Motor                                  // asume matriz rígida (sin escala)

betweenPoints(out: Motor, a: ReadonlyPoint, b: ReadonlyPoint): Motor      // traslación
betweenLines(out: Motor, a: ReadonlyLine, b: ReadonlyLine): Motor         // tornillo sobre la perpendicular común
betweenPlanes(out: Motor, a: ReadonlyPlane, b: ReadonlyPlane): Motor      // giro sobre la recta de corte

// Álgebra
mul(out: Motor, a: ReadonlyMotor, b: ReadonlyMotor): Motor               // a ∘ b: primero b, luego a
reverse(out: Motor, a: ReadonlyMotor): Motor                             // M̃
invert(out: Motor, a: ReadonlyMotor): Motor                              // M⁻¹; igual a reverse si está normalizado
normalize(out: Motor, a: ReadonlyMotor): Motor                           // fórmula cerrada (norma como número dual)
isNormalized(a: ReadonlyMotor, epsilon?: number): boolean
sqrt(out: Motor, a: ReadonlyMotor): Motor                                // "medio camino" del motor
exp(out: Motor, b: ReadonlyLine): Motor                                  // bivector → motor
log(out: Line, a: ReadonlyMotor): Line                                   // motor → bivector (rama principal)
slerp(out: Motor, a: ReadonlyMotor, b: ReadonlyMotor, t: number): Motor  // interpolación helicoidal (ScLERP), camino corto
nlerp(out: Motor, a: ReadonlyMotor, b: ReadonlyMotor, t: number): Motor  // lineal + normalize: más barata, no es velocidad constante
getScrew(outAxis: Line, outParams: OutArray, a: ReadonlyMotor): Line     // outParams = [angle, distance]

// Producto sándwich M X M̃ (requiere M normalizado)
sandwichPoint(out: Point, m: ReadonlyMotor, p: ReadonlyPoint): Point
sandwichLine(out: Line, m: ReadonlyMotor, l: ReadonlyLine): Line       // x ↦ R·x + t: d' = R·d, m' = R·m + t × d'
sandwichPlane(out: Plane, m: ReadonlyMotor, p: ReadonlyPlane): Plane   // n' = R·n, δ' = δ − n'·t
sandwichVec3(out: OutArray, m: ReadonlyMotor, v: Vec3Like): OutArray     // atajo: punto euclidiano sin pasar por Point
sandwichDirection(out: OutArray, m: ReadonlyMotor, v: Vec3Like): OutArray // solo rota (direcciones y normales)

// Conversión
toMat4(out: OutArray, m: ReadonlyMotor): OutArray                        // 16, por columnas
toMat3x4(out: OutArray, m: ReadonlyMotor): OutArray                      // 12, por filas (para instancing)
toRotationTranslation(outQ: OutArray, outV: OutArray, m: ReadonlyMotor): void
getRotor(out: Rotor, m: ReadonlyMotor): Rotor
getTranslation(out: OutArray, m: ReadonlyMotor): OutArray
```

- `sqrt` es `normalize(1 + M)` (Cheat Sheet). Vale también para tornillos: si `M = exp(B)`,
  `1 + M` es `√M` por un número dual, y `normalize` quita justo ese factor. Da lo mismo que
  `slerp(identidad, M, 0.5)`, con la misma rama principal.
- `between*` da el motor `M` con `M a M̃ = b`, orientación incluida: la raíz cuadrada del cociente,
  `√(b a⁻¹) = normalize(1 + b a⁻¹)` (Roelfs y De Keninck, _Graded Symmetry Groups: Plane and
  Simple_). El Cheat Sheet escribe `ℓ̂₂ℓ̂₁` para rectas, sin la inversa: como `ℓ̂² = −1`, ese motor
  llega a `−ℓ₂`, y aquí se conserva el sentido. Hay infinitos motores que llevan `a` a `b` (se puede
  añadir cualquier deslizamiento o giro que deje `b` en su sitio): este es el más simple. El avance
  del tornillo lleva el signo del eje `dir a × dir b`. Se calcula como `normalize(|a||b| + …)`, así que `a` y `b` no tienen que
  estar normalizados. Son tres funciones y no una porque en ejecución un `Point` y un `Plane` son
  iguales: 4 floats.
- `fromMat4` obtiene el cuaternión por el método de Shepperd, como three.js y glMatrix, y es
  estable también cerca de 180°. Supone una matriz rígida (sin escala) y no lo comprueba.
- `toMat3x4` y `getTranslation` dividen entre `|r|²`: dan la matriz rígida y la traslación
  también con un motor sin normalizar.

### 4.3 `rotor` (rotaciones alrededor de rectas por el origen; versión barata de `motor`)

```ts
identity(out: Rotor): Rotor
fromAxisAngle(out: Rotor, axis: Vec3Like, angle: number): Rotor
fromQuat(out: Rotor, q: QuatLike): Rotor
toQuat(out: OutArray, r: ReadonlyRotor): OutArray
mul(out: Rotor, a: ReadonlyRotor, b: ReadonlyRotor): Rotor
reverse(out: Rotor, a: ReadonlyRotor): Rotor
normalize(out: Rotor, a: ReadonlyRotor): Rotor
exp(out: Rotor, b: ReadonlyLine): Rotor        // usa solo la parte euclidiana de b
log(out: Line, a: ReadonlyRotor): Line
slerp(out: Rotor, a: ReadonlyRotor, b: ReadonlyRotor, t: number): Rotor
sandwichPoint(out: Point, r: ReadonlyRotor, p: ReadonlyPoint): Point
sandwichLine(out: Line, r: ReadonlyRotor, l: ReadonlyLine): Line
sandwichPlane(out: Plane, r: ReadonlyRotor, p: ReadonlyPlane): Plane
sandwichVec3(out: OutArray, r: ReadonlyRotor, v: Vec3Like): OutArray
toMat4(out: OutArray, r: ReadonlyRotor): OutArray
```

- `create()` es la identidad `[1, 0, 0, 0]`. `mul(a, b)` gira primero con `b`, como `motor.mul`.
- Los sándwich del rotor son exactos también **sin normalizar**: `R X R̃ = |R|²·(X girado)`, el
  mismo punto, recta o plano. `sandwichVec3` divide entre `|R|²`.
- `slerp` es el de cuaterniones de siempre (como `quat.slerp` de glMatrix), con camino corto; da
  lo mismo que `motor.slerp` sobre `motor.fromRotor`.

### 4.4 `translator`

```ts
identity(out: Translator): Translator
fromTranslation(out: Translator, v: Vec3Like): Translator
getTranslation(out: OutArray, t: ReadonlyTranslator): OutArray
mul(out: Translator, a: ReadonlyTranslator, b: ReadonlyTranslator): Translator   // conmutativo: es una suma
invert(out: Translator, a: ReadonlyTranslator): Translator
lerp(out: Translator, a: ReadonlyTranslator, b: ReadonlyTranslator, t: number): Translator
sandwichPoint(out: Point, t: ReadonlyTranslator, p: ReadonlyPoint): Point
sandwichLine(out: Line, t: ReadonlyTranslator, l: ReadonlyLine): Line
sandwichPlane(out: Plane, t: ReadonlyTranslator, p: ReadonlyPlane): Plane
```

- `create()` es la identidad `[0, 0, 0]`. `fromValues` toma los números guardados (`−v/2`),
  no el vector: para trasladar por `v`, usa `fromTranslation`.
- Todo es exacto porque `e0i·e0j = 0`: `mul` es una suma, `invert` cambia el signo y `lerp` ya es
  la interpolación de `motor.slerp` para traslaciones.

### 4.5 `point`

Además de las comunes (§4.1; `create()` es el origen `[0, 0, 0, 1]`):

```ts
fromVec3(out: Point, v: Vec3Like): Point                 // w = 1
direction(out: Point, x: number, y: number, z: number): Point   // punto ideal, w = 0
toVec3(out: OutArray, p: ReadonlyPoint): OutArray        // divide por w; w = 0 → ±Infinity/NaN, sin lanzar
normalize(out: Point, p: ReadonlyPoint): Point           // divide por w para que w = 1 (como Klein)
isIdeal(p: ReadonlyPoint, epsilon?: number): boolean     // |w| <= epsilon · max(|x|, |y|, |z|)
meet(out: Point, a: ReadonlyPlane, b: ReadonlyPlane, c: ReadonlyPlane): Point   // a ∧ b ∧ c
meetLinePlane(out: Point, l: ReadonlyLine, p: ReadonlyPlane): Point             // l ∧ p
projectOntoPlane(out: Point, p: ReadonlyPoint, plane: ReadonlyPlane): Point     // p⁻¹ (p ⌋ P)
projectOntoLine(out: Point, p: ReadonlyPoint, l: ReadonlyLine): Point           // L⁻¹ (L ⌋ P)
distance(a: ReadonlyPoint, b: ReadonlyPoint): number     // ‖P̂₁ ∨ P̂₂‖
```

- Las fórmulas son las de la _3D PGA Cheat Sheet_ (Gunn y De Keninck, SIGGRAPH 2019) y de
  _A Guided Tour to the Plane-Based Geometric Algebra PGA_ (Dorst y De Keninck, 2022, §5.4). Los
  tests las comparan con ganja.js componente a componente, no solo salvo escala.
- `meet` y `meetLinePlane` devuelven el punto **sin normalizar** (el producto exterior tal cual):
  `w` puede ser negativo, y vale 0 si no hay corte finito (planos o recta paralelos).
- Las proyecciones no piden planos ni rectas normalizados y **conservan el peso `w`** del punto:
  proyectar un punto con `w = 1` da otro con `w = 1`.
- `distance` acepta puntos sin normalizar; con un punto ideal da `Infinity`.
- `equals` compara números, no puntos: `[2, 4, 6, 2]` y `[1, 2, 3, 1]` son el mismo punto pero
  no son `equals`.

### 4.6 `line`

Además de las comunes (§4.1; `create()` es el bivector nulo, neutro de `add`, no una recta):

```ts
join(out: Line, a: ReadonlyPoint, b: ReadonlyPoint): Line              // recta de a hacia b (= b ∨ a)
meet(out: Line, a: ReadonlyPlane, b: ReadonlyPlane): Line              // a ∧ b, dirección n_a × n_b
fromPointDirection(out: Line, p: ReadonlyPoint, dir: Vec3Like): Line   // [dir | p × dir]
axisX(out: Line): Line                                                 // ídem axisY, axisZ
normalize(out: Line, l: ReadonlyLine): Line                            // dirección unitaria
getDirection(out: OutArray, l: ReadonlyLine): OutArray
getMoment(out: OutArray, l: ReadonlyLine): OutArray
scale(out: Line, l: ReadonlyLine, s: number): Line                     // útil para exp: exp(scale(L, −θ/2))
add(out: Line, a: ReadonlyLine, b: ReadonlyLine): Line                 // suma de bivectores (tornillos generales)
distanceToPoint(l: ReadonlyLine, p: ReadonlyPoint): number             // ‖P̂ ∨ L̂‖
angle(a: ReadonlyLine, b: ReadonlyLine): number                        // entre direcciones, de 0 a π
```

- **Orientación de `join`:** el signo de `∨` es una convención, y con la nuestra `a ∨ b` apunta
  de `b` hacia `a`. Para que `join(a, b)` vaya de `a` hacia `b`, como espera cualquiera,
  calcula `b ∨ a` (los tests lo comparan con ganja.js). Así, girar alrededor de `join(a, b)`
  con un ángulo positivo sigue la regla de la mano derecha con el pulgar de `a` a `b`.
- `meet`, `join` y las demás construcciones no normalizan. Dos planos paralelos dan `d = 0`
  (una recta ideal).
- `angle` es el de la Cheat Sheet, `cos θ = −L̂₁·L̂₂`, con el signo `−` porque una recta
  normalizada cumple `L̂² = −1`.

### 4.7 `plane`

Además de las comunes (§4.1; `create()` es el vector nulo, no un plano):

```ts
fromNormalAndPoint(out: Plane, n: Vec3Like, p: Vec3Like): Plane       // [n, −n·p]
join(out: Plane, a: ReadonlyPoint, b: ReadonlyPoint, c: ReadonlyPoint): Plane   // normal por la regla de la mano derecha
joinLinePoint(out: Plane, l: ReadonlyLine, p: ReadonlyPoint): Plane   // l ∨ P
normalize(out: Plane, p: ReadonlyPlane): Plane                         // normal unitaria
flip(out: Plane, p: ReadonlyPlane): Plane
getNormal(out: OutArray, p: ReadonlyPlane): OutArray
signedDistance(p: ReadonlyPlane, pt: ReadonlyPoint): number            // P̂ ∨ p̂, positiva hacia la normal
```

- **Orientación de `join`:** si ves `a → b → c` en sentido antihorario, la normal apunta hacia
  ti: con `w = 1`, `n = (b − a) × (c − a)`, como `Plane.setFromCoplanarPoints` de three.js. Es
  `joinLinePoint(line.join(a, b), c)`, que en ganja.js es `−(a ∨ b ∨ c)`.
- `signedDistance` acepta plano y punto sin normalizar.

Las fórmulas de `line` y `plane` son las de la _3D PGA Cheat Sheet_ (Gunn y De Keninck,
SIGGRAPH 2019); los tests las comparan con ganja.js componente a componente y con la geometría
clásica.

## 5. Ejemplo (núcleo)

```ts
import { motor, point } from 'chasles';

const R = motor.fromAxisAngle(motor.create(), [0, 1, 0], Math.PI / 2); // 90° alrededor de Y
const T = motor.fromTranslation(motor.create(), [2, 0, 0]);
const M = motor.mul(motor.create(), T, R); // primero R, luego T

const p = point.fromValues(1, 0, 0, 1);
const q = motor.sandwichPoint(point.create(), M, p); // → [2, 0, −1, 1]

const half = motor.slerp(motor.create(), motor.create(), M, 0.5); // mitad del helicoide
mesh.matrix.fromArray(motor.toMat4(new Float32Array(16), half));
```

## 6. Casos límite (contrato que comprobarán los tests)

| Caso                                | Comportamiento                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ángulo 0 en `fromAxisAngle` / `exp` | Identidad exacta; `exp` de un bivector puramente ideal da un traslador exacto (`D² = 0`).                                                                                                                                                                                                                                           |
| Ángulo π                            | `log` y `slerp` siguen bien definidos; el eje se recupera de la parte bivectorial.                                                                                                                                                                                                                                                  |
| `M` y `−M`                          | Representan el mismo movimiento. `log` devuelve la rama principal (ángulo en [0, π]); `slerp` toma el camino corto.                                                                                                                                                                                                                 |
| Motor sin normalizar                | `sandwichPoint`, `sandwichVec3`, `sandwichDirection`, `toMat4`, `toMat3x4`, `getTranslation`, `toRotationTranslation`, `normalize` e `invert` lo aceptan (dividen entre \|r\|² o lo dejan en el peso). `sandwichLine`, `sandwichPlane`, `log`, `slerp` y `getScrew` **asumen** motor normalizado (no lo comprueban, por velocidad). |
| `NaN` en la entrada                 | Se propaga a la salida. Nunca se lanza una excepción.                                                                                                                                                                                                                                                                               |
| Punto ideal en `toVec3`             | Devuelve `±Infinity`/`NaN`; usa `point.isIdeal` antes si importa.                                                                                                                                                                                                                                                                   |
| `out` igual a una entrada           | Permitido (aliasing seguro), como en glMatrix.                                                                                                                                                                                                                                                                                      |

Orientaciones opuestas en `betweenLines` y `betweenPlanes`: la raíz no es única, porque sirve media
vuelta alrededor de cualquier perpendicular. A menos de 0,1° de la opuesta se da media vuelta
alrededor de una perpendicular de `a` (elegida siempre igual) y luego se corrige lo que quede hasta
`b`; llega a `b` con la precisión de Float32, pero ya no es el tornillo sobre la perpendicular común:
al cruzar ese margen el movimiento **salta** (cualquier elección salta en 180°). Un poco antes
de ese margen, el eje queda muy lejos y Float32 pierde precisión: con coordenadas de tamaño 10, el
error medido llega a 2·10⁻⁴ a 179° y a 2·10⁻³ a 179,9°, frente a 10⁻⁵ en el caso general.

## 7. Capas y paquetes

```
chasles            núcleo TS: motor, rotor, translator, point, line, plane
chasles/glsl       código GLSL ES 3.0 como strings
chasles/wgsl       código WGSL como strings (con variante f16 opcional)
chasles/three      adaptador three.js (peer dependency opcional)
chasles/tsl        el motor en TSL, para WebGPURenderer de three.js (misma peer dependency)
```

### 7.1 Árbol de código previsto

```
src/
  index.ts          export * as motor from './motor.js'; ... (namespaces estáticos, tree-shakeables)
  types.ts
  motor.ts  rotor.ts  translator.ts  point.ts  line.ts  plane.ts
  glsl/index.ts
  wgsl/index.ts
  three/index.ts
  tsl/index.ts
tests/              vitest + fast-check; ganja.js solo como devDependency (oráculo)
bench/              precisión f16/f32/f64 y velocidad; no se publica
```

### 7.2 `package.json` (extracto)

```jsonc
{
  "name": "chasles",
  "type": "module",
  "sideEffects": false,
  "exports": {
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" },
    "./motor": { "types": "./dist/motor.d.ts", "import": "./dist/motor.js" },
    "./glsl": { "types": "./dist/glsl/index.d.ts", "import": "./dist/glsl/index.js" },
    "./wgsl": { "types": "./dist/wgsl/index.d.ts", "import": "./dist/wgsl/index.js" },
    "./three": { "types": "./dist/three/index.d.ts", "import": "./dist/three/index.js" },
    "./tsl": { "types": "./dist/tsl/index.d.ts", "import": "./dist/tsl/index.js" }
  },
  "peerDependencies": { "three": ">=0.160.0" },
  "peerDependenciesMeta": { "three": { "optional": true } },
  "dependencies": {}
}
```

`sideEffects: false` y los namespaces `export * as motor` permiten que Rollup, esbuild, Vite y
webpack 5 eliminen lo que no se usa. Los subpaths (`chasles/motor`, ...) son una vía extra para
quien prefiera importar un solo módulo.

### 7.3 `chasles/glsl`

```ts
export const motorGLSL: string;   // funciones con prefijo chs_ para evitar choques de nombres
```

```glsl
// Motor = (vec4 r, vec4 d) con el mismo orden que el Float32Array(8)
vec3 chs_applyPoint(vec4 r, vec4 d, vec3 p);
vec3 chs_applyDirection(vec4 r, vec3 v);            // también para normales
void chs_mul(vec4 ar, vec4 ad, vec4 br, vec4 bd, out vec4 r, out vec4 d);
mat4 chs_toMat4(vec4 r, vec4 d);
vec4 chs_toQuat(vec4 r);
void chs_fromAxisAngle(vec3 axis, float angle, out vec4 r, out vec4 d);
void chs_fromTranslation(vec3 v, out vec4 r, out vec4 d);
void chs_fromRotationTranslation(vec4 q, vec3 v, out vec4 r, out vec4 d);
```

### 7.4 `chasles/wgsl`

```ts
export const motorWGSL: string;
export const motorWGSLf16: string;   // requiere `enable f16;` (para los benchmarks de baja precisión)
```

```wgsl
struct Motor { r: vec4f, d: vec4f }
fn chs_apply_point(m: Motor, p: vec3f) -> vec3f
fn chs_apply_direction(m: Motor, v: vec3f) -> vec3f
fn chs_mul(a: Motor, b: Motor) -> Motor
fn chs_to_mat4(m: Motor) -> mat4x4f
fn chs_to_quat(m: Motor) -> vec4f
fn chs_from_axis_angle(axis: vec3f, angle: f32) -> Motor
fn chs_from_translation(v: vec3f) -> Motor
fn chs_from_rotation_translation(q: vec4f, v: vec3f) -> Motor
```

Notas de los shaders (§7.3 y §7.4):

- Cada función hace la misma cuenta que su equivalente en TypeScript: `chs_applyPoint` es
  `motor.sandwichVec3`, `chs_applyDirection` es `motor.sandwichDirection`, `chs_mul` es
  `motor.mul`, `chs_toMat4` es `motor.toMat4` y `chs_toQuat` es `rotor.toQuat` de la parte que
  gira. Los constructores `chs_fromAxisAngle`, `chs_fromTranslation` y
  `chs_fromRotationTranslation` (en WGSL, `chs_from_*`) son los `motor.from*` del mismo nombre,
  para construir motores dentro del shader. Como en TypeScript, `applyPoint` y `applyDirection` dividen entre `|r|²` y funcionan
  también con motores sin normalizar.
- El GLSL no lleva `#version` ni `precision`, así que puede pegarse en cualquier parte del
  shader. Para la versión f16 de WGSL, el usuario pone `enable f16;` al principio del shader
  (y pide `shader-f16` al dispositivo). Usa los mismos nombres que la f32: no se pueden incluir
  las dos en el mismo shader.
- **Verificación en GPU:** `tests/gpu/index.html` ejecuta los shaders en WebGL2 y WebGPU y
  compara 1000 casos con TypeScript. Para usarlo: `npm run build`, servir la raíz del repositorio
  y abrir la página. En la CI solo se comprueban las cadenas, porque la CI no tiene GPU.
  Resultado el 2026-12-09 en una NVIDIA Ampere: peor error relativo de 9·10⁻⁷ en GLSL, de
  1,5·10⁻⁶ en WGSL f32 y de 1,6·10⁻² en WGSL f16, con coordenadas de hasta ±30.

### 7.5 `chasles/three`

```ts
import type { Object3D, Matrix4, BufferGeometry, Material, InterleavedBuffer } from 'three';

applyMotorToObject3D(obj: Object3D, m: ReadonlyMotor): Object3D        // escribe position + quaternion
motorFromObject3D(out: Motor, obj: Object3D): Motor                    // ignora la escala
motorToMatrix4(target: Matrix4, m: ReadonlyMotor): Matrix4
motorFromMatrix4(out: Motor, m: Matrix4): Motor

// Instancing con 8 floats por instancia en vez de 16:
// un InterleavedBuffer de stride 8 y dos atributos vec4 (offset 0 y 4).
createMotorInstances(geometry: BufferGeometry, count: number): {
  motors: Float32Array;         // count × 8, escribe aquí con motor.* y luego llama a update()
  buffer: InterleavedBuffer;
  update(): void;
}
patchMaterialForMotors<T extends Material>(material: T): T             // onBeforeCompile, inyecta motorGLSL
```

Notas del adaptador (§7.5):

- `three` es una dependencia _peer_ **opcional** (`>=0.150.0`): solo hace falta si se importa
  `chasles/three`. Se desarrolla con la 0.187. La CI compila la librería y pasa los tests de
  `chasles/three` también con la 0.150, y el test en GPU (`tests/gpu/three.html`) dio imágenes
  idénticas a `instanceMatrix` con 0.150, 0.160, 0.174 y 0.187 (2026-12-11). Con la 0.140 ya no
  funciona.
- Los atributos por instancia se llaman `chs_motorR` y `chs_motorD`. `createMotorInstances`
  funciona con un `InstancedMesh` (con su `instanceMatrix` en la identidad) o con una
  `InstancedBufferGeometry`. three.js calcula la esfera envolvente sin los motores: hay que poner
  `frustumCulled = false` o calcularla a mano.
- `patchMaterialForMotors` aplica el motor después del skinning y de los morph targets, justo
  donde three.js aplicaría `instanceMatrix`: la posición con `chs_applyPoint` y la normal y la
  tangente con `chs_applyDirection`. Sirve para los materiales de malla y para
  `MeshDepthMaterial`/`MeshDistanceMaterial`; para que las sombras se muevan, hay que parchear
  también el `customDepthMaterial`. Con otro tipo de material no cambia nada y avisa por consola.
- `motorFromObject3D` y `motorFromMatrix4` ignoran la escala. Una escala negativa (reflexión) no
  es un movimiento rígido y no se admite.
- **Verificación en GPU:** `tests/gpu/three.html` dibuja 400 instancias con motores y con
  `instanceMatrix` y compara las imágenes píxel a píxel. Resultado el 2026-12-09 en una NVIDIA
  Ampere, con `MeshNormalMaterial` y `MeshStandardMaterial`: 1 píxel distinto de 28 441
  dibujados, en un borde.

### 7.6 `chasles/tsl`

```ts
import type { Material, Node } from 'three/webgpu';

motorApplyPoint(r: Node<'vec4'>, d: Node<'vec4'>, p: Node<'vec3'>): Node<'vec3'>   // chs_applyPoint
motorApplyDirection(r: Node<'vec4'>, v: Node<'vec3'>): Node<'vec3'>                // chs_applyDirection
patchNodeMaterialForMotors<T extends Material>(material: T): T                     // escribe positionNode
```

Notas (§7.6):

- `WebGPURenderer` ignora `onBeforeCompile`, así que `patchMaterialForMotors` no hace nada con él.
  Los motores se crean igual, con `createMotorInstances` de `chasles/three`.
- Va en un módulo aparte porque `three/tsl` no existe en las versiones antiguas de three que
  admite `chasles/three`.
- Pide **three >= 0.185**. Hasta la 0.184, three.js aplicaba cualquier `positionNode` antes que el
  skinning y los morph targets (se comprobó sin chasles, con `positionLocal.add(...)`), y el motor
  saldría mal en esas mallas. La _peer dependency_ sigue en `>=0.150.0` por `chasles/three`.
- El motor se aplica después de skinning, morph targets, `displacementMap` y el `positionNode` que
  ya tuviera el material. Mueve la posición, la normal y la tangente, y también las sombras.
- Admite los materiales normales (`MeshStandardMaterial`), que `WebGPURenderer` convierte.
- `velocity` (TAA, motion blur) usa el motor actual para el fotograma anterior: ve moverse la
  cámara y el objeto, pero no un cambio en los motores. Como el propio three.js, tampoco cuenta
  `displacementMap` ni un `positionNode` previo, así que con ellos la velocidad no es exacta.
- **Verificación en GPU:** `tests/gpu/tsl.html` compara cada escena con `instanceMatrix`, o con
  objetos sueltos, píxel a píxel: normales, luz, flat shading, tangentes con `normalMap`,
  `displacementMap`, morph targets, skinning, `positionNode` previo, sombras, `update()` y
  `velocity`. También calcula 1000 casos en un compute shader frente a la librería. Resultado el
  2026-12-24 en una NVIDIA Ampere, con three 0.185, 0.186, 0.187 y 0.188, en WebGPU y en el WebGL2
  de reserva: 2 píxeles distintos como mucho por escena y error máximo de 2·10⁻⁶.

## 8. Fuera de la 0.1 (candidatos para después)

- Operaciones por lotes sobre buffers grandes sin crear vistas: `motor.sandwichPointArray(outBuf, m, pointsBuf, count)`.
- Envoltorio orientado a objetos opcional (`chasles/oo`) sobre el núcleo funcional, si lo piden los usuarios.
- Soporte `Float64Array` (ver decisión 4).

## 9. Decisiones abiertas

1. ~~**Estilo de API.**~~ **Decidido (2026-12-07): funcional estilo glMatrix.** No crea objetos
   en el camino rápido, permite tree-shaking y encaja con los buffers de GPU. Más adelante se
   podrían añadir clases finas encima (`chasles/oo`) sin romper nada.
2. ~~**Base y signos.**~~ **Decidido (2026-12-07): estilo Klein/bivector.net**
   (`e23, e31, e12, e032, e013, e021`). El punto queda como `[x, y, z, w]` y el plano como
   `[a, b, c, d]`, igual que en el PGA cheat sheet de bivector.net. Los tests traducen a ganja con
   la tabla del apéndice A.
3. ~~**Sentido de giro y composición.**~~ **Decidido (2026-12-07): como three.js.** Ángulo
   positivo = regla de la mano derecha y `mul(a, b)` = primero `b`, luego `a`. `fromAxisAngle`
   debe coincidir con `quat.setAxisAngle` de glMatrix (se comprobará en los tests).
4. ~~**Precisión.**~~ **Decidido (2026-12-07): solo `Float32Array` en la 0.1.** `Float64Array` se
   usa solo dentro de `bench/` como referencia de la deriva; se puede añadir a la API más
   adelante sin romper nada.

Criterio usado: elegir lo más cómodo para quien use la librería en la web (three.js, glMatrix,
WebGL/WebGPU), aunque cueste algo más de trabajo dentro de los tests.

Decisiones menores con propuesta por defecto (dime si alguna no te convence):

- `Translator` con 3 componentes (escalar 1 implícito) en vez de 4.
- Nombres `sandwichPoint/Line/Plane` en el módulo del motor, en lugar de `point.transformMotor(out, p, m)` al estilo glMatrix.
- Solo ESM (sin CommonJS). La CI prueba con las versiones LTS de Node (22 y 24).
- Prefijo `chs_` en las funciones de los shaders.
- El adaptador three.js empieza por `WebGLRenderer` (GLSL vía `onBeforeCompile`); TSL/WebGPU después (hecho en `chasles/tsl`, §7.6).

## Apéndice A: correspondencia con ganja.js (solo para los tests)

ganja.js `Algebra(3,0,1)` usa la base
`1, e0, e1, e2, e3, e01, e02, e03, e12, e13, e23, e012, e013, e023, e123, e0123` (índices 0–15).
Con la base propuesta (opción 2a), la traducción es:

| chasles          | ganja (índice)                         | Signo |
| ---------------- | -------------------------------------- | ----- |
| `s`              | `1` (0)                                | +     |
| `e1, e2, e3, e0` | `e1` (2), `e2` (3), `e3` (4), `e0` (1) | +     |
| `e23`            | `e23` (10)                             | +     |
| `e31`            | `e13` (9)                              | **−** |
| `e12`            | `e12` (8)                              | +     |
| `e01, e02, e03`  | (5), (6), (7)                          | +     |
| `e032`           | `e023` (13)                            | **−** |
| `e013`           | `e013` (12)                            | +     |
| `e021`           | `e012` (11)                            | **−** |
| `e123`           | (14)                                   | +     |
| `e0123`          | (15)                                   | +     |

Comprobación: el punto `[x, y, z, 1]` de chasles es en ganja `e123 − x·e023 + y·e013 − z·e012`,
que es justo lo que construye `createPoint` en el pga-3d-visualizer.

## Apéndice B: procedencia

Las fórmulas se escribirán de nuevo a partir de las publicaciones de referencia (Klein, g3,
la guía de bivector.net y el trabajo de De Keninck y Roelfs sobre normalización, raíces,
exp y log). Si se reutiliza código del pga-3d-visualizer (por ejemplo `RigidMotionMath.js` o
`pgaMotorCore.glsl`), hay que acordar antes la autoría con Martin y reflejarlo en el README y
en `LICENSE`/`NOTICE`.
