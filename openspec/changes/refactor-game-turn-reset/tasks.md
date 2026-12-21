# Tasks

## 1. Invariantes compartidos del historial

- [ ] 1.1 Crear `server/src/game/history.ts` con `truncateHistory` e `insertBaseTurn` según design.md (Decisiones 1 y 2), incluida la comprobación de la equivalencia `deleteAfter(-1)` ↔ `deleteMany` para el reset completo. Verificación: `repositories.integration.test.ts` y `save-cycle.integration.test.ts` pasan.
- [ ] 1.2 Migrar `restartGame` (lifecycle.ts) y `rollbackTo` (rollback.ts) a los helpers de truncado + avance versionado, y `replaceHistoryWithBase` a `insertBaseTurn` + guarda compartida (deja de inlinear el guardado de versión). Verificación: `session-ops.integration.test.ts`, `turn-engine.integration.test.ts` y las suites dfrotz pasan sin cambiar aserciones.

## 2. LiveGame y opciones

- [ ] 2.1 Crear el builder `makeLiveGame` en `turn-engine.ts` y usarlo en `startFromSave` (restore.ts), `restartGame` (lifecycle.ts) y `prepareSession` (game-routes.ts). Verificación: `rehydrate.integration.test.ts` y `dfrotz-recovery.integration.test.ts` pasan.
- [ ] 2.2 Unificar opciones (`RestartOptions extends RestoreOptions` con `introInputs` opcional) y normalizar `now` con `resolveNow` en lifecycle, rollback y turn-engine. Verificación: `npm run build --workspace server` compila y las suites de la sección 1 siguen en verde.

## 3. Verificación integral

- [ ] 3.1 Ejecutar `npx vitest run --root server`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate refactor-game-turn-reset --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
