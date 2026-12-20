# Tasks

## 1. Servidor: catálogo de avisos y resolución de entrada

- [x] 1.1 En `server/src/game/notices.ts` retirar `game_language_unknown` de `NoticeCode` y añadir `game_language_detected`. Verificación: `tsc`/lint sin referencias rotas; los tests que enumeren códigos siguen verdes.
- [x] 1.2 En `server/src/lang/resolve-input.ts` dejar de emitir el aviso: retirar el campo `notices` del resultado `send` (ya no hay ningún aviso que emitir) y la rama `gameCode === null` que lo añadía (la entrada se sigue enviando sin traducir). Verificación: actualizar `server/test/resolve-input.test.ts` (el caso «idioma desconocido» ya no espera `notices: ["game_language_unknown"]`).

## 2. Servidor: señal de detección y cableado de rutas

- [x] 2.1 En `server/src/game/language-observer.ts`, `observeGameOutput` informa si el código de idioma cambió (comparar `code` antes/después de `updateGameLanguage`; los retornos tempranos y el `catch` dan «sin cambio»). Verificación: tests de `language-observer` para null→código (cambia), mismo código pending→confirmed (no cambia) y juego confirmado/manual (no cambia).
- [x] 2.2 En `handleInput` (`server/src/web/game-routes.ts`): retirar `translationNotices` (ya no existe en la resolución) y, tras `runTurn`, si `observeGameOutput` informa cambio de código, añadir el aviso `game_language_detected` (severidad `info`, turno en que ocurrió) al ensamblado de `notices`. Verificación: test de integración en `game-routes.integration.test.ts` — turno que provoca detección devuelve el aviso; turno sin cambio de código no lo devuelve.
- [x] 2.3 En la ruta de edición (`game-routes.ts`): retirar el ensamblado de `resolutionNotices` (la resolución ya no trae avisos). Verificación: los tests de edición siguen verdes.
- [x] 2.4 En la intro (`game-routes.ts`): capturar el resultado de `observeGameOutput` (tras el turno 0) y, si cambió el código, incluir el aviso `game_language_detected` en el `final` del stream de intro en vivo (ampliar el dato que publica `introStreams.publish`). Verificación: test de integración/intro — la detección en turno 0 hace que el `final` lleve el aviso.

## 3. Cliente: mensaje legible y aviso de intro

- [x] 3.1 En `client/src/i18n.ts` añadir la clave del mensaje legible de `game_language_detected` en los seis idiomas (mensaje genérico, sin el idioma concreto). Verificación: `client/src/i18n.test.ts` — todos los idiomas tienen la clave y su texto propio.
- [x] 3.2 En `client/src/components/Conversation.tsx`, `noticeText` muestra el mensaje legible de `dict` para `game_language_detected` y mantiene el formato actual (`Aviso (N): código`) para el resto. Verificación: test de `Conversation.test.tsx` — el aviso se muestra con el mensaje traducido, no con el código.
- [x] 3.3 Entregar los avisos de la intro en el cliente: el `final` del stream de intro lleva `notices` (ajustar el tipo en `client/src/api.ts` si hace falta) y el handler `onFinal` de la intro los muestra (además del `refresh` actual). Verificación: test de `Conversation.test.tsx` — un `final` de intro con `game_language_detected` muestra el aviso.

## 4. Verificación

- [x] 4.1 `npm run lint` y `npm run format:check` pasan sin cambios pendientes.
- [x] 4.2 Suite completa de servidor y cliente (`npm test`) pasa; revisar `e2e/` por si referencia `game_language_unknown` y actualizarlo.
- [x] 4.3 `openspec validate notify-detected-game-language --strict` pasa sin warnings.

## Workflow follow-up

- Sincronizar los tres deltas con las specs principales y archivar el cambio cuando la implementación esté verificada (`openspec-sync-specs` / `openspec-archive-change`).
- Commit, push y despliegue con `node scripts/deploy.mjs` siguiendo el flujo acordado; verificar `curl.exe http://servidor:1111/health` tras el despliegue.
