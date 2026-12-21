# Tasks

## 1. Servidor y contrato: lectura, persistencia y exposición

- [x] 1.1 `server/src/auth/oauth.ts`: `ExternalProfile.avatarUrl?`; Google lee `picture` y GitHub `avatar_url` (helper `str()` existente) con validación de URL `http(s)` según design D1 (valor inválido → `undefined`). Verificación: `npm run build` (workspace server) verde.
- [x] 1.2 `server/src/store/repositories.ts`: `UserDoc.avatarUrl?` y `upsertByIdentity` con `avatarUrl` en el `$set` del perfil solo si está presente (D2); `server/src/auth/login.ts` pasa `profile.avatarUrl` en `establishSession`. Verificación: test de integración de repositorio (`repositories.integration.test.ts`) que el avatar persiste y que un upsert sin `avatarUrl` conserva el anterior.
- [x] 1.3 `shared/src/me.ts`: `avatarUrl: z.string().nullable()` en `meSchema`; `/me` (`server/src/web/auth-routes.ts`) mapea `ctx.user.avatarUrl ?? null` (D3). Verificación: tests de contrato de `shared/test/me.test.ts` en verde con el campo nullable.
- [x] 1.4 Tests de integración de autenticación (`server/test/auth.integration.test.ts`, `dev-login.integration.test.ts`): login con perfil que incluye `avatarUrl` → `/me` lo informa; re-login con avatar cambiado → se refresca; perfil sin avatar → conserva el anterior; login de desarrollo → `avatarUrl` nulo. Verificación: pruebas que cubren los escenarios del delta `specs/user-auth/spec.md` (se ejecutan en 3.1).

## 2. Cliente: avatar en el sidebar

- [x] 2.1 `client/src/App.tsx`: componente `UserAvatar` (design D4) — `<img>` 24×24 `rounded-full object-cover`, `alt=""`, `aria-hidden`, `referrerPolicy="no-referrer"`, `onError` → `UserIcon`, `me.avatarUrl === null` → `UserIcon`; sustituir el `UserIcon` de la sección de usuario del panel (~línea 480) y el del control de usuario del minirrail (~línea 549). Verificación: `npm run build` (workspace client) verde.
- [x] 2.2 `client/src/App.test.tsx`: añadir `avatarUrl` a la fixture `me`; pruebas de los escenarios del delta `specs/chat-interface/spec.md`: imagen con su `src` en la sección de usuario cuando hay `avatarUrl`, imagen en el minirrail con el panel colapsado, icono genérico cuando es `null` (fixture por defecto) y fallback ante `onError` de la imagen (`fireEvent.error`). Verificación: las pruebas cubren los escenarios del delta (se ejecutan en 3.1).

## 3. Verificación global

- [x] 3.1 `npm run format`, `npm run format:check`, `npm run lint`, `npm run build` y `npm test` en verde, y `openspec validate add-user-avatar --strict` válido.

## Workflow follow-up

- Commit único y push a `master` tras la revisión del usuario.
- Despliegue con `node scripts/deploy.mjs` y verificación de `http://servidor:1111/health` (flujo habitual del proyecto).
- Archivar el cambio con sync de specs (`openspec/changes/add-user-avatar` → `archive/`) cuando el usuario lo apruebe.
