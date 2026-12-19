# Proposal

## Why

Al iniciar una nueva partida la experiencia está rota en varios puntos: tras confirmar el diálogo, la UI queda bloqueada con «Creando partida…» mientras el servidor completa de forma síncrona toda la creación (intro de dfrotz, entradas de introducción, primer save y estilización del turno 0), y solo entonces se abre el chat. La introducción aparece de golpe aunque el streaming esté activado, porque el cliente la recibe ya terminada. Además, con el streaming activado, cualquier error al enviar una acción se muestra como «Ya hay una operación en curso en esta partida.» porque el cliente convierte todo error en un `ApiError(409, code)`; en Advent (creación correcta, intro traducida) la primera acción muestra ese mensaje y la partida parece inservible, tapando el error real. Por último, el título del juego se muestra en la cabecera de la sección de la conversación en lugar de en la cabecera superior de la aplicación.

## What Changes

- La creación de partida pasa a ser asíncrona: `POST /sessions` responde 201 de inmediato con el identificador; la generación de la introducción (intérprete, entradas de introducción, save del turno 0 y estilización) se ejecuta como tarea en segundo plano con un estado por partida: `creating` → `ready` | `failed`.
- Nuevo endpoint SSE `GET /sessions/:id/intro` que transmite la introducción en streaming (eventos `token`, `final` y `error`) con buffer de repetición para suscriptores tardíos; `GET /sessions/:id` informa del estado de la partida.
- El cliente cierra el diálogo y abre la conversación inmediatamente tras Confirmar, con un indicador de «Creando partida…» dentro del chat y la entrada deshabilitada hasta que la introducción está lista; si el streaming está activado, la introducción se muestra como texto provisional en streaming y el evento final la sustituye.
- Corrección de la propagación de errores en el modo streaming: el código y estado HTTP reales del servidor se conservan hasta `messageFor`; el mensaje de «operación en curso» solo se muestra para un `busy` real; los eventos `error` del SSE incluyen el estado HTTP.
- El servidor registra la causa del fallo cuando un turno falla (hoy solo se registra la creación de partida), para poder diagnosticar errores como el de Advent.
- El título del juego se muestra en la cabecera superior de la aplicación (`div > header`); la cabecera de la conversación (`section > header`) conserva los ajustes pero deja de mostrar el `gameId`.
- **BREAKING** (contrato API interno cliente/servidor): `POST /sessions` deja de devolver `intro` en su respuesta y `SessionDetail` añade el campo `status`.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: el flujo de nueva partida abre la conversación al instante y espera en el chat con indicador de progreso; la introducción se recibe en streaming si el streaming está activado; los errores del modo streaming se informan con su código real (el aviso de operación en curso solo para `busy` reales); el título de la partida se muestra en la cabecera superior.
- `game-runtime`: la creación de partida es asíncrona y tiene un estado observable (`creating`, `ready`, `failed`) con limpieza y registro de fallos; la introducción del turno 0 puede transmitirse en streaming; los fallos de turno se registran en el servidor.

## Impact

- `server/src/web/game-routes.ts`: `POST /sessions` (respuesta inmediata + tarea en segundo plano), `GET /sessions/:id` (campo `status`), nuevo `GET /sessions/:id/intro` (SSE), eventos `error` del turno con estado HTTP, registro de fallos de turno.
- `server/src/store/repositories.ts` y documentos de partida: campo `status` (y motivo de fallo) en `PlaySessionDoc`.
- `server/src/game/turn-engine.ts` e `intro.ts`: conexión de los tokens de estilización (`onToken`) de la tarea de creación al stream de introducción.
- `server/src/index.ts`: al arrancar, marcar como fallidas las partidas atrapadas en `creating` (no hay tarea viva tras un reinicio).
- `client/src/App.tsx`: título de la partida en la cabecera superior; `createGame` abre la conversación sin esperar a la intro.
- `client/src/components/Conversation.tsx`: estado «creando» con indicador, suscripción al SSE de introducción y propagación de errores reales.
- `client/src/api.ts`, `client/src/sse.ts`, `client/src/i18n.ts`: nuevo cliente SSE de introducción, forma de errores con estado, textos nuevos.
- Tests: `server/test/game-routes*.integration.test.ts`, `server/test/repositories.integration.test.ts`, `client/src/App.test.tsx`, `client/src/components/Conversation.test.tsx`, `client/src/components/GameList.test.tsx`.
- Sin dependencias nuevas; no cambia la semántica de transacción turno + save.
