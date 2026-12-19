# Tasks

## 1. Servidor: candidatas genuinamente distintas

- [x] 1.1 Prompt de traducción con criterio de distinción en `openai-compatible.ts` y `ollama-provider.ts` (design D1): `ambiguous` solo con interpretaciones genuinamente distintas (sinónimos y paráfrasis de la misma intención no cuentan) y `alternatives` sin ecos de la entrada ni paráfrasis. Verificación: `npm run build` en verde.
- [x] 1.2 `resolveInput`: clave de comando normalizada, descarte de duplicados y de las iguales al comando principal o a la entrada saneada (D2) y colapso al camino de envío con menos de dos candidatas distintas (D3). Verificación: `npm run build` en verde.
- [x] 1.3 Tests: `resolve-input.test.ts` (descarte de ecos y duplicados; colapso con menos de dos; `ambiguous` con candidatas vacías envía el comando principal) y `game-routes.integration.test.ts` (cuerpo `clarify` filtrado; colapso sin `clarify`). Verificación: los tests pasan.

## 2. Verificación

- [x] 2.1 Prueba empírica contra el relay del usuario con la entrada real («mirar arroyo», juego `en`, escritura `es`): la respuesta debe traer `ambiguous: false` o candidatas genuinamente distintas (si el relay no es alcanzable, se documenta y se omite).
- [x] 2.2 `npm run lint`, `npm run format:check` y `npm test` verdes (client y server).
- [x] 2.3 `openspec validate fix-redundant-ambiguity-options --strict` en verde.

## Workflow follow-up

- Commit del cambio, archive con sync de specs y push.
- Desplegar con `node scripts/deploy.mjs` y verificar `curl.exe http://servidor:1111/health`.
