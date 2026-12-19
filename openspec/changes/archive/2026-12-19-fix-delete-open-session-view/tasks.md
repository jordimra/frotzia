# Tasks

## 1. Fix en la vista de borrado

- [x] 1.1 `App.deleteGame`: tras un borrado correcto, si la partida eliminada es la visualizada (`view.kind === "conversation" && view.id === id`), resetear `view` a `{ kind: "list" }` y limpiar `activeTitle`. Verificación: `npm run build` (TS estricto de client y server) en verde.
- [x] 1.2 Test en `App.test.tsx`: borrar la partida abierta (abrir su fila, confirmar el diálogo) devuelve al estado vacío (`dict.chooseGame` en el `uiLanguage` del test) y la conversación deja de renderizarse. Verificación: el test pasa.
- [x] 1.3 Test de regresión en `App.test.tsx`: borrar una partida distinta de la abierta conserva la conversación en curso. Verificación: el test pasa.

## 2. Verificación

- [x] 2.1 `npm run lint`, `npm run format:check` y `npm test` verdes (client y server).
- [x] 2.2 `openspec validate fix-delete-open-session-view --strict` en verde.

## Workflow follow-up

- Commit del cambio, archive con sync de specs y push.
- Desplegar de nuevo con `node scripts/deploy.mjs` (el fix no está en el deploy en curso) y verificar `curl.exe http://servidor:1111/health`.
