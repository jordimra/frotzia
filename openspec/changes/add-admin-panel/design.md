# Design

## Context

La infraestructura de administración ya existe y este cambio la aprovecha desde la interfaz (ver «Why» en proposal.md):

- `isAdminUser(user, admins)` (`server/src/auth/login.ts`) concede admin por flag en BD (`users.isAdmin`) **o** por allowlist `(provider, externalId)` de `ADMIN_IDENTITIES`.
- `requireAdmin` (`server/src/web/auth-routes.ts`) protege los endpoints admin; `/me` ya expone `isAdmin` y el cliente lo tiene en `Me.isAdmin`.
- Endpoints admin vigentes: `GET /admin/status` (solo contador de usuarios, en `auth-routes.ts`) y `PATCH /admin/games/:gameId/language` (fija `gameLanguage` manual y `saveVerb`, en `game-routes.ts`).
- `users.setAdmin(id, isAdmin)` existe en `repositories.ts` pero no tiene endpoint ni UI; no hay `users.list()`.
- `authSessions` solo tiene `insert/findByTokenHash/deleteByTokenHash/renew`; `AuthSessionDoc` guarda `tokenHash`, `userId`, `csrfToken`, `expiresAt` — **sin** dispositivo, IP ni última actividad.
- Patrón de modal reutilizable: `SettingsDialog` (portal, `role="dialog"`, secciones, error sin cerrar). El pie del panel lateral (`App.tsx`) ya tiene «Ajustes» y «Cerrar sesión».

Las requirements observables están en los deltas de `specs/` (admin-panel, user-auth, game-catalog); este documento cubre el cómo.

## Goals / Non-Goals

**Goals:**

- Un único punto de acceso admin (botón + modal) que agrupé las operaciones ya existentes y las nuevas.
- Reutilizar al máximo la infraestructura vigente (`requireAdmin`, `setAdmin`, endpoint de juego, `/me.isAdmin`) sin cambiar el modelo de autorización.
- Salvaguardas robustas contra el bloqueo accidental de la instalación.

**Non-Goals:**

- No cambiar quién cuenta como administrador (siguiendo `isAdminUser` y la allowlist).
- No crear esquemas nuevos: se usan los campos ya existentes (`users.isAdmin`, `games.saveVerb`).
- No añadir metadatos de sesión (dispositivo/IP) que el modelo actual no guarda.
- No auditoría de acciones admin (fuera de alcance acordado).

## Decisions

### D1 — Descomposición por capabilities

La superficie se reparte respetando la propiedad de dominio existente, en vez de crear un capability «admin» genérico:

- `admin-panel` (nuevo): el shell de UI (botón + modal + visibilidad) y el estado del sistema, que no pertenece a ningún dominio actual.
- `user-auth`: gestión de administradores y revocación de sesiones (son semántica de usuario/autorización/sesión).
- `game-catalog`: administración del `saveVerb` (el `gameLanguage` ya lo cubre «Corrección manual de gameLanguage»).

Evita duplicar semántica de dominio y mantiene el panel como composición de secciones.

### D2 — Módulo de rutas admin y forma de los endpoints

Nuevo `server/src/web/admin-routes.ts` con `registerAdminRoutes(app, deps)` que posee la superficie admin nueva y cohesionada:

- `GET /admin/users` — listado (proveedor, nombre/email, `isAdmin` efectivo).
- `PATCH /admin/users/:id/admin` — cuerpo `{ isAdmin: boolean }`; aplica las salvaguardas de D3.
- `GET /admin/sessions` — sesiones activas (ver D4).
- `DELETE /admin/sessions/:id` — revoca una sesión; `DELETE /admin/users/:id/sessions` — revoca todas las de un usuario.
- `GET /admin/status` — **movido** desde `auth-routes.ts` y ampliado con los conteos de D6.

`PATCH /admin/games/:gameId/language` se queda en `game-routes.ts` (está acoplado al catálogo y a `routeGame`). Mover `/admin/status` es trivial (misma ruta, distinto registro); los tests que lo invocan siguen pasando.

### D3 — Salvaguardas de gestión de administradores

El toggle `PATCH /admin/users/:id/admin` rechaza (409 con código propio) cuando:

1. **Auto-degradación**: el objetivo es el propio admin autenticado (`id === req.auth.userId`). Se rechaza siempre, haya o no otros admins (decisión del usuario).
2. **Allowlist protegida**: el objetivo figura en la allowlist de configuración. Degradarlo por BD sería un no-op (la allowlist sigue concediendo admin), así que se rechaza para evitar una operación que parece tener efecto y no lo tiene.
3. **Último admin**: la degradación dejaría a la instalación sin administradores. Se cuenta el conjunto efectivo de admins = `{users.isAdmin=true} ∪ {usuarios que casan con alguna identidad de la allowlist}`; si tras la degradación ese conjunto queda vacío, se rechaza. Con allowlist no vacía casi siempre hay admin efectivo; el bloqueo por «último admin» actúa cuando la allowlist está vacía y el objetivo es el último admin de BD.

La promoción (`isAdmin: true`) no tiene restricción más allá de `requireAdmin`.

### D4 — Sesiones: identificador y revocación

Dado que `AuthSessionDoc` no guarda metadatos de dispositivo, el listado muestra lo disponible: usuario (nombre/email/id), `expiresAt` y un identificador opaco. La revocación usa `tokenHash` como identificador: al ser un hash unidireccional del token de sesión, exponerlo **no** permite autenticarse (el servidor necesita el token en claro para calcular el hash), así que es seguro entregarlo al admin como `id` de fila. `DELETE /admin/sessions/:id` borra por `tokenHash`; `DELETE /admin/users/:id/sessions` borra todas las del usuario. Revocar la sesión propia deja fuera al admin (debe reiniciar sesión); se permite con confirmación previa en la UI.

### D5 — Cliente: botón, modal con pestañas e i18n

- Botón «Administración» en el pie del panel (`App.tsx`) encima de «Ajustes», renderizado solo si `me.isAdmin`.
- Componente nuevo `AdminDialog` (portal, siguiendo `SettingsDialog`) con pestañas **Usuarios / Sesiones / Partidas / Estado**: las listas de usuarios y sesiones y el editor de partidas merecen separarse para no alargar un único scroll.
- La sección Partidas reutiliza `GET /games` (ya trae `gameLanguage` y `languageStatus`) y el `PATCH /admin/games/:gameId/language` vigente para idioma y `saveVerb`.
- Claves i18n nuevas en los seis idiomas (etiqueta del botón, títulos de sección, cabeceras, acciones y confirmaciones). Errores del servidor (p. ej. 409 de salvaguarda) con texto traducido.

### D6 — Estado del sistema: conteos, versión y LLM

Ampliar `GET /admin/status` con: conteos de usuarios, juegos, partidas, turnos y guardados (necesita métodos `count()` en los repos de `games`, `playSessions`, `turns` y `saves`, hoy solo `users` tiene), la versión del servidor (la misma que ya expone `/health`) y si hay LLM configurado en el despliegue (solo bool, nunca secretos). Todo de solo lectura.

## Risks / Trade-offs

- **Sesiones sin metadatos de dispositivo** → el listado solo muestra usuario y caducidad; se documenta como limitación y no se inventa información.
- **Cargo del «último admin» con allowlist** → el conteo del conjunto efectivo puede confundir; se fija la definición (D3) y se cubre con tests.
- **Modal grande** → pestañas (D5) para acotar la superficie visible por sección.
- **Mover `/admin/status` de `auth-routes.ts`** → impacto menor en tests que ya lo invocan; se actualizan en la misma tarea.
- **Exponer `tokenHash` como id de sesión** → seguro por ser unidireccional (D4), pero se evita exponer `csrfToken` ni el token en claro.

## Migration Plan

- Sin migración de datos: `isAdmin` y `saveVerb` ya existen en los documentos.
- Despliegue con el flujo acordado (`node scripts/deploy.mjs`); verificación con `curl.exe http://servidor:1111/health`.
- Rollback: reversión del commit; no hay estado nuevo que limpiar.

## Open Questions

- Ninguna que bloquee: las decisiones de alcance (pestañas, identificador de sesión, conteo de admins) están adoptadas arriba y no cambian las specs.
