# Design

## Context

Ver `proposal.md` (motivación y evidencia estadística). Estado observado hasta ahora:

- Fallos intermitentes solo en `client/src/App.test.tsx`, tests distintos en cada ocurrencia (~19% de runs completos). En solitario: 47/47 determinista.
- Un fallo capturado bajo contention (2 suites cliente concurrentes): «Ctrl+K abre la búsqueda…» → `TestingLibraryElementError: Unable to find role="dialog"` tras `findByRole` (timeout 1000 ms). El volcado del DOM en el momento del timeout muestra la App íntegra (estado vacío renderizado), **sin** diálogo ni menú residuales, un único root de App y sin avisos de `act`. El test estructuralmente idéntico siguiente («/» fuera de campos…) pasó en el mismo run.
- Mecanismos candidatos ya identificados en el código:
  1. Consultas síncronas (`getByRole`/`getByText`) inmediatamente después de abrir/transicionar un diálogo, cuando su contenido depende de datos cargados asíncronamente (tests «Biblioteca…» y «Jugar…» — el contenido del diálogo de biblioteca viene del catálogo que App carga en `loadList`).
  2. `waitFor`/`findBy` con el timeout por defecto de 1000 ms, que bajo oversubscription de workers (16 ficheros en paralelo por suite) puede excederse en cadenas de promesas + render (tests «una partida borrada…» — acumulación 50→53 — y «Ctrl+K…» — apertura del diálogo).
  3. El handler de atajos (`App.tsx`, efecto con deps `[me, searchOpen]`) aborta si en el instante del keydown existe `[role="dialog"]` o `[role="menu"]` en el DOM; el volcado capturado no confirma residuo, pero el fallo de Ctrl+K aún no tiene causa raíz cerrada (podría ser el mecanismo 2, o un residuo transitorio no visible 1 s después).
- Restricción dura: cambio solo de tests. No se toca código de producción ni propiedades verificadas.

## Goals / Non-Goals

**Goals:**

- Cerrar la causa raíz de cada uno de los cuatro tests con su mensaje de error capturado bajo reproducción.
- Eliminar la flakiness con arreglos mínimos y locales a los tests afectados.
- Dejar un protocolo de verificación reproducible (runs en solitario y bajo contention) que demuestre la estabilización.

**Non-Goals:**

- No cambiar código de producción (`client/src/**` salvo `.test.tsx`).
- No cambiar qué verifican los tests (propiedades, textos, asserts): solo el timing de las consultas.
- No tocar la configuración de Vitest ni otras suites, salvo decisión explícita derivada del diagnóstico (ver D3).
- No reescribir tests no afectados «por si acaso».

## Decisions

- **D1 — Diagnóstico antes que arreglo.** Reproducir bajo contention y capturar el error real de cada test antes de tocar nada. Rasón: son cuatro tests con mecanismos candidatos distintos; un arreglo genérico (`findBy*` + timeouts más largos) trataría síntomas y podría no cubrir el caso de Ctrl+K si su causa es un residuo en el DOM en el instante del keydown. Alternativa rechazada: parchear los cuatro a ciegas.
- **D2 — Estrategia de arreglo por clase de síntoma.**
  - Consultas síncronas tras abrir/transicionar diálogo → `findByRole`/`findByText` (misma propiedad verificada, sondeo asíncrono).
  - `waitFor`/`findBy` cuyo presupuesto de 1000 ms se excede bajo contention → timeout explícito acotado a esas esperas concretas (orden de 3000-5000 ms), nunca global.
  - Ctrl+K → según diagnóstico: si es timeout, aplicar la regla anterior; si hay residuo `[role="dialog"]`/`[role="menu"]` en el instante del keydown, investigar su origen. **Si el residuo resultara ser código de producción, parar y consultar**: el arreglo sería un cambio aparte, fuera del alcance de este.
- **D3 — Alcance acotado a `App.test.tsx`.** La alternativa global (reducir workers del cliente o subir timeouts por defecto) se descarta por defecto: ralentiza toda la suite y enmascara en lugar de corregir. Solo se reconsidera si el diagnóstico demostrara que el presupuesto de tiempo global es la causa de fondo de los cuatro tests.
- **D4 — Protocolo de verificación probabilístico.** La flakiness (~19% por run) exige evidencia estadística: ≥10 runs de la suite cliente en solitario y ≥5 runs con contention reproducible (2-3 suites cliente concurrentes), todos en verde, más typecheck, lint y `format:check`. La tasa observada antes/después se documenta en el resumen de cierre.

## Risks / Trade-offs

- [La flakiness no reproduce a demanda (≈19% por run)] → Protocolo con número de runs suficiente (D4); aceptar verificación probabilística y reportar la tasa antes/después en vez de prometer cero.
- [`findBy*` y timeouts más largos enmascaran una regresión real] → Mantienen la misma propiedad final; solo se relaja el sonceo. Un timeout de 3-5 s sigue detectando cuelgues reales en runs normales (los tests sanos terminan en <100 ms).
- [El diagnóstico de Ctrl+K destapa un residuo de producción] → Parada y consulta al usuario (D2): no se amplía el alcance sin aprobación.
- [Timeouts por test se acumulan y esconden deuda] → Quedan acotados a las esperas concretas afectadas y documentados con un comentario del motivo en cada caso.

## Migration Plan

No aplica: cambio solo de tests, sin despliegue (la directiva de trabajo ya establece que los cambios de tests no se despliegan). Rollback: `git revert` del commit.

## Diagnóstico (cerrado durante la aplicación — tareas 1.1/1.2)

### Errores capturados bajo reproducción

| Test                                                      | Error capturado                                                                                                                                                                                             | Mecanismo                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| «el centinela acumula la página siguiente…»               | `TypeError: Cannot read properties of undefined (reading 'intersect')` en `App.test.tsx:1462` — `MockIntersectionObserver.instances[0]` es `undefined` justo después de que `waitFor` resuelve las 50 filas | **M-A**: la detección del lado del test (microtask de mutación / intervalo) precede a la tarea de scheduler del efecto pasivo que crea el observer en GameList (creación y `observe()` comparten efecto, por lo que con observer presente `targets` ya está conectado)                                    |
| «un refresco fusiona la primera página…»                  | `AssertionError: expected […50…] to have a length of 53 but got 50` + `wait-for.js Timeout` en `App.test.tsx:1473` — la acumulación 50→53 no ocurre dentro del budget por defecto (1000 ms) bajo contention | **M-B**: presupuesto excedido (aquí el observer ya estaba conectado: no hubo TypeError, sino cadena página-2 + render encolados bajo starvation)                                                                                                                                                          |
| «guarda los ajustes del diálogo para la próxima creación» | `TestingLibraryElementError: Unable to find an accessible element with the role "button" and name /Advent/` en `App.test.tsx:905` — el diálogo existe (línea 903 pasa) pero sin entradas de juego           | **M-A**: `findByRole("Neues Spiel")` resuelve en el commit de `me`, antes de que `loadList` rellene el catálogo; NewGameDialog pinta con catálogo vacío                                                                                                                                                   |
| «Ctrl+K abre la búsqueda…»                                | `Unable to find role="dialog"` tras `findByRole` (round previo bajo contention 2×); volcado del DOM íntegro, sin diálogo/menú residuales, sin avisos de `act`                                               | **M-B + flush asíncrono**: `setSearchOpen` desde un listener nativo (no handler sintético de React) se planifica en lane DefaultPriority; el flush depende del scheduler/act bajo starvation y el budget de 1000 ms se excede. Se descarta el residuo en el DOM (volcado limpio) y el bloqueo del handler |

### Intentos sin captura

«Biblioteca…», «Jugar…» y «una partida borrada…»: observados fallando en runs completos previos («Jugar…» documentado además antes de M03), sin mensaje capturado en esta sesión pese a: 12 runs de `App.test.tsx` bajo 20 busy loops de CPU, 20 runs de suite bajo contention 2×, y rondas anteriores. El análisis estructural los ubica en las mismas clases: `findByText`/`waitFor` iniciales con budget de 1000 ms (M-B — la cadena `me → loadList → render` completa puede excederse bajo starvation) y consultas síncronas tras abrir/transicionar diálogo (clase 1 de D2). «una partida borrada…» comparte describe y patrón de acumulación con «centinela»/«refresco».

### Mapeo de arreglo (D2)

- **M-A**: espera de conexión del observer (`sentinelReady`) antes de cada `intersect()`; `await findByRole(/Advent/)` en los dos tests de «crear partida» que consultan la entrada de juego síncronamente.
- **M-B**: timeout explícito de 3000 ms en las esperas afectadas — `findByText` iniciales de Biblioteca/Jugar, `renderWithFullPage` (50 filas), acumulaciones 50→53 y 53→52, `findByRole("dialog")` de Ctrl+K y su gemelo estructural «/» (mismo código de App, misma clase de fallo capturada), `waitFor` de createSession en Jugar.
- **Clase 1**: `getByRole("dialog")` síncronos tras click de apertura/transición → `findByRole` (Biblioteca 581/593, Jugar 607/610/624/627); chequeo de «biblioteca cerrada» en Jugar → `waitFor` (misma propiedad, sondeo asíncrono).
- **Código de producción**: ninguno — las hipótesis de residuo en el DOM quedan descartadas por el volcado capturado.

### Verificación post-arreglo (D4)

- **Antes**: ~15-19% de runs completos de la suite cliente con al menos un fallo (3 fallos en 20 runs de captura 2×, 2 fallos en 5 runs durante la verificación de M03, 1 fallo en un round de contention; tests afectados: los 4 originales más «el centinela acumula…», «un refresco fusiona…» y «guarda los ajustes…»).
- **Después**: 15 runs consecutivos en verde (10 solitarios + 5 rondas de contention 2× = 10 suites), 0 fallos; más 2 runs de `App.test.tsx` en solitario (47/47), typecheck, lint y `format:check` en verde. Con una tasa real del ~19%, la probabilidad de 15 verdes seguidos por pura suerte sería ≈4%: la estabilización es consistente con los mecanismos corregidos, sin prometer cero absoluto (verificación probabilística por diseño).
