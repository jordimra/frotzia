# Tasks

## 1. Servidor: conservar la entrada original del turno

- [x] 1.1 `resolve-input.ts`: el resultado `send` expone `sanitizedInput` (la entrada del jugador saneada) en todas sus vías (envío directo, normalización mismo-idioma con fallback y traducción). Verificación: `server/test/resolve-input.test.ts` actualizado con aserciones de `sanitizedInput` en las vías send (verde en `npx vitest run --root server test/resolve-input.test.ts`).
- [x] 1.2 `turn-engine.ts` y `rollback.ts`: `runTurn` y `editTurn` aceptan `originalInput` opcional (D1) y persisten `input: originalInput ?? input`, `command: input`. Verificación: pruebas de integración del orquestador (entrada conservada cuando se pasa `originalInput`; `command` por defecto cuando se omite) en verde.
- [x] 1.3 `game-routes.ts`: la ruta de turno y la de edición pasan la entrada original a `runTurn`/`editTurn` (D2/D3) y `TurnRow`/`turnView` exponen `command`. Verificación: en `game-routes.integration.test.ts`, un turno normalizado persiste la entrada original y el comando normalizado, y el detalle de sesión expone `command`; aserción de edición traducida actualizada (`input` = texto editado, `command` = traducción). Suites de servidor en verde.

## 2. Cliente: comando enviado junto a la edición

- [x] 2.1 `api.ts` (`TurnView.command`) y `Conversation.tsx`: cuando `t.command !== t.input` y `t.number > 0`, mostrar el comando bajo el mensaje junto al control de edición con las clases de visibilidad por hover del icono de edición y `title` con el comando completo (D4/D5). Verificación: pruebas en `Conversation.test.tsx` (comando visible junto al edit cuando difiere; ausente cuando coincide; clases de visibilidad) en verde.

## 3. Verificación integral

- [x] 3.1 Ejecutar las comprobaciones del repo: `npm run format`, `npm run lint`, `npm run build` y `npm test` completo (servidor y cliente) en verde.

## Workflow follow-up

- Commit y push a `master`.
- Despliegue con `npm run deploy -- --skip-checks` y verificación de `curl.exe http://servidor:1111/health`.
- Comprobación manual en producción: prosa normalizada conserva la entrada escrita y el comando aparece al pasar el ratón junto al edit.
- Archivado del cambio con sync a las specs principales (`openspec archive`).
