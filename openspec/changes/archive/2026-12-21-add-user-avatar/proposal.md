# Proposal

## Why

La sección de usuario del sidebar ya promete «muestre el avatar del usuario» (requirement «Controles de cuenta en el panel lateral»), pero hoy lo cubre un icono genérico. Los dos proveedores OAuth configurados ya entregan el avatar con los scopes actuales —GitHub en `avatar_url` de `GET https://api.github.com/user` y Google en el claim `picture` de userinfo con el scope `profile`—; simplemente no se leen ni se persisten.

## What Changes

- Lectura del avatar en los perfiles OAuth (`server/src/auth/oauth.ts`): `picture` (Google) y `avatar_url` (GitHub); solo se acepta una URL `http(s)` y cualquier otro valor se descarta. Sin cambios de scopes.
- `ExternalProfile.avatarUrl` → `UserDoc.avatarUrl` (opcional), refrescado en cada login que lo incluya, con la misma semántica que `name`/`email`.
- `GET /me` expone `avatarUrl: string | null` (adición al contrato compartido `MeView`).
- Cliente: la sección de usuario del panel lateral (panel expandido y minirrail colapsado) muestra la imagen del avatar; sin URL o con fallo de carga, fallback al icono genérico actual. La imagen es decorativa: el nombre accesible de la sección y del minirrail sigue siendo el label de usuario.
- No se toca el listado de usuarios del panel de administración (decisión: solo el sidebar) ni las claves i18n.
- Sin proveedor externo (login de desarrollo y proveedor simulado de E2E) no hay avatar: se muestra el icono.

## Capabilities

### New Capabilities

(Ninguna.)

### Modified Capabilities

- `user-auth`: requirement nuevo «Avatar del perfil OAuth» (lectura desde el proveedor, validación `http(s)`, persistencia y exposición nullable en `GET /me`); «Identidad por proveedor e id externo» pasa a refrescar también el avatar en el login recurrente.
- `chat-interface`: «Controles de cuenta en el panel lateral» pasa a especificar que el avatar es la imagen del usuario que informa `GET /me` (`avatarUrl`) cuando existe, con icono genérico de fallback, y que el control de usuario del minirrail colapsado aplica lo mismo.

## Impact

- Servidor: `server/src/auth/oauth.ts`, `server/src/auth/login.ts`, `server/src/store/repositories.ts` (`UserDoc`, `upsertByIdentity`), `server/src/web/auth-routes.ts` (mapeo de `/me`).
- Contrato compartido: `shared/src/me.ts` (`MeView`) y sus tests.
- Cliente: `client/src/App.tsx` (avatar en panel y minirrail con fallback) y tests (`App.test.tsx`, fixture `me`).
- Sin migración de datos: los usuarios existentes reciben su `avatarUrl` en el siguiente login; los documentos heredados se leen como `null`.
