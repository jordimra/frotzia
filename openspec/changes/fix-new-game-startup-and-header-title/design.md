# Design

## Context

Ver proposal.md (motivación) y las specs delta de `chat-interface` y `game-runtime` (contrato). Estado actual relevante:

- `POST /sessions` (`server/src/web/game-routes.ts`) ejecuta de forma síncrona toda la creación dentro de `pool.run`: lanzar dfrotz, consumir la intro, enviar `introInputs`, `startGame` (save del turno 0 + estilización LLM del turno 0) y solo entonces responde 201 con `intro`. El cliente (`App.createGame`) espera esa respuesta con el diálogo `NewGameDialog` bloqueado («Creando partida…») y luego `Conversation` monta y trae el turno 0 ya terminado por `GET /sessions/:id`: la intro nunca se ve en streaming.
- El lock del pool (`ProcessPool.run`) marca la partida ocupada (`creating`/`busy`) durante toda la creación; cualquier petición concurrente recibe 409 `busy`.
- En el cliente, `Conversation.runInput` convierte **todo** error del modo streaming en `new ApiError(409, streamError)` (tanto la respuesta no-OK como el evento SSE `error`), y `messageFor` mapea `err.status === 409 || err.code === "busy"` a `dict.busy`. Resultado: cualquier error de un turno (traducción LLM, stylization, save fallido — el cuerpo de un turno fallido ni siquiera lleva campo `error`) se muestra como «Ya hay una operación en curso en esta partida.», que es exactamente el síntoma de Advent. El servidor, además, solo registra en log la creación de partida, no los fallos de turno, así que la causa real es indistinguible desde el cliente.
- El título del juego se pinta en el `<header>` de `<section>` (`Conversation`), no en el `<header>` superior de la aplicación (`App`).
- Existe un arnés de integración HTTP con dfrotz real y Advent (`server/test/game-routes.dfrotz.integration.test.ts`) para reproducir y diagnosticar.

## Goals / Non-Goals

**Goals:**

- Creación asíncrona con estado observable y chat abierto de inmediato tras confirmar el diálogo.
- Intro del turno 0 entregable en streaming SSE con la misma semántica que los turnos (token → provisional, final → sustitución).
- Errores de entrada propagados con su código/estado reales; `busy` solo para ocupación real.
- Título de la partida en la cabecera superior de la aplicación.
- Diagnóstico posible de fallos de turno (log con partida y motivo).

**Non-Goals:**

- No cambia la semántica transaccional turno + save ni el modelo de datos de turnos/saves.
- No se toca la app de desarrollo `/dev/sessions` (`server/src/web/app.ts`), solo de desarrollo.
- No se añade streaming de la salida cruda de dfrotz en vivo durante la intro (el provisional sigue siendo texto estilizado o reproducción en trozos, como los turnos).
- No se rediseñan los mensajes de error existentes ni se añaden códigos nuevos al servidor.

## Decisions

### D1. Creación asíncrona: respuesta inmediata + tarea en segundo plano + campo `status`

- `PlaySessionDoc` gana `status: "creating" | "ready" | "failed"` y `statusError?: string` (código identificable del fallo: `intro_not_reached`, `spawn_failed`, `global_limit`, `creation_lost`, …). En documentos heredados sin campo, la lectura lo interpreta como `ready` (sin migración de datos).
- `POST /sessions` valida, crea el documento (`status: "creating"`), crea el directorio de saves y responde 201 `{ id, gameId, playerLanguage, stylingEnabled, savesSupported }` **sin** `intro` (cambio de contrato interno ya marcado como BREAKING en el proposal). La preparación existente (intérprete → intro → `introInputs` → `startGame`) se lanza como tarea no awaitada que:
  - al terminar ok: guarda el resultado del turno 0 y pone `status: "ready"`;
  - al fallar: registra el motivo con `console.error` (patrón ya usado en la creación), pone `status: "failed"` + `statusError`, y borra el directorio de saves; el documento se conserva para que el cliente muestre el error y el usuario pueda borrar la partida.
- La tarea sigue usando `pool.run`, de modo que durante la preparación la partida está ocupada para el lock (409 en peticiones concurrentes): el cliente deshabilita la entrada, el servidor lo respalda.
- Al arrancar el servidor (`index.ts`), las partidas que queden en `creating` se marcan `failed` con `statusError: "creation_lost"`: tras un reinicio no hay tarea viva que las complete.
- Alternativa considerada: mantener la creación síncrona y que el cliente abra el chat y espere con polling a `GET /sessions/:id`. Descartada: el diálogo seguiría bloqueado o el chat esperaría a ciegas, y de todos modos hace falta un canal de eventos para el streaming de la intro (D2).

### D2. Endpoint SSE de introducción con buffer de repetición

- Nuevo `GET /sessions/:id/intro?stream=1|0` (autenticado por cookie; GET no requiere CSRF) en `game-routes.ts`, con el mismo patrón `startSse` que el turno.
- Registro en memoria por partida (`Map<sid, IntroStream>`) con los eventos ya emitidos (`token`/`final`/`error`) y los suscriptores activos. La tarea de D1 emite hacia él: `token` desde el `onToken` de la estilización del turno 0 (ya existe el cableado `turnDepsOf(..., onToken)`), `final` con la vista del turno 0 persistido y sus avisos, o `error` con `{ status, error, message }`.
- Suscripción tardía: se reenvía el buffer y luego se enlaza en vivo; si la preparación ya terminó, se responde de inmediato con el terminal (turno 0 desde BD si `ready`, error si `failed`).
- `stream=1`: si la estilización no produjo tokens (sin LLM o sin estilización), se reproduce la salida final en trozos antes de `final` (reutilizando `chunkText` y `STREAM_REPLAY_DELAY_MS`). `stream=0`: solo `final` (o `error`).
- El cliente añade `streamIntro(id, stream, handlers)` en `api.ts` reutilizando `splitSseEvents` y el patrón de `streamTurn`.
- Alternativa considerada: reutilizar el SSE de turnos con un turno ficticio. Descartada: la creación no es un turno del usuario y la confusión de contratos no compensa.

### D3. Cliente: chat inmediato, espera dentro del chat e intro en streaming

- `App.createGame`: la respuesta de `POST /sessions` ya es rápida; se guardan las preferencias (`session-prefs`), se aplica `updateSettings` (con el manejo de error actual) y se hace `setView({ kind: "conversation", id })` sin esperar nada más. `NewGameDialog` deja de quedar bloqueado con `pending` largo: se cierra al confirmar (el `pending` solo cubre el POST rápido).
- `Conversation` lee `detail.status`:
  - `creating`: muestra el chat con indicador de progreso (`role="status"`, spinner + texto `dict.creatingGame`), entrada deshabilitada, y abre el SSE de intro (`stream` según la preferencia de la partida). Los `token` se acumulan en `provisional` (solo si el streaming está activado; si no, se ignoran), `final` dispara `reload()` (patrón `applyResult`) y deja la partida jugable, `error` muestra el error con `messageFor` y deja la entrada deshabilitada.
  - `ready`: comportamiento actual (turnos desde `GET`).
  - `failed`: banner de error con el mensaje de `statusError` vía `messageFor` y entrada deshabilitada; el usuario puede borrar la partida desde el panel.
- El indicador de espera reutiliza las clases/roles ya usados por `styling-progress` (ganchos de test existentes).

### D4. Propagación real de errores en el modo streaming

- Servidor: el evento SSE `error` del turno incluye el estado HTTP que se habría respondido (`{ ...body, status }`); los cuerpos de turno fallido ya no quedan sin `error` para el cliente.
- Cliente: `StreamHandlers.onError` pasa a recibir `(status, code)`; `streamTurn` usa `res.status` en la respuesta no-OK; `runInput` lanza `new ApiError(status, code)` en lugar de fijar 409.
- `messageFor`: el mensaje `dict.busy` solo se muestra cuando `err.code === "busy"`; el resto de códigos mantienen su mapeo específico y el genérico como último recurso. Se elimina el barrido `err.status === 409` (un 409 que no sea `busy`, p. ej. `not_confirmed`, no debe parecer ocupación).

### D5. Registro de fallos de turno (diagnóstico)

- En `game-routes.ts`, cuando un turno (o edición/reinicio) falla, registrar con `console.error` la partida (`sid`), el `reason` y el `detail` del resultado, igual que ya se hace con los fallos de creación. Esto hace verificable el diagnóstico del síntoma de Advent sin depender de una reproducción interactiva.

### D6. Título en la cabecera superior

- `App` mantiene `activeTitle: string | null`: se fija al abrir una partida del panel (desde el `title` del resumen de sesión) y al crear una (desde el `title` del juego del catálogo por `gameId`). La cabecera superior lo muestra tras el botón del panel (`truncate`, tipografía de la que usaba `Conversation`).
- `Conversation` deja de pintar `detail.gameId` en su `<header>`; los ajustes (idioma, estilización, streaming) se quedan en la cabecera de la conversación.
- `dict.untitled` ya existe como respaldo si el título llegara vacío.

## Risks / Trade-offs

- [El buffer del stream de intro es en memoria y se pierde al reiniciar] → Las partidas atrapadas en `creating` se marcan `failed` al arrancar (D1); el cliente muestra el error y permite borrar la partida.
- [Partidas `failed` visibles en el listado hasta que el usuario las borre] → Asumido: mostrar el error en el chat es más transparente que desaparecer la partida; el borrado ya existe y está confirmado.
- [El contrato de `POST /sessions` cambia] → Cliente y servidor se despliegan juntos (mismo repo); se actualizan tipos y tests en el mismo cambio.
- [La preparación asíncrona hace invisible un fallo que hoy se ve en el diálogo] → El estado `failed` + `statusError` se informa en el chat y se registra en log (D1/D5); el síntoma de Advent queda diagnosticable.
- [Doble candido: cliente deshabilita entrada durante `creating` y el pool responde 409] → Defensivo y coherente: el servidor manda, el cliente da feedback inmediato.

## Migration Plan

1. Despliegue conjunto cliente + servidor (mismo artefacto); no hay migración de datos (`status` ausente se interpreta como `ready`).
2. Rollback: revertir el cambio; la creación síncrona vuelve a funcionar sin datos huérfanos (los documentos con `status` quedan inertes).

## Open Questions

- La causa raíz concreta del fallo del primer turno en Advent (traducción, estilización o save) se identificará con la tarea de diagnóstico (reproducción con el arnés dfrotz + log de D5); el arreglo específico depende de ese hallazgo, pero no cambia el contrato ni las tareas de este cambio.
