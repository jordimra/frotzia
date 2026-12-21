# Tasks

## 1. Servidor: heurística y prompt

- [x] 1.1 Crear `server/src/lang/conversational.ts` con la heurística pura `looksConversational(texto, idioma)` (D3): marcadores por idioma y conjunciones entre cláusulas sin mayúsculas ni diacríticos, punto y coma o dos o más comas, 60+ caracteres. Verificación: nuevo `server/test/conversational.test.ts` en verde (marcadores en los 6 idiomas, conjunciones, señales estructurales, comandos cortos como no conversacionales, prosa larga como conversacional).
- [x] 1.2 Ampliar `translationSystemPrompt` en `server/src/llm/translation-prompt.ts` con la cláusula de normalización de prosa (conservando abreviaturas y sintaxis del parser) y la de multientención (una alternativa por intención, nunca elegir en silencio) (D4). Verificación: actualizar `server/test/translation-prompt.test.ts` y dejarla en verde.

## 2. Servidor: resolución de la entrada

- [x] 2.1 En `server/src/lang/resolve-input.ts`: añadir `normalizationEnabled` a `ResolveInputOptions`; rama mismo-idioma con heurística y llamada al LLM; extraer a helper compartido la desambiguación, el colapso y el saneado final; relajar el descarte de candidatas (D7: solo duplicadas entre sí y ecos de la entrada); flag `normalizedFallback` en la variante `send`; fallback según D6 (`LlmUnavailableError` silencioso, límite/esquema inválido/error → envío directo con flag). Verificación: ampliar `server/test/resolve-input.test.ts` (prosa mismo-idioma → comando normalizado; comando corto → directo sin LLM; conmutador apagado → directo; `auto` + prosa → comando normalizado; `auto` + abreviatura → original; fallbacks; multientención → `clarify` con una candidata por intención; descarte relajado conservando candidatas iguales al comando principal) y dejarla en verde.

## 3. Servidor: sesión y rutas

- [x] 3.1 En `server/src/store/repositories.ts`: campo opcional `normalizationEnabled` en `PlaySessionDoc` y método `setNormalization` espejo de `setStyling` (D2). Verificación: `server/test/repositories.integration.test.ts` en verde (escritura del ajuste y lectura de documentos heredados como activado).
- [x] 3.2 Añadir el código `input_not_normalized` a `NoticeCode` en `server/src/game/notices.ts`. Verificación: `npm run build`.
- [x] 3.3 En `server/src/web/game-routes.ts`: aceptar `normalizationEnabled` en el cuerpo de alta (defecto `true`, los dos sitios de creación), exponerlo en `GET /sessions/:id`, aceptarlo en `PATCH /sessions/:id/settings` (sin 409), pasarlo a `resolveInput` en el turno y en la edición, y traducir `normalizedFallback` en `notice("input_not_normalized", "info", …)` dentro de `notices`. Verificación: ampliar `server/test/game-routes.integration.test.ts` (alta con la opción, PATCH del conmutador, exposición en GET, turno con fallback → aviso en `notices`) y dejarla en verde.

## 4. Cliente

- [x] 4.1 En `client/src/api.ts`: tipos de detalle de sesión y de `updateSettings`; en `client/src/i18n.ts`: claves nuevas (etiqueta y tooltip del conmutador, aviso `input_not_normalized`) en los 6 locales. Verificación: `client/src/i18n.test.ts` (paridad de claves) y `client/src/api.test.ts` en verde.
- [x] 4.2 En `client/src/session-prefs.ts`: `LastNewGameOptions` gana `normalizationEnabled` (valores heredados sin el campo se leen como `true`); en `client/src/api.ts`: `createSession` pasa la opción en el cuerpo de creación; en `client/src/App.tsx`: pasar la opción al crear; en `client/src/components/NewGameDialog.tsx` (la rejilla del diálogo vive aquí desde add-game-picker-to-new-game-dialog, no en `GameList.tsx`): `NewGameOptions` gana el campo, estado prellenado y casilla en la rejilla. Verificación: `client/src/session-prefs.test.ts`, `client/src/api.test.ts`, `client/src/App.test.tsx` y `client/src/components/NewGameDialog.test.tsx` en verde.
- [x] 4.3 En `client/src/components/Conversation.tsx`: conmutador junto al de estilización (`aria-pressed`, icono, `changeSetting({ normalizationEnabled })`) y renderizado del aviso `input_not_normalized` en `noticeText`. Verificación: `client/src/components/Conversation.test.tsx` y `npm run build` en verde.

## 5. Verificación integral

- [x] 5.1 Ejecutar las comprobaciones del repo: `npm test`, `npm run format`, `npm run lint` y `npm run build`. Verificación: todo en verde.

## Workflow follow-up

- Commit y push a `master`.
- Desplegar con `npm run deploy -- --skip-checks` y verificar `curl.exe http://servidor:1111/health` (200).
- Comprobación manual en producción: prosa conversacional mismo-idioma normalizada, conmutador de la conversación y del diálogo de nueva partida operativos.
- Archivar el cambio (`openspec archive add-input-normalization`) y sincronizar specs cuando el proyecto lo requiera.
