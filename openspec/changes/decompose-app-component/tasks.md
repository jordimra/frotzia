# Tasks

## 1. Extracción de hooks

- [ ] 1.1 Extraer `useSessionList` (partidas, paginación `hasMore`/`loadingMore`, guardas con refs, merge de páginas, `loadList`/`loadMoreSessions`). Verificación: los tests de App related al listado y al scroll infinito pasan sin cambiar aserciones.
- [ ] 1.2 Extraer `useSaveTransfer` (exportación, elección de fichero, restauración con confirmación, `pendingRestore`) y `useAuthBootstrap` (`me`, `serverDown`, `loginMethods`, limpieza de `authError` desde la URL). Verificación: los tests de App de exportación/importación de saves y de arranque/auth pasan.
- [ ] 1.3 Unificar el patrón repetido de acción sobre partidas (ejecutar `api.X` → recargar listado → `setError(dict.errorGeneric)` en catch) en un helper. Verificación: los tests de borrar, fijar (pin), archivar y renombrar pasan.

## 2. Reescritura de App.tsx

- [ ] 2.1 Reescribir `App.tsx` como composición de los hooks y las vistas existentes, sin cambios visuales ni de comportamiento; el fichero queda por debajo de ~600 líneas. Verificación: `App.test.tsx` (1670 líneas) pasa sin cambiar aserciones y `npm run typecheck --workspace client` compila.

## 3. Verificación integral

- [ ] 3.1 Ejecutar `npx vitest run --root client`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate decompose-app-component --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
