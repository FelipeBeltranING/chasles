# Mediciones

Qué cuesta usar motores de chasles en vez de matrices 4×4, en CPU y en GPU, y cuánta precisión
se pierde al encadenar movimientos. Todos los números son de **una sola máquina** (abajo), con
semilla fija. Sirven para comparar formas de hacer lo mismo en esa máquina, no como cifras
absolutas: en otro procesador o GPU las proporciones pueden cambiar.

**Máquina:** Intel Core i5-12450H (Windows 11, Node 24.14.1) y GPU NVIDIA de arquitectura Ampere,
con WebGPU en el navegador basado en Chromium del entorno de desarrollo. Fecha: 2026-12-09.

**Cómo repetirlas:**

```sh
npm run bench                     # CPU y deriva numérica (compila antes)
python -m http.server 5180        # GPU: servir la raíz y abrir http://localhost:5180/bench/gpu.html
```

`bench/drift.mjs` acepta otra semilla con la variable de entorno `SEED`.

## Resumen

- **CPU:** chasles va a la par que glMatrix en casi todo. Construir, invertir, normalizar y
  pasar a matriz cuestan lo mismo o menos. Componer cuesta como `mat4.multiply`, aunque un 30 %
  más que `quat2.multiply`. La excepción es **mover un punto**: `motor.sandwichVec3` es unas 2,5
  veces más lento que `vec3.transformMat4`. Es la operación más frecuente, así que es la primera
  candidata a optimizar.
- **GPU:** el motor ocupa la mitad de memoria que una mat4: 32 bytes frente a 64 en f32, y 16
  en f16. Cuando lo que limita es la memoria, eso se nota: un **30 % menos de tiempo** con un
  punto por transformación, y **2,5 veces menos** al leer muchas transformaciones por hilo, como
  en el skinning. En _instancing_ normal empatan.
- **Precisión:** al encadenar un millón de movimientos en Float32, la posición se desvía entre
  **4 y 40 veces menos** con un motor que con una mat4. Además, el motor nunca deforma el objeto;
  la mat4 acaba con un 0,1 % de escala o cizalla.

## CPU: chasles frente a glMatrix 3.4.4

`bench/cpu.mjs`. Cada caso repite la operación sobre 1024 entradas distintas. Calienta 300 ms y
toma 15 muestras de unos 100 ms, alternando los casos de un mismo grupo en cada ronda. La tabla
da la mediana de 3 ejecuciones completas, en **nanosegundos por operación** (menos es mejor).
Entre ejecuciones, el mismo caso varía hasta un 30 %: diferencias menores que eso no
significan nada.

| Operación                               | Función                                               | ns (mediana de 3) | Rango de las 3 | Relativo al primero |
| --------------------------------------- | ----------------------------------------------------- | ----------------- | -------------- | ------------------- |
| Componer dos movimientos                | `chasles motor.mul`                                   | 36.0              | 35.5 – 42.3    | ×1.00               |
|                                         | `glMatrix quat2.multiply`                             | 27.8              | 27.1 – 31.8    | ×0.77               |
|                                         | `glMatrix mat4.multiply`                              | 39.7              | 35.7 – 49.1    | ×1.10               |
| Mover un punto                          | `chasles motor.sandwichVec3`                          | 37.9              | 35.9 – 49.9    | ×1.00               |
|                                         | `chasles motor.sandwichPoint`                         | 42.5              | 37.4 – 52.6    | ×1.12               |
|                                         | `glMatrix vec3.transformMat4`                         | 15.5              | 12.6 – 19.6    | ×0.41               |
|                                         | `glMatrix vec3.transformQuat + vec3.add`              | 16.8              | 14.0 – 19.8    | ×0.44               |
| Construir desde cuaternión + traslación | `chasles motor.fromRotationTranslation`               | 10.9              | 10.3 – 12.5    | ×1.00               |
|                                         | `glMatrix quat2.fromRotationTranslation`              | 10.0              | 9.1 – 10.9     | ×0.92               |
|                                         | `glMatrix mat4.fromRotationTranslation`               | 10.5              | 9.8 – 12.3     | ×0.96               |
| Deshacer el movimiento                  | `chasles motor.reverse (normalizado)`                 | 6.9               | 6.9 – 7.2      | ×1.00               |
|                                         | `chasles motor.invert (cualquiera)`                   | 16.5              | 15.3 – 18.1    | ×2.39               |
|                                         | `glMatrix quat2.conjugate (normalizado)`              | 7.0               | 6.7 – 7.4      | ×1.01               |
|                                         | `glMatrix mat4.invert (cualquiera)`                   | 40.7              | 40.5 – 41.2    | ×5.90               |
| Normalizar                              | `chasles motor.normalize`                             | 15.8              | 15.6 – 16.9    | ×1.00               |
|                                         | `glMatrix quat2.normalize`                            | 23.8              | 21.8 – 27.3    | ×1.51               |
| Interpolar (t = 0.37)                   | `chasles motor.slerp (tornillo, velocidad constante)` | 242.4             | 224.7 – 252.0  | ×1.00               |
|                                         | `chasles motor.nlerp`                                 | 33.4              | 32.6 – 39.2    | ×0.14               |
|                                         | `chasles motor.sqrt (solo t = 0.5)`                   | 25.1              | 24.7 – 26.1    | ×0.10               |
|                                         | `glMatrix quat2.lerp + quat2.normalize`               | 34.1              | 32.9 – 39.6    | ×0.14               |
|                                         | `glMatrix quat.slerp + vec3.lerp`                     | 72.9              | 68.4 – 78.6    | ×0.30               |
| Pasar a matriz                          | `chasles motor.toMat4`                                | 36.6              | 36.4 – 37.6    | ×1.00               |
|                                         | `glMatrix mat4.fromQuat2`                             | 52.7              | 50.3 – 56.4    | ×1.44               |

Notas:

- **Componer:** `motor.mul` y `quat2.multiply` hacen la misma cuenta, la de un cuaternión dual.
  La diferencia no viene de escribir con `set()`: probé a escribir directamente y no cambió nada.
  Queda por investigar.
- **Mover un punto:** `sandwichVec3` admite motores sin normalizar: divide entre |r|² y nunca da
  un resultado deformado. `vec3.transformQuat` supone un cuaternión unitario. En pruebas aparte, el mismo
  cálculo escrito dentro de la propia función bajó a unos 20 ns, y una versión solo para motores
  normalizados, a unos 15 ns; las dos dan el mismo resultado (diferencia relativa ≤ 6e-7). Pero
  otra prueba, con una copia exacta del código actual, dio lo mismo que la librería: hay que
  medirlo dentro de la librería antes de cambiar nada. Queda como trabajo pendiente.
- **Deshacer:** con un motor normalizado basta con `reverse`, que es tan barato como
  `quat2.conjugate`. `motor.invert` sirve para cualquier motor y cuesta menos de la mitad que
  `mat4.invert`.
- **Interpolar:** `motor.slerp` sigue el tornillo exacto, a velocidad constante. Es la operación
  cara (log y exp). `nlerp` y `sqrt` son baratas. Las alternativas de glMatrix no son
  equivalentes: `quat2.lerp` no normaliza el resultado, y `quat.slerp` más `vec3.lerp` interpolan
  el giro y la traslación por separado, lo que da otra trayectoria.

## Deriva numérica en Float32

`bench/drift.mjs`. Encadena N movimientos pequeños (giro de hasta ±0,05 rad y traslación de hasta
±0,05 por eje) en Float32 y los compara con la misma cadena en Float64. **Posición** es el error
máximo de 8 puntos de prueba, las esquinas de un cubo de lado 2. Al final de la cadena el objeto
está lejos del origen: unas 600 unidades con la semilla por defecto. Valores de 5 semillas: el más bajo y el más alto.

| Pasos     | mat4: error de posición | motor: error de posición | mat4: deformación max \|RᵀR − I\| | motor: deformación |
| --------- | ----------------------- | ------------------------ | --------------------------------- | ------------------ |
| 10 000    | 2,2e-5 – 3,2e-5         | 7,4e-6 – 3,2e-5          | 5,8e-6 – 1,8e-5                   | 0 (< 1e-15)        |
| 100 000   | 9,7e-4 – 2,3e-3         | 1,3e-4 – 3,4e-4          | 5,1e-5 – 1,5e-4                   | 0                  |
| 1 000 000 | 7,8e-2 – 2,3e-1         | 3,2e-3 – 2,6e-2          | 4,6e-4 – 1,4e-3                   | 0                  |

- **El motor no se deforma nunca.** Al aplicarlo, el sándwich divide entre |r|², así que el
  resultado siempre es un movimiento rígido; el error solo puede ser de posición. La mat4 va
  acumulando escala y cizalla.
- **Normalizar después de cada paso no mejora la posición** (medido, `motor+normalize`). Sirve
  para que |r|² no se aleje de 1 a muy largo plazo y para poder usar `reverse` como inverso.
- La columna de control (la misma cadena en mat4 Float64) da como mucho 6e-10, así que la
  referencia es fiable.

## GPU: motor frente a mat4 (WebGPU)

`bench/gpu.html`. Mueve puntos en un compute shader con `chs_apply_point` (motor) y con
`mat * vec4(p, 1)` (mat4), en f32 y en f16. Cada medida son 20 dispatch en un submit, medidos
con el reloj hasta `onSubmittedWorkDone`; se da la mediana de 15 rondas. Después compara 4096
resultados de cada variante con `motor.sandwichVec3` en JavaScript: **error** es el peor error
relativo en los dos primeros escenarios; en el tercero se suman 64 resultados y el error crece
en proporción. Tiempos en **picosegundos por transformación** (menos es mejor).

| Escenario                                                    | mat4 f32 (64 B) | motor f32 (32 B) | mat4 f16 (32 B) | motor f16 (16 B) |
| ------------------------------------------------------------ | --------------- | ---------------- | --------------- | ---------------- |
| 1 punto por transformación, leer y escribir en memoria (2 M) | 618             | 432 (×0,70)      | 446 (×0,72)     | 355 (×0,58)      |
| _Instancing_: 4096 × 512 vértices, sin escribir              | 98              | 93 (×0,95)       | 100 (×1,02)     | 103 (×1,05)      |
| 64 transformaciones por hilo, leídas de la caché             | 226             | 88 (×0,39)       | 122 (×0,54)     | 53 (×0,24)       |
| Peor error relativo                                          | 2,7e-7          | 4,9e-7           | 2,4e-3          | 4,9e-3           |

- La cuenta extra del sándwich no se nota en ningún escenario. En esta GPU lo que manda es
  cuántos bytes hay que leer, y el motor lee la mitad que una mat4.
- **Escenario 1**, partículas o muchos objetos, cada uno con su transformación: limita la
  memoria. Leer 32 bytes en vez de 64 ahorra un 30 %.
- **Escenario 2**, _instancing_ clásico: todos los hilos de un grupo comparten la misma
  transformación, así que su tamaño casi no importa. Empatan; las diferencias están dentro del
  ruido (el mínimo y el máximo de cada caso se solapan).
- **Escenario 3**, como el skinning: cada hilo lee transformaciones distintas, y el motor gana
  claramente, incluso con todo en la caché L1.
- **f16:** reduce aún más la memoria, pero pierde unos 4 dígitos de precisión. El motor en f16 da
  un error algo mayor que la mat4 en f16, del orden de 5e-3 frente a 2e-3 en coordenadas de
  hasta ±10. Está bien para dibujar, no para acumular movimientos.
