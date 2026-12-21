# Tasks

## 1. Helpers HTTP

- [ ] 1.1 Crear `server/src/web/reply-helpers.ts` con `parseOrReply`, `unknownGameReply`, `streamTurnReply`, el handler de curaduría de manifiesto parametrizado por campo y la llamada común a `resolveInput`. Verificación: `npm run build --workspace server` compila; los helpers con lógica propia (no delegación pura) tienen test unitario.

## 2. Migración de rutas

- [ ] 2.1 Sustituir los 17 bloques validación→400 de game/ifdb/settings/admin-routes por `parseOrReply`, conservando los códigos (`invalid_request`/`invalid_settings`) y mensajes. Verificación: los tests de rutas que cubren 400 pasan sin cambios.
- [ ] 2.2 Sustituir los nueve 404 `unknown_game` de `game-routes.ts` por `unknownGameReply`. Verificación: los tests de 404 de juegos pasan.
- [ ] 2.3 Unificar los bloques SSE de `POST /sessions/:id/turns` y `POST /sessions/:id/turns/:n/edit` en `streamTurnReply` (tokens → replay si no hubo tokens → `turn`/`final` → `error` con status). Verificación: `game-routes.integration` y `styling-turn.integration` (SSE) pasan.
- [ ] 2.4 Unificar los dos handlers de curaduría (`description`/`introInputs`) y las dos llamadas a `resolveInput` (turno y edición). Verificación: tests de curaduría de administración y de edición/turno pasan.

## 3. Verificación integral

- [ ] 3.1 Ejecutar `npx vitest run --root server`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate refactor-web-route-helpers --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
