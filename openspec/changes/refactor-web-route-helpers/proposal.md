# Proposal

## Why

`server/src/web/` repite los mismos bloques entre ficheros de rutas: 17 bloques literales de validación Zod → 400 con `safeParse` (`invalid_request` ×10 en `game-routes.ts`, ×3 en `ifdb-routes.ts`, ×3 en `settings-routes.ts`, ×1 en `admin-routes.ts`), nueve 404 `unknown_game` idénticos en `game-routes.ts`, un bloque SSE de ~35 líneas duplicado entre `POST /sessions/:id/turns` (891-926) y `POST /sessions/:id/turns/:n/edit` (1029-1060), dos handlers de curaduría del manifiesto casi clonados (~50 líneas cada uno; solo cambia el campo: `description` vs `introInputs`; 317-367 vs 378-430) y la misma llamada a `resolveInput` con ocho argumentos repetida en dos sitios (968-977 vs 1220-1229). Cada endpoint nuevo reescribe este boilerplate.

## What Changes

- Crear `server/src/web/reply-helpers.ts` con:
  - `parseOrReply(schema, value, errorCode)`: devuelve `{ ok, data }` o envía el 400 con el código correspondiente (`invalid_request`/`invalid_settings`).
  - `unknownGameReply()`: el 404 `unknown_game` compartido.
  - `streamTurnReply(...)`: la secuencia SSE compartida (inicio → tokens → replay de chunks si no hubo tokens → `turn`/`final` → `error` con status).
  - Handler de curaduría genérico de campos del manifiesto (`description`/`introInputs`): cola serializada, lectura, fusión de la entrada, escritura atómica, recarga del catálogo y errores comunes.
  - Extracción de la llamada común a `resolveInput` que usan turno y edición.
- Sustituir las copias en los sitios de llamada. Sin cambio de respuestas: mismos códigos, cuerpos y mensajes.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: refactor puro; la API HTTP mantiene comportamiento idéntico. El cambio declara `skip_specs: true`.)

## Impact

- **Servidor**: `server/src/web/{game,ifdb,settings,admin}-routes.ts` y nuevo módulo de helpers.
- **Tests**: los tests de rutas existentes deben pasar sin cambios (ya cubren 400/404/SSE); solo se añaden tests directos de helpers si alguno contiene lógica propia.
