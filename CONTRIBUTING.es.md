# Cómo contribuir a chasles

_[Read in English](CONTRIBUTING.md)_

Gracias por tu interés. Son bienvenidos los avisos de errores, las correcciones, las funciones
nuevas, la documentación y los ejemplos. Los issues y los PR pueden escribirse en español o en
inglés.

## La regla principal: la matemática tiene que ser correcta

chasles es una librería de matemáticas: un signo equivocado es un error de verdad, aunque todos
los tests pasen.

- Cada fórmula tiene que salir de una referencia (ver [Referencias](README.es.md#referencias)) o
  estar deducida y comprobada. Di cuál en el PR.
- Cada función pública se prueba contra **ganja.js**, que hace de oráculo en
  [`tests/ganja.ts`](tests/ganja.ts). Añade el mismo tipo de prueba para lo nuevo.
- [`docs/API.md`](docs/API.md) es la especificación: el orden de la base, los signos y lo que
  promete cada función. Si el código y el documento no coinciden, uno de los dos está mal.

## Preparar el entorno

Necesitas Node.js 22 o posterior.

```sh
npm ci
npm run check      # tipos, lint, tests y build: lo mismo que el CI
```

Otros scripts:

| Script                            | Qué hace                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `npm test` / `npm run test:watch` | Vitest, una vez o vigilando cambios                                           |
| `npm run format`                  | Da formato y corrige el lint con Biome                                        |
| `npm run bench`                   | Mediciones de CPU y de precisión ([`docs/BENCHMARKS.md`](docs/BENCHMARKS.md)) |

Los tests de GPU (`tests/gpu/`), la medición de GPU (`bench/gpu.html`) y el sitio web (`site/`) se
ejecutan en el navegador. Sirve la raíz del repositorio con cualquier servidor estático, por
ejemplo `python -m http.server 5180`, y ábrelos desde ahí.

## Estructura

| Carpeta      | Contenido                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------- |
| `src/`       | Un módulo por tipo (`motor`, `rotor`, `translator`, `point`, `line`, `plane`), además de `glsl/`, `wgsl/` y `three/` |
| `tests/`     | Tests de Vitest y de propiedades con fast-check, comparados con ganja.js                                             |
| `tests/gpu/` | Tests de los shaders en una GPU real, en el navegador                                                                |
| `bench/`     | Mediciones de CPU, de deriva y de GPU                                                                                |
| `docs/`      | La especificación de la API y el informe de mediciones                                                               |
| `site/`      | El sitio web que se publica en GitHub Pages, con la demo de three.js en `site/demo/`; ambos cargan chasles desde npm |

## Cómo está escrito el código

- **Estilo glMatrix.** Las funciones reciben primero la salida, escriben en ella y la devuelven:
  `motor.mul(out, a, b)`. `out` puede ser el mismo arreglo que una entrada.
- **Sin crear arreglos en las funciones que se llaman mucho.** En los módulos de matemáticas solo
  `create`, `clone` y `fromValues` crean arreglos nuevos. Las demás escriben en `out` o en
  arreglos auxiliares del módulo.
- **Cualquier arreglo sirve como `out`.** `Float32Array`, `Float64Array` y `number[]` tienen que
  funcionar. Evita funciones internas compartidas que escriban en arreglos de tipos distintos,
  porque V8 las desoptimiza. Usa un `Float64Array` del módulo y copia a `out`, como hace
  `sandwichCore` en `src/motor.ts`.
- **Convenciones:** `mul(out, a, b)` aplica primero `b`; sistema dextrógiro; orden de la base de
  Klein / bivector.net. Los detalles están en las [Convenciones](README.es.md#convenciones) del
  README y en `docs/API.md`.
- **Formato:** Biome, con 2 espacios, comillas simples y 100 columnas. Ejecuta `npm run format`.
- Los comentarios de documentación de las funciones y tipos exportados están en inglés: los
  muestran los editores y de ellos sale la referencia de la API del sitio. Su versión en español
  está en `scripts/api-docs.es.json`. El resto de comentarios, los nombres de los tests y `docs/`
  están en español; si puedes, escribe los nuevos también en español, en inglés también vale.

## Tests

- Escribe propiedades en vez de casos sueltos: fast-check genera las entradas y ganja.js da el
  resultado esperado.
- Los resultados se comparan con `expectClose` de [`tests/helpers.ts`](tests/helpers.ts), que
  admite el redondeo de float32 (`TOL = 1e-4`, relativa).
- Prueba los casos límite de la sección 6 de `docs/API.md`: ángulos de 0 y π, `M` y `-M`,
  motores sin normalizar, entradas `NaN` y `out` igual a una entrada.

## Cambios de rendimiento

Ejecuta `npm run bench` antes y después, en la misma máquina, y pon las dos cifras en el PR. En un
portátil los tiempos varían hasta ±30 % entre ejecuciones, así que solo afirma una mejora claramente
mayor. Explica por qué es más rápido, o di claramente que no se sabe.

## Pull requests

1. Crea una rama desde `main`, con un solo cambio por PR.
2. Haz que pase `npm run check`. El CI ejecuta lo mismo con Node 22 y 24.
3. Si cambia la API pública, actualiza `docs/API.md`, los dos README, el texto en español de
   `scripts/api-docs.es.json` y la sección `## Unreleased` al principio de
   [`CHANGELOG.md`](CHANGELOG.md) (créala si no existe). Después ejecuta `npm run docs:api` y
   haz commit de las páginas regeneradas en `site/docs/api/` y `site/es/docs/api/`.
4. Si cambias un script en línea de una página de `site/`, o la versión de chasles o de three.js
   que una página carga de jsDelivr, ejecuta `npm run site:security` y haz commit de las páginas.
   Actualiza la política de seguridad de contenido de cada página y los hashes de integridad de
   los módulos del CDN, y `npm run check` falla hasta que coincidan.
5. Empieza cada mensaje de commit con un prefijo corto como `feat`, `fix`, `perf`, `docs`, `test`,
   `bench` o `build`, por ejemplo `fix(line): signo del corte con un plano ideal`.

## Publicar una versión (mantenedores)

Las versiones las publica [`.github/workflows/release.yml`](.github/workflows/release.yml), sin
ningún token de npm. npm confía en ese workflow y añade la procedencia (provenance) al paquete.

1. En un PR, sube `version` en `package.json` y convierte `## Unreleased` del CHANGELOG en la
   versión nueva con su fecha. Fusiónalo.
2. Crea una release en GitHub cuya etiqueta sea `v` más esa versión, por ejemplo `v0.2.0`. Al
   publicar la release arranca el workflow. Se detiene si la etiqueta y `package.json` no
   coinciden.

Para probar todo el proceso sin publicar, lanza el workflow a mano (Actions → Release → Run
workflow). Comprueba y empaqueta todo con `npm pack --dry-run`, y no publica nada.

## Avisar de un error

Abre un issue con el código más corto que muestre el problema, los números que obtuviste y los que
esperabas. Indica también la versión de chasles y si ocurrió en la CPU o en un shader.

## Licencia

Al contribuir aceptas que tu contribución se publique con la [licencia MIT](LICENSE).
