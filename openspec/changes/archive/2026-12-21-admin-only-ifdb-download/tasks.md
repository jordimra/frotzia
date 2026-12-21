# Tasks

## 1. Servidor: candado de administrador en la descarga

- [x] 1.1 `server/src/web/ifdb-routes.ts`: importar `requireAdmin` junto a `authenticate` y proteger `POST /ifdb/download` con `{ preHandler: [auth, requireAdmin] }` (design D1); actualizar el docblock del fichero. Verificación: `npm run build` (workspace server) verde.
- [x] 1.2 Tests de `server/test/`: helper `adminWithSession` en `support/auth-helpers.ts` (`userWithSession` + `repos.users.setAdmin(id, true)`); los cuatro tests que esperan la respuesta del handler de descarga (éxito con importación, índice inexistente 400, host prohibido 400, cuerpo inválido 400) pasan a usuario admin; prueba nueva: no admin → 403 `forbidden`, `reloadCatalog` sin llamar, `storiesDir` vacío y el fetch de IFDB sin consultar (design D4). Verificación: pruebas que cubren los escenarios «Descarga de un no administrador» y «Descargar un juego de IFDB» del delta `specs/chat-interface/spec.md` (se ejecutan en 3.1).

## 2. Cliente: opciones de descarga solo para administradores

- [x] 2.1 `client/src/components/LibraryDialog.tsx`: prop obligatoria `isAdmin: boolean` en `Props`; renderizado de la opción `d.downloadable && isAdmin ? <button de descarga> : <enlace externo>` (design D2). `client/src/App.tsx`: pasar `isAdmin={me.isAdmin}` al `LibraryDialog`. Verificación: `npm run build` (workspace client) verde.
- [x] 2.2 `client/src/components/LibraryDialog.test.tsx`: `renderDialog` recibe `isAdmin` (defecto `true`, sin reescribir los tests de descarga existentes); prueba nueva no admin: la ficha de un juego con opciones descargables no muestra ningún botón `dict.ifdbDownload` y todas las opciones muestran su enlace externo (`dict.ifdbExternalLink`). Verificación: pruebas que cubren el escenario «Opciones de descarga para un no administrador» del delta (se ejecutan en 3.1).

## 3. Verificación global

- [x] 3.1 `npm run format`, `npm run format:check`, `npm run lint`, `npm run build` y `npm test` en verde, y `openspec validate admin-only-ifdb-download --strict` válido.

## Workflow follow-up

- Commit único y push a `master` tras la revisión del usuario.
- Despliegue con `node scripts/deploy.mjs` y verificación de `http://servidor:1111/health` (flujo habitual del proyecto).
- Archivar el cambio con sync de specs (`openspec/changes/admin-only-ifdb-download` → `archive/`) cuando el usuario lo apruebe.
