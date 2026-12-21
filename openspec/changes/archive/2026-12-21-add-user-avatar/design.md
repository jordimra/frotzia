# Design

## Context

Flujo actual del perfil: `ExternalProfile { externalId, name?, email? }` (`server/src/auth/oauth.ts`) → `establishSession` hace upsert de `name`/`email` en cada login si vienen en el perfil (`server/src/auth/login.ts:75-79`) → `UserDoc { _id, provider, externalId, name?, email?, uiLanguage, isAdmin }` (`server/src/store/repositories.ts:13-21`, upsert en `upsertByIdentity`) → `GET /me` mapea a `MeView` (`server/src/web/auth-routes.ts:212-223`, contrato en `shared/src/me.ts`).

Los proveedores ya consumen endpoints cuya respuesta incluye el avatar: GitHub (`GET https://api.github.com/user`, campo `avatar_url`; el scope `read:user` ya lo cubre) y Google (userinfo, claim `picture`; el scope `profile` ya se pide). El servidor no emite CSP. En el cliente, la sección de usuario vive en `App.tsx` (~471-497, `UserIcon` en la línea 480) y el control del minirrail (~535-550, `UserIcon` en la línea 549); el label es `userLabel(me) = me.name || me.email || me.provider` (línea 40). La única fixture `me` de los tests del cliente está en `App.test.tsx` (~60-70). Ver proposal.md para la motivación y las specs para los requisitos.

## Goals / Non-Goals

**Goals:**

- Leer, validar, persistir y exponer `avatarUrl` (servidor + contrato compartido).
- Mostrar el avatar en la sección de usuario del panel y en el minirrail, con fallback al icono genérico.

**Non-Goals:**

- No se toca el listado de administración (`AdminUser`, `AdminDialog`): decisión del usuario, solo el sidebar.
- No se descargan ni redimensionan imágenes; no hay proxy en servidor (decisión del usuario: hotlink).
- Sin claves i18n nuevas y sin cambios en el proveedor simulado de E2E ni en el login de desarrollo.

## Decisions

**D1 — Lectura y validación en el puerto del proveedor.**

- `ExternalProfile.avatarUrl?: string`. Google lee `picture` y GitHub `avatar_url` con el helper `str()` existente.
- Solo se acepta una URL `http:`/`https:` (parseo con `URL` y comprobación del protocolo); cualquier otro valor se descarta (`undefined`). Defesa en profundidad antes de persistir y de servir el valor en un `<img>` del cliente.
- Alternativa considerada: aceptar cualquier string. Descartada: persiste basura y amplía la superficie en el cliente.

**D2 — Persistencia: refresco condicional por login.**

- `UserDoc.avatarUrl?: string` y `upsertByIdentity` recibe `avatarUrl?` en su campo `profile`, con `$set` solo si está presente: misma semántica que `name`/`email` (perfil sin avatar → conserva el anterior; cubierto por el scenario «Login sin avatar conserva el anterior»).
- Los documentos heredados sin el campo se leen como `null` en `/me`; sin migración.

**D3 — Contrato: `MeView.avatarUrl: z.string().nullable()`.**

- `/me` mapea `avatarUrl: ctx.user.avatarUrl ?? null`. Aditivo: no rompe consumidores existentes del contrato.
- El listado de administración (`adminUserSchema`) no se toca (Non-Goals).

**D4 — Cliente: componente `UserAvatar` con fallback a icono.**

- Componente pequeño en `App.tsx`: si `me.avatarUrl` es `null` → `UserIcon`; si no, `<img>` de 24×24 (`h-6 w-6`, a par del `UserIcon` de 24), `rounded-full`, `object-cover`, decorativo (`alt=""` y `aria-hidden="true"`): el nombre accesible lo da el botón (`userLabel`), igual que hoy.
- `onError` conmuta a `UserIcon` (URL caducada, offline). `referrerPolicy="no-referrer"` para no filtrar el origen de la app a las CDN del proveedor en la cabecera Referer.
- Se usa en los dos puntos: sección de usuario del panel (sustituye al `UserIcon` de la línea 480) y control del minirrail (línea 549).
- Alternativa considerada: proxy/cache de la imagen en servidor. Descartada por decisión del usuario (hotlink); el trade-off queda en Risks.

**D5 — E2E y desarrollo: ruta de fallback.**

- El login de desarrollo y `createFakeProvider` no incluyen avatar: no se cambian. E2E ejercita el fallback; la imagen y el fallback se cubren con tests de cliente.

## Risks / Trade-offs

- [El navegador contacta con las CDN del proveedor al cargar el avatar (privacidad)] → decisión del usuario; `referrerPolicy="no-referrer"` limita la fuga; nada se almacena en servidor.
- [La URL puede caducar o cambiar (token de `picture` en Google)] → se refresca en cada login; `onError` muestra el icono genérico.
- [Usuarios existentes sin avatar hasta su siguiente login] → aceptable; `/me` informa `null`.
- [Adición al contrato `MeView`] → tests de contrato en `shared` y la fixture `me` de `App.test.tsx` se actualizan en el mismo cambio.

## Migration Plan

No aplica: campo aditivo y nullable, sin migración de datos. Rollback: revert del commit.

## Open Questions

(Ninguna.)
