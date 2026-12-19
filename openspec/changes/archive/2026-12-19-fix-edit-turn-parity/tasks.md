# Tasks

## 1. Servidor: estilización del turno editado

- [x] 1.1 `editTurn` recibe `TurnDeps` y la ruta de edición construye sus deps con `turnDepsOf` (settings efectivos, `gameLanguage`, `stylingFor`; design D1). Verificación: `npm run build` (TS estricto) en verde.
- [x] 1.2 Test de integración: la edición reejecuta el turno estilizado y validado (proveedor falso con estilización activa); con estilización desactivada o sin proveedor, la salida sigue en crudo. Verificación: el test pasa.

## 2. Servidor: SSE de la edición

- [x] 2.1 La ruta de edición admite `stream: true` y responde SSE con `token`/`turn`/`final`/`error` y replay en trozos sin LLM (design D2); sin el campo, responde JSON como hoy. Verificación: test de integración (edición streameada entrega trozos y `final`; la JSON sigue intacta).

## 3. Cliente: feedback y streaming de la edición

- [x] 3.1 `streamEdit` en `client/src/api.ts` con el mismo manejo SSE que `streamTurn`. Verificación: test en `api.test.ts`.
- [x] 3.2 `confirmEdit`: retiro optimista de los turnos a descartar, spinner `editPending` (`role="status"`, etiqueta `editInProgress` en los 6 idiomas, design D3/D4), streaming con provisional sustituido por el `final`, y `reload()` + error ante fallo. Verificación: tests en `Conversation.test.tsx` (spinner durante el proceso, provisional→final, error restaura) y coherencia i18n.

## 4. Verificación

- [x] 4.1 `npm run lint`, `npm run format:check` y `npm test` verdes (client y server).
- [x] 4.2 `openspec validate fix-edit-turn-parity --strict` en verde.

## Workflow follow-up

- Commit del cambio, archive con sync de specs y push.
- Desplegar con `node scripts/deploy.mjs` y verificar `curl.exe http://servidor:1111/health`.
