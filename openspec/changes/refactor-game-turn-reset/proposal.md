# Proposal

## Why

La lógica de «reset del historial de la partida» está repartida y parcialmente duplicada: la secuencia transaccional `deleteAfter` (turnos + saves) → inserción del save/turno base → `advanceVersion` con `VersionConflictError` aparece en `restartGame` (`lifecycle.ts:137-171`), `rollbackTo` (`rollback.ts:70-80`) y `replaceHistoryWithBase` (`repositories.ts:628-661`, que además inlinea la guarda de versión en vez de reutilizar `advanceVersion`), y comparte su parte de inserción+avance con `persistTurn` (`turn-engine.ts:221-269`). Además: `Interpreter.start` + construcción del objeto `LiveGame` se triplica (`restore.ts:38-52`, `lifecycle.ts:94-111` y `prepareSession` en `game-routes.ts`), `RestartOptions` (`lifecycle.ts:22-34`) es `RestoreOptions` (`restore.ts:12-22`) más `introInputs`, y `(deps.now ?? (() => new Date()))()` se inlinea en cinco sitios.

## What Changes

- Extraer el núcleo transaccional compartido: truncado de historial (turnos + saves), inserción del turno 0 con su save y avance versionado. `replaceHistoryWithBase` deja de inlinear la guarda de versión y la reutiliza; `persistTurn` reutiliza la parte de inserción+avance que encaje sin truncado.
- Crear un builder único de `LiveGame` que centralice `Interpreter.start` + construcción del objeto (tres sitios de llamada).
- Unificar `RestartOptions`/`RestoreOptions` (una sola interfaz base con `introInputs` opcional).
- Normalizar `now` una vez por deps en lugar de inlinearlo en cada llamada.
- Sin cambio de comportamiento: mismas transacciones, mismos errores, mismo versionado optimista.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: refactor puro; los requisitos de `save-persistence` y `game-runtime` se mantienen. El cambio declara `skip_specs: true`.)

## Impact

- **Servidor**: `server/src/game/{lifecycle,rollback,restore,turn-engine,rehydrate}.ts`, `server/src/store/repositories.ts`, `server/src/web/game-routes.ts`.
- **Tests**: `turn-engine.integration`, `save-cycle.integration`, `rehydrate.integration`, `session-ops.integration`, `repositories.integration` y las suites dfrotz deben pasar sin cambios.
- **Interacción**: conviene aplicarlo después de `refactor-repository-setters` (M10), que extrae la guarda de versión.
