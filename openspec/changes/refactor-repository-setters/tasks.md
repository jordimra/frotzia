# Tasks

## 1. Refactor de repositorios

- [ ] 1.1 Crear el genérico interno `setField` tipado por colección y campo y usarlo en los setters monótonos de `playSessions` (7), `users` (`setUiLanguage`, `setAdmin`), `games` (`setDisabled`) y, si encajan con el patrón, `touch`/`setFinished`/`setStatus`; las firmas públicas no cambian. Verificación: `repositories.integration.test.ts` pasa sin cambios.
- [ ] 1.2 Extraer el helper de guarda de versión optimista (`updateOne({_id, version})` + `VersionConflictError`) y hacerlo reutilizable por `advanceVersion` y `replaceHistoryWithBase` (esta última deja de inlinear la guarda). Verificación: los tests de conflicto de versión (`session-ops.integration`, `save-cycle.integration`) pasan.

## 2. Verificación integral

- [ ] 2.1 Ejecutar `npx vitest run --root server`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate refactor-repository-setters --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
