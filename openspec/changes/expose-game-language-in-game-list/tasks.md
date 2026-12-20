# Tasks

## 1. Servidor: idioma y estado de confirmación en el listado

- [x] 1.1 Añadir `gameLanguage` (código ISO 639-1 o `null`) y `languageStatus` (`"confirmed"` o `"pending"`) a cada entrada de `GET /games` en `server/src/web/game-routes.ts`, leyendo `game.gameLanguage.code` y `game.status` del documento del catálogo. Verificación: tests de integración en `server/test/game-routes.integration.test.ts` — juego con idioma conocido devuelve su código y estado; juego sin idioma devuelve `null` y `pending`.

## 2. Documentación

- [x] 2.1 Actualizar `docs/api.md` (sección `GET /games`) con la nueva forma: `{ id, title, savesSupported, gameLanguage, languageStatus }`.

## 3. Verificación

- [x] 3.1 `npm run lint` y `npm run format:check` pasan sin cambios pendientes.
- [x] 3.2 Suite completa de servidor y cliente (`npm test`) pasa.
- [x] 3.3 `openspec validate expose-game-language-in-game-list --strict` pasa sin warnings.

## Workflow follow-up

- Sincronizar el delta spec con la spec principal y archivar el cambio cuando la implementación esté verificada (`openspec-sync-specs` / `openspec-archive-change`).
- Commit, push y despliegue con `node scripts/deploy.mjs` siguiendo el flujo acordado; verificar `curl.exe http://servidor:1111/health` tras el despliegue.
