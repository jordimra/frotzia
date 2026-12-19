# Tasks

## 1. Servidor: resolución de la entrada editada

- [x] 1.1 `runEdit` resuelve la entrada con `resolveInput` antes del rollback (design D1): `rejected` mapea su estado y cuerpo como `handleInput` (D2); `clarify` responde 200 con `{ kind: "clarify", alternatives }`; `send` reejecuta `translation.command` y suma sus avisos a los `notices`. Verificación: `npm run build` (TS estricto) en verde.
- [x] 1.2 Tests sin dfrotz en `game-routes.integration.test.ts`: edición ambigua → 200 `clarify` y la partida no cambia (activeTurn y nº de turnos intactos, sin rollback); fallo de traducción → 422; cupo agotado → 429; edición ambigua con `stream: true` → evento `final` con el cuerpo de desambiguación. Verificación: los tests pasan.
- [x] 1.3 Test gateado en `game-routes.dfrotz.integration.test.ts`: editar con una entrada en el idioma del jugador (difiere del del juego) reejecuta el comando traducido y lo persiste. Verificación: el test pasa (suite gateada por DFROTZ_PATH; en Windows la suite se salta).

## 2. Cliente: desambiguación de la edición

- [x] 2.1 `EditOutcome = EditResult | ClarifyResult` en `client/src/api.ts` para `api.editTurn` y el `final` de `streamEdit`. Verificación: test en `api.test.ts`.
- [x] 2.2 `confirmEdit`: si el resultado es `clarify`, muestra las alternativas sin recargar y sin avisos; el spinner y el retiro optimista se liberan en `finally`. Verificación: tests en `Conversation.test.tsx` (JSON y streaming).

## 3. Verificación

- [x] 3.1 `npm run lint`, `npm run format:check` y `npm test` verdes (client y server).
- [x] 3.2 `openspec validate fix-edit-input-translation --strict` en verde.

## Workflow follow-up

- Commit del cambio, archive con sync de specs y push.
- Desplegar con `node scripts/deploy.mjs` y verificar `curl.exe http://servidor:1111/health`.
