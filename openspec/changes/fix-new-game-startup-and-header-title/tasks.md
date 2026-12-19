# Tasks

## 1. Servidor: creación asíncrona con estado

- [x] 1.1 Añadir `status` (`creating` | `ready` | `failed`) y `statusError` opcional al documento de partida y a los repositorios, con lectura de documentos heredados sin campo interpretada como `ready`; verificar con `server/test/repositories.integration.test.ts` (casos: creación con `creating`, transición a `ready`/`failed`, documento antiguo).
- [x] 1.2 Rehacer `POST /sessions` en `server/src/web/game-routes.ts`: validar, crear documento (`creating`) y directorio de saves, responder 201 inmediato sin `intro`, y lanzar la preparación existente (intérprete → intro → `introInputs` → `startGame`) como tarea no awaitada dentro de `pool.run`; al terminar ok pasa a `ready`, al fallar pasa a `failed` con `statusError`, registra el motivo con `console.error` y borra el directorio de saves; verificar con `server/test/game-routes.integration.test.ts` (respuesta inmediata con id, transición `creating` → `ready`, fallo de intro → `failed` + `intro_not_reached`, fallo de lanzamiento → `failed`).
- [x] 1.3 Incluir `status` y `statusError` en la respuesta de `GET /sessions/:id`; verificar en `server/test/game-routes.integration.test.ts` (partida en preparación y partida lista).
- [x] 1.4 Al arrancar el servidor (`server/src/index.ts`), marcar como `failed` con `statusError: "creation_lost"` las partidas que queden en `creating`; verificar con un test de arranque/repositorios que las partidas atrapadas pasan a `failed`.

## 2. Servidor: stream de introducción y diagnóstico

- [x] 2.1 Implementar el registro en memoria de streams de introducción por partida (buffer de eventos + suscriptores) y el endpoint `GET /sessions/:id/intro?stream=1|0` con el patrón SSE existente; un suscriptor tardío recibe el buffer y luego los eventos en vivo, y si la preparación ya terminó recibe el terminal (turno 0 persistido o error); con `stream=1` y sin tokens de estilización se reproduce la salida final en trozos antes de `final`; verificar con tests en `server/test/game-routes.integration.test.ts` (tokens, `final`, suscriptor tardío, partida ya lista, `stream=0` sin trozos).
- [x] 2.2 Cablear los tokens de estilización del turno 0 (`turnDepsOf(..., onToken)`) a los eventos `token` del stream de introducción de la tarea de creación; verificar con un test que la estilización con deltas produce eventos `token` antes de `final`.
- [x] 2.3 Incluir el estado HTTP en los eventos `error` del SSE de turnos (`{ ...body, status }`) y registrar con `console.error` el motivo y partida de todo turno fallido (intérprete, guardado, persistencia); verificar con tests en `server/test/game-routes.integration.test.ts` (payload de error con `status` y un turno fallido deja constancia en el log).
- [x] 2.4 Diagnosticar y corregir el fallo del primer turno en Advent: reproducir con dfrotz real usando el arnés `server/test/game-routes.dfrotz.integration.test.ts` (crear partida de Advent + primer turno con la configuración del síntoma), identificar la causa real con el log de 2.3 y corregirla; verificar con un test de integración completo (creación + primer turno) que pase con Advent real.

## 3. Cliente: chat inmediato, intro en streaming y errores reales

- [x] 3.1 Actualizar `client/src/api.ts`: nueva forma de `createSession` (sin `intro`), `SessionDetail` con `status`/`statusError`, `StreamHandlers.onError` con `(status, code)`, respuesta no-OK de `streamTurn` propagando `res.status`, y nuevo `streamIntro(id, stream, handlers)` reutilizando `splitSseEvents`; verificar con los tests de cliente existentes (`App.test.tsx`, `Conversation.test.tsx`, `sse.test.ts`) y `npm run build`.
- [x] 3.2 En `client/src/components/Conversation.tsx`: gestionar `detail.status` (`creating`: indicador de progreso con `role="status"`, entrada deshabilitada y suscripción al stream de intro mostrando los `token` como provisionales solo con streaming activado, `final` recarga la conversación, `error` muestra banner y deshabilita la entrada; `failed`: banner con el error y entrada deshabilitada); corregir la propagación de errores (`runInput` lanza `ApiError(status, code)` reales y `messageFor` muestra `dict.busy` solo con código `busy`); verificar con `Conversation.test.tsx` (espera de intro, streaming de intro, error no-busy no muestra «operación en curso», partida fallida).
- [x] 3.3 En `client/src/App.tsx` y `GameList`/`NewGameDialog`: `createGame` abre la conversación de inmediato tras el POST rápido, el diálogo se cierra al confirmar y deja de bloquearse con «Creando partida…» durante la preparación; verificar con `App.test.tsx` y `GameList.test.tsx` (la conversación se abre sin esperar la intro y el diálogo queda cerrado).
- [x] 3.4 Mover el título del juego a la cabecera superior: `App` mantiene el título activo (al abrir del panel y al crear) y lo muestra en el `<header>` superior; `Conversation` deja de pintar `detail.gameId` en su `<header>` conservando los ajustes; verificar con `App.test.tsx` y `Conversation.test.tsx` (título en la cabecera superior, sin duplicarlo en la cabecera de la conversación).

## 4. Verificación global

- [ ] 4.1 Ejecutar `npm run build`, `npm run lint`, `npm run format:check` y `npm test` (todos los workspaces) sin errores; con `DFROTZ_PATH` disponible, confirmar que `server/test/game-routes.dfrotz.integration.test.ts` pasa.
- [ ] 4.2 Validar el cambio OpenSpec con `openspec validate fix-new-game-startup-and-header-title --strict` sin errores ni avisos.

## Workflow follow-up

- Actualizar la documentación afectada si el contrato API cambia de forma visible (p. ej. `docs/` o README) antes de archivar.
- Archivar el cambio cuando se cumplan los requisitos de revisión del proyecto (`openspec archive fix-new-game-startup-and-header-title`).
