# Design

## Context

`POST /ifdb/download` (`server/src/web/ifdb-routes.ts:131`) usa solo `{ preHandler: auth }`; el patrón de administración ya existe en `admin-routes.ts` (`{ preHandler: [auth, requireAdmin] }`, `requireAdmin` exportado de `auth-routes.ts` y basado en `isAdminUser`: administradores marcados y allowlist). `requireAdmin` responde `403 { error: "forbidden" }` sin tocar el handler. En el cliente, `LibraryDialog` renderiza cada opción de descarga como `d.downloadable ? <button descargar> : <a enlace externo>` y no recibe ningún dato de permisos; `App` ya tiene `me.isAdmin` disponible. Los tests de servidor autentican con `userWithSession` (no admin) y el de «sin sesión» espera 401. Ver proposal.md para la motivación y las specs para los requisitos.

## Goals / Non-Goals

**Goals:**

- Candar la descarga (importación al catálogo global) para administradores, con barrera real en servidor.
- UI coherente: no admin ve todas las opciones como referencia externa.

**Non-Goals:**

- No se candea búsqueda ni ficha IFDB (solo lectura, siguen para usuarios autenticados).
- Sin claves i18n nuevas, sin cambios de contratos compartidos y sin tocar E2E (no hay flujo IFDB).
- No se rediseña la ficha ni el renderizado de las opciones no descargables (se reutiliza).

## Decisions

**D1 — Servidor: `requireAdmin` solo en el POST de descarga.**

- `ifdb-routes.ts`: importar `requireAdmin` junto a `authenticate` y cambiar la descarga a `{ preHandler: [auth, requireAdmin] }`; actualizar el docblock («todas exigen sesión; la descarga exige además permisos de administración»).
- El 403 lo genera `requireAdmin` con el formato existente (`forbidden` / «requiere administrador»): sin errores nuevos ni contratos.
- Orden de preHandlers: `auth` primero → sin sesión sigue siendo 401 (prueba existente intacta).

**D2 — Cliente: prop `isAdmin` obligatoria y renderizado por condición.**

- `LibraryDialog` añade `readonly isAdmin: boolean` a sus props (obligatoria: fuerza a todos los call sites a declararlo). `App` pasa `isAdmin={me.isAdmin}`.
- Renderizado de la opción: `d.downloadable && isAdmin ? <button> : <a enlace externo>` — para no admin, TODAS las opciones caen en la rama de referencia externa ya existente (título + `dict.ifdbExternalLink` apuntando a `d.url`).
- Alternativa considerada: prop `canDownload` genérica. Descartada: `isAdmin` replica la fuente (`me.isAdmin`) sin abstracciones prematuras; si aparecen más permisos en el diálogo, se amplía entonces.

**D3 — Errores e i18n: reutilizar `ifdbDownloadError`.**

- Cualquier fallo del POST (incluido el 403 de defensa en profundidad, alcanzable solo con UI desactualizada o llamada directa) cae en el `catch` existente → `setDownloadError(true)`. Sin claves nuevas.

**D4 — Tests.**

- Servidor: helper `adminWithSession` en `server/test/support/auth-helpers.ts` (`userWithSession` + `repos.users.setAdmin(id, true)`); los cuatro tests que POSTean `/ifdb/download` y esperan la respuesta del handler (éxito, índice 400, host prohibido 400, cuerpo inválido 400) usan el helper; prueba nueva de no admin → 403 `forbidden`, `reloadCatalog` sin llamar y `storiesDir` vacío (el fetch de IFDB ni se consulta).
- Cliente: `renderDialog` recibe `isAdmin` (defecto `true` para no reescribir los tests de descarga existentes); prueba nueva no admin: sin botón de descarga y todas las opciones con su enlace externo.

## Risks / Trade-offs

- [Los tests de descarga existentes rompen hasta admin-izarlos] → esperado y cubierto en la misma tarea (D4).
- [Un no admin con UI obsoleta pulsaría «Descargar» y vería el error genérico] → defensa en profundidad; el servidor es la autoridad.
- [La referencia externa de una opción descargable apunta a `d.url` (fuente directa)] → es solo un enlace de referencia en pestaña nueva; la importación gestionada (validación de política) sigue siendo la vía del servidor, idéntica a las opciones no descargables de hoy.

## Migration Plan

No aplica: cambio de permisos y presentación, sin datos. Rollback: revert del commit.

## Open Questions

(Ninguna.)
