# Tasks

## 1. Servidor: idioma del juego por partida

- [x] 1.1 Modelo y repositorios: `PlaySessionDoc.gameLanguage` opcional (heredados se leen como `auto` con helper único), `setGameLanguage` espejo de `setPlayerLanguage`, y la creación persiste el valor validado (design D1). Verificación: `npm run build` (TS estricto) en verde.
- [x] 1.2 Rutas: `createBody` con `gameLanguage` (default `auto`), respuesta de creación y detalle lo exponen; `settingsBody` + PATCH lo aceptan (design D3); helper de idioma efectivo (D2) usado por la ruta de turnos, la de edición y `prepareSession`. Verificación: `npm run build` en verde.
- [x] 1.3 Tests sin dfrotz en `game-routes.integration.test.ts`: crear con `gameLanguage` lo persiste y el detalle lo expone; heredados sin campo se leen como `auto`; PATCH lo cambia y un valor inválido responde 400; con override distinto del del juego la traducción usa el idioma efectivo (traductor falso comprueba `ctx.gameLanguage`) y con `playerLanguage` igual al override se envía sin llamar al LLM. Verificación: los tests pasan.

## 2. Cliente: selectores de idioma del juego

- [x] 2.1 `api.ts`: `SessionDetail.gameLanguage`, `createSession` y `updateSettings` con el campo; `session-prefs.ts`: `LastNewGameOptions.gameLanguage`. Verificación: tests de `api.test.ts` y `session-prefs.test.ts`.
- [x] 2.2 `NewGameDialog.tsx`: selector junto al de escritura (default `auto`, prellenado desde últimas opciones) y `App` lo propaga al crear. Verificación: tests en `App.test.tsx` (el diálogo se ejercita a través de la app).
- [x] 2.3 `Conversation.tsx`: selector en los ajustes junto al idioma de escritura (deshabilitado con `busy`, vía `changeSetting`). Verificación: tests de `Conversation.test.tsx`.
- [x] 2.4 `i18n.ts`: clave `gameLanguage` en los 6 idiomas. Verificación: test de coherencia de i18n.

## 3. Verificación

- [x] 3.1 `npm run lint`, `npm run format:check` y `npm test` verdes (client y server).
- [x] 3.2 `openspec validate add-session-game-language --strict` en verde.

## Workflow follow-up

- Commit del cambio, archive con sync de specs y push.
- Desplegar con `node scripts/deploy.mjs` y verificar `curl.exe http://servidor:1111/health`.
