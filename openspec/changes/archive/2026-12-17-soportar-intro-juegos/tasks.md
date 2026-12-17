# Tasks

## 1. Investigación

- [x] 1.1 Confirmar en el contenedor de producción la secuencia de introducción de PuebloFantasma: la tecla `j` inicia el juego y el `save` funciona después (ver design.md, D4)
- [x] 1.2 Confirmar la secuencia de introducción de Aisle: no hay secuencia guardable, `save` responde "You cannot save." y el juego termina tras el primer comando (ver design.md, D4)
- [x] 1.3 Documentar en `design.md` la secuencia confirmada de cada juego; Aisle queda pendiente de decidir su tratamiento

## 2. Catálogo

- [x] 2.1 Añadir `introInputs` opcional al esquema de `catalog.json` en `discovery.ts` (cadenas sin saltos de línea, longitud máxima, lista máxima)
- [x] 2.2 Propagar `introInputs` hasta el catálogo de partidas (`catalog.ts`, `story-catalog.ts`)
- [x] 2.3 Dejar fuera del catálogo las historias con `introInputs` inválidos y registrar el motivo en el log
- [x] 2.4 Tests unitarios de validación de `introInputs` y de su propagación

## 3. Creación de partida

- [x] 3.1 Enviar las entradas de `introInputs` con `Interpreter.send`, en orden, y acumular la salida en el turno 0
- [x] 3.2 Mapear `no_dialog` de `saveGame` a `intro_not_reached` (HTTP 422) y el fin del proceso durante la secuencia a `session_ended`
- [x] 3.3 Registrar con `console.error` el motivo completo del fallo, con el id de sesión y el `gameId`
- [x] 3.4 Tests unitarios de la secuencia con un intérprete falso: orden de entradas, salida acumulada, mapeo de errores
- [x] 3.5 Actualizar la spec delta de `game-runtime` si la implementación cambia algún escenario

## 4. Configuración de juegos

- [x] 4.1 Añadir `catalog.json` con `introInputs: ["j"]` para PuebloFantasma. Aisle queda fuera hasta la decisión pendiente (1.2)
- [x] 4.2 Documentar el formato de `introInputs` en el README, en la sección de historias

## 4b. Juegos sin guardado

- [x] 4b.1 Añadir `saves?: boolean` (por defecto `true`) al esquema de `catalog.json` y propagarlo al catálogo de partidas
- [x] 4b.2 Confirmar si la introducción de Aisle necesita una pulsación (`" "` o cadena vacía) y configurarla en `introInputs`
- [x] 4b.3 En `persistTurn` y en la creación, omitir `saveGame` cuando `saves` es `false`
- [x] 4b.4 Responder 422 `save_unavailable` a la edición de partidas sin guardado y exponer `savesSupported` en el detalle de la sesión
- [x] 4b.5 Tratar la pérdida del proceso de una partida sin guardado como `session_ended` (410), sin intentar rehidratar
- [x] 4b.6 Ocultar el icono de editar en partidas sin guardado; mensaje de error para `save_unavailable` en los seis idiomas
- [x] 4b.7 Tests: creación y turnos sin save, edición rechazada, pérdida de proceso, y el juego de un turno de Aisle
- [x] 4b.9 Persistir `finished` en la sesión sin guardado (proceso perdido o juego terminado) y exponer `continuable` en el listado: siempre `true` para partidas con guardado, `!finished` para las demás
- [x] 4b.10 Panel lateral: candado y título atenuado en las partidas no continuables; `aria-label` del candado; tests de `GameList`
- [x] 4b.8 Avisar antes de crear una partida sin guardado (confirmación) y mostrar un aviso permanente en su conversación; textos en los seis idiomas

## 5. Cliente

- [x] 5.1 Mostrar un mensaje específico para `intro_not_reached` en los seis idiomas de `i18n.ts`
- [x] 5.2 Test de `messageFor` con el nuevo código

## 6. Verificación

- [x] 6.1 Tests de integración de `POST /sessions` para los tres juegos del catálogo (requiere `DFROTZ_PATH` y fixtures)
- [x] 6.2 E2E: crear partida de un juego distinto de Advent y comprobar la escena de inicio
- [x] 6.3 Verificación manual en el servidor de producción: crear una partida de cada juego y medir el tiempo de creación
- [x] 6.4 `openspec validate soportar-intro-juegos --strict`, `npm test`, `npm run lint` y `npm run build` pasan

## 7. Fallo en producción: manifiesto ilegible

- [x] 7.1 Registrar en el log el motivo por el que `catalog.json` no se puede leer (permisos) en vez de ignorarlo en silencio
- [x] 7.2 Registrar en el log las incidencias del descubrimiento (`discoverStories().warnings`)
- [x] 7.3 Test de un manifiesto que existe pero no se puede leer
- [x] 7.4 Documentar los permisos del manifiesto y que se lee solo al arrancar
