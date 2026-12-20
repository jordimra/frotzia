# Tasks

## 1. Servidor — capa de datos

- [x] 1.1 Añadir al repositorio los métodos que faltan: `users.list()` (todos los usuarios), `count()` en `games`, `playSessions`, `turns` y `saves`, y en `authSessions` un listado (todas o por usuario) más `deleteByUser(userId)`. Verificación: tests de integración de repositorio que cubran cada método nuevo (listado, conteos, borrado por usuario).

## 2. Servidor — rutas de administración

- [x] 2.1 Crear `server/src/web/admin-routes.ts` con `registerAdminRoutes(app, deps)` y registrarlo en la app; implementar `GET /admin/users` y `PATCH /admin/users/:id/admin` (cuerpo `{ isAdmin }`) con las salvaguardas de D3 (auto-degradación, allowlist protegida y «último admin» → 409 con código propio). Verificación: tests de integración de rutas — listado con estado admin, promoción correcta y cada salvaguarda rechazada.
- [x] 2.2 Implementar en `admin-routes.ts` las sesiones: `GET /admin/sessions` (usuario + caducidad + identificador opaco), `DELETE /admin/sessions/:id` y `DELETE /admin/users/:id/sessions`. Verificación: tests de rutas — listado, revocación individual (petición posterior con esa cookie → 401) y revocación de todas las de un usuario.
- [x] 2.3 Mover `GET /admin/status` de `auth-routes.ts` a `admin-routes.ts` y ampliarlo con los conteos (usuarios, juegos, partidas, turnos, guardados), la versión del servidor y si hay LLM configurado (solo bool). Verificación: test de rutas que aserte los campos nuevos; los tests que ya invocan `/admin/status` siguen pasando.
- [x] 2.4 Exponer `saveVerb` en la respuesta de `GET /games` para la sección Partidas del panel (hoy devuelve `id`, `title`, `savesSupported`, `gameLanguage`, `languageStatus`). Verificación: actualizar los tests de `/games` para que incluyan `saveVerb`.

## 3. Cliente — API e i18n

- [x] 3.1 Añadir a `client/src/api.ts` los tipos y métodos del panel (listado de usuarios, alternar admin, listado/revocación de sesiones, estado ampliado) y el campo `saveVerb` en `GameItem`. Verificación: `tsc`/typecheck del cliente sin errores; tests de `api.ts` si los hubiera.
- [x] 3.2 Añadir en `client/src/i18n.ts` las claves del panel en los seis idiomas (etiqueta del botón, títulos de sección, cabeceras de tablas, acciones, confirmaciones y errores de salvaguarda). Verificación: `client/src/i18n.test.ts` — paridad de claves con inglés y texto no vacío en los seis idiomas.

## 4. Cliente — AdminDialog y botón

- [x] 4.1 Crear `client/src/components/AdminDialog.tsx` (portal siguiendo `SettingsDialog`) con pestañas y la sección **Estado** (conteos, versión y LLM, solo lectura). Verificación: tests del componente — el estado muestra los datos del endpoint.
- [x] 4.2 Implementar la sección **Usuarios** (listado con estado admin y promoción/degradación; muestra el error de salvaguarda del servidor sin cerrar). Verificación: tests del componente — alternar admin y error de salvaguarda traducido.
- [x] 4.3 Implementar las secciones **Sesiones** (listado y revocación, con confirmación) y **Partidas** (editor de `gameLanguage` y `saveVerb` reutilizando `PATCH /admin/games/:gameId/language`). Verificación: tests del componente — revocar sesión y guardar idioma/verbo.
- [x] 4.4 Añadir en `App.tsx` el botón «Administración» encima de «Ajustes», visible solo si `me.isAdmin`, que abre `AdminDialog`. Verificación: tests de `App` — visible para admin, oculto para no admin y abre el modal al pulsar.

## 5. Verificación

- [x] 5.1 `npm run lint` y `npm run format:check` pasan sin cambios pendientes.
- [x] 5.2 Suite completa de servidor y cliente (`npm test`) pasa.
- [x] 5.3 `openspec validate add-admin-panel --strict` pasa sin warnings.

## Workflow follow-up

- Commit y push; despliegue con `node scripts/deploy.mjs` y verificación con `curl.exe http://servidor:1111/health`.
- Sincronizar los deltas con las specs principales y archivar el cambio cuando la implementación esté verificada.
