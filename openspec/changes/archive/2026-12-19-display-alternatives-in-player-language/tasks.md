# Tasks

## 1. Servidor: alternativas en pares

- [x] 1.1 `TranslationResultSchema.alternatives` como `Array<{ command, display }>` (design D1); `TRANSLATION_SCHEMA` estricto y prompt de traducción con el idioma del jugador en `openai-compatible.ts` y `ollama-provider.ts` (D2). Verificación: `npm run build` (TS estricto) en verde.
- [x] 1.2 `resolveInput` devuelve `clarify` con pares, rellenando un `display` vacío con `command` (D3). Verificación: `resolve-input.test.ts` actualizado y en verde.
- [x] 1.3 `turnBody.resolved` + `handleInput`: entrada resuelta se sanea y se envía directa sin traducción; meta-comandos inalterados (D4). Verificación: `npm run build` en verde.
- [x] 1.4 Tests sin dfrotz: `game-routes.integration.test.ts` (clarify con pares en el cuerpo; `resolved: true` no llama al traductor; resuelta vacía/demasiado larga → 400) y fixtures con `alternatives` en string en `resolve-input.test.ts` y `runtime-settings.integration.test.ts`. Verificación: los tests pasan.

## 2. Cliente: pintura y envío resuelto

- [x] 2.1 `ClarifyResult.alternatives` en pares; `postTurn` y `streamTurn` con parámetro `resolved` (D5). Verificación: `api.test.ts`.
- [x] 2.2 `Conversation`: los botones muestran `display || command`; al pulsar envían `command` con `resolved: true` (vía de turno y de stream). Verificación: `Conversation.test.tsx` (fixtures en pares).

## 3. Verificación

- [x] 3.1 `npm run lint`, `npm run format:check` y `npm test` verdes (client y server).
- [x] 3.2 `openspec validate display-alternatives-in-player-language --strict` en verde.

## Workflow follow-up

- Commit del cambio, archive con sync de specs y push.
- Desplegar con `node scripts/deploy.mjs` y verificar `curl.exe http://servidor:1111/health`.
