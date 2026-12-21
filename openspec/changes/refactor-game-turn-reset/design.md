# Design

## Context

Ver proposal.md — Why. Estado verificado: `restartGame` (`lifecycle.ts:137-171`) hace `deleteAfter(-1)` de turnos y saves, inserción opcional de save + turno 0 y `advanceVersion(activeTurn: 0)`; `rollbackTo` (`rollback.ts:70-80`) hace `deleteAfter(toTurn)` + `advanceVersion(toTurn)`; `replaceHistoryWithBase` (`repositories.ts:628-661`) hace `deleteMany` completo, inserta save + turno 0 e inlinea la guarda de versión (no llama a `advanceVersion`); `persistTurn` (`turn-engine.ts:221-269`) inserta save (opcional) + turno + glosario y `advanceVersion`, sin truncado. `LiveGame` se construye en `restore.ts:46-52`, `lifecycle.ts:105-111` y `prepareSession` de `game-routes.ts`. `RestartOptions` (`lifecycle.ts:22-34`) = `RestoreOptions` (`restore.ts:12-22`) + `introInputs`.

## Goals / Non-Goals

**Goals:**

- Los invariantes del reset de historial (truncado, inserción del turno base, avance versionado) viven en un único sitio; la guarda optimista se reutiliza en vez de inlinearse.
- Construcción única de `LiveGame`; interfaz de opciones unificada; `now` normalizado.

**Non-Goals:**

- No cambiar la semántica de transacciones, códigos de error ni avisos (notices).
- No refactorizar `deleteGame` (borrado atómico, secuencia distinta) ni la orquestación de `editTurn`.
- No tocar `ProcessPool` ni el intérprete dfrotz.

## Decisions

1. **Guarda de versión**: `replaceHistoryWithBase` delega el avance en `playSessions.advanceVersion` (misma semántica `$inc` + `VersionConflictError`). Si `refactor-repository-setters` (M10) ya está aplicado, se reutiliza su helper de guarda; si no, la extracción se hace dentro de este cambio.
2. **Módulo nuevo `server/src/game/history.ts`**:
   - `truncateHistory(repos, sessionId, afterNumber, tx)`: `turns.deleteAfter` + `saves.deleteAfter`. Equivalencia a verificar en tests: para un reset completo, `deleteAfter(-1)` equivale al `deleteMany` actual de `replaceHistoryWithBase` porque los números de turno y save son ≥ 0; si algún fixture antiguo incumpliese ese invariante, se conserva `deleteMany` con comentario explícito.
   - `insertBaseTurn(repos, sessionId, { rawOutput, saveBytes?, now }, tx)`: inserta el save (si hay bytes) y el turno 0, y devuelve `saveId`. Lo usan `restartGame` y `replaceHistoryWithBase`.
   - `persistTurn` NO se fuerza a usar `insertBaseTurn`: su documento de turno incluye `input`/`command`/`styledOutput`/`fallbackReason` y además inserta glosario. Solo reutiliza `advanceVersion` (ya lo hace). La compartición real de `persistTurn` es la guarda (decisión 1), no la inserción.
3. **Builder de `LiveGame`**: `makeLiveGame(started, { story, saveVerb, saveDir, savesSupported })` en `turn-engine.ts` (donde vive el tipo `LiveGame`). Sitios de llamada: `restore.ts`, `lifecycle.ts` (restart) y `prepareSession` de `game-routes.ts`.
4. **Opciones**: `RestartOptions extends RestoreOptions { readonly introInputs?: readonly string[] }`; `RestoreOptions` sigue exportándose como base (lo consumen `rollback.ts` y `rehydrate.ts`).
5. **`now`**: helper `resolveNow(deps)` en `game/` (`deps.now ?? (() => new Date())`); los call sites hacen `const now = resolveNow(deps)` una vez. Firmas de `LifecycleDeps`, `RollbackDeps` y `TurnDeps` no cambian (siguen siendo opcionales para tests).

## Risks / Trade-offs

- [Las transacciones son sensibles: un refactor erróneo rompe reinicio, rollback o importación de saves] → Mitigación: las suites de integración ya las cubren (`turn-engine`, `save-cycle`, `rehydrate`, `session-ops`, dfrotz-*); no se cambia ninguna aserción.
- [Helpers con demasiados parámetros] → Mitigación: firmas mínimas y un ejemplo de uso documentado en la cabecera de `history.ts`.
- [Dependencia de orden con M10] → No es bloqueante: si M06 se aplica primero, la guarda se extrae aquí y M10 la reutiliza después.

## Migration Plan

Despliegue único (refactor interno); rollback por revert. Sin impacto en datos ni en API.
