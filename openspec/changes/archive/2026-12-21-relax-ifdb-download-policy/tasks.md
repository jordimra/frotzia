# Tasks

## 1. Servidor: política alineada con los datos reales de IFDB

- [x] 1.1 `server/src/ifdb/download.ts`: `normalizeHost` (minúsculas + prefijo `www.` inicial fuera, también en las entradas de la allowlist al comparar), `resolveDownloadUrl` (upgrade `http`→`https` para host permitido; otros esquemas rechazados), `isAllowedUrl` redefinido sobre la resolución, y `normalizeFormat` con sinónimos `zcode`→`z-code` / `zmachine`→`z-machine` en `downloadRejection`; `fetchStoryFile` resuelve la URL inicial y cada redirección con `resolveDownloadUrl` (design D1–D4). Verificación: `npm run build` (workspace server) verde.
- [x] 1.2 `server/test/ifdb.test.ts`: actualizar los casos de `isAllowedUrl` (`http://ifarchive.org/a` → true por el upgrade; `sub.ifarchive.org` sigue false), añadir casos de variantes de formato (`zcode`, `Z-Machine`, separadores) y de hosts con `www.`, y el ejemplo real `http://www.ifarchive.org/if-archive/games/zcode/zdungeon.z5` con formato `zcode` → descargable y resuelto a `https://ifarchive.org/...` (design D5). Verificación: pruebas que cubren los escenarios nuevos del delta `specs/ifdb-import/spec.md` (se ejecutan en 2.1).
- [x] 1.3 `server/test/ifdb-routes.integration.test.ts`: descarga de una opción `zcode` en `http://www.ifarchive.org/...` → 200 con el juego en el catálogo y el fetch simulado recibiendo la URL https (design D5). Verificación: pruebas que cubren el scenario «Enlace http de un host allowlistado» (se ejecutan en 2.1).

## 2. Verificación global

- [x] 2.1 `npm run format`, `npm run format:check`, `npm run lint`, `npm run build` y `npm test` en verde, y `openspec validate relax-ifdb-download-policy --strict` válido.

## Workflow follow-up

- Commit único y push a `master` tras la revisión del usuario.
- Despliegue con `node scripts/deploy.mjs` y verificación de `http://servidor:1111/health` (flujo habitual del proyecto).
- Archivar el cambio con sync de specs (`openspec/changes/relax-ifdb-download-policy` → `archive/`) cuando el usuario lo apruebe.
