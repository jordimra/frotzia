# Design

## Context

La política vive en `server/src/ifdb/download.ts`:

- `isAllowedUrl(rawUrl, policy)`: https + hostname en minúsculas con coincidencia exacta en la allowlist.
- `downloadRejection(option, policy)`: `isGame` + formato (`toLowerCase()` y `[\s_]+`→`-`) ∈ {`z-code`, `z-machine`} + `isAllowedUrl`. Se usa para el flag `downloadable` de la ficha (`server/src/web/ifdb-routes.ts:122`) y para el re-chequeo al descargar (`server/src/ifdb/importer.ts:94`).
- `fetchStoryFile(rawUrl, policy, fetch)`: comprueba la URL inicial con `isAllowedUrl`; bucle de redirecciones (máx. 5) donde cada `Location` se resuelve contra la URL actual y se comprueba igual; tope de tamaño (Content-Length y streaming); después `writeStoryFileAtomically` valida la cabecera Z-machine y escribe con `.tmp`+rename.
- Configuración: `IFDB_DOWNLOAD_HOSTS` (defecto `["ifarchive.org"]`), `IFDB_MAX_BYTES` (8 MiB), `IFDB_TIMEOUT_MS`.

Datos reales verificados en vivo contra la API de IFDB (2026-12-21):

- Zork, Zork II y Zork 1: formato jugable `zcode` (sin guion) y hosts `eblong.com`, `infocom-if.org`, `github.com`; las entradas clásicas enlazen `http://www.ifarchive.org/...`.
- `https://ifarchive.org/if-archive/games/zcode/zdungeon.z5` → 200 (las rutas clásicas se sirven por https) y `https://ifarchive.org/if-archive/games/zcode/spanish/` → 200 (sección en español).
- Finding Martin (TADS 2): sigue sin descarga — correcto, frotzia solo ejecuta Z-machine.

Ver proposal.md para la motivación y las specs para los requisitos.

## Goals / Non-Goals

**Goals:**

- Alinear la política con los datos reales de IFDB: variantes de formato, prefijo `www.` y upgrade `http`→`https` en hosts permitidos.
- Conservar intactos los invariantes de seguridad: todo fetch por https, allowlist de hosts sin comodines, redirecciones solo dentro de la allowlist, tope de tamaño, validación de cabecera Z-machine cruda y escritura atómica.

**Non-Goals:**

- `.zblorb`/blorb y `.zip`: la importación valida cabecera Z-machine cruda; quedan excluidos de «descargable» (D3).
- Nuevos hosts por defecto en la allowlist (se amplían con `IFDB_DOWNLOAD_HOSTS`).
- Cambios en cliente (consume el flag `downloadable`), en E2E ni en el candado de administrador del cambio anterior.

## Decisions

**D1 — Normalización de host: `www.` y mayúsculas, sin comodines.**

- `normalizeHost(hostname)`: minúsculas + prefijo `www.` inicial eliminado; las entradas de la allowlist se normalizan igual al comparar.
- `sub.ifarchive.org` sigue rechazado (fijado por el scenario «Subdominio fuera de la allowlist»): `www.` es una variante de nombre, no un host distinto; los comodines rebajarían la allowlist.

**D2 — Upgrade `http`→`https` para hosts de la allowlist.**

- `resolveDownloadUrl(rawUrl, policy): string | null`: parsea la URL; host no permitido → `null`; esquema `https` → tal cual; esquema `http` → convertido a `https`; cualquier otro esquema (`file:`, `javascript:`, …) → `null`.
- `isAllowedUrl` pasa a significar «resuelve a URL» (https, o http con host permitido). El upgrade se aplica a la URL inicial y a cada redirección dentro de la allowlist en el bucle de `fetchStoryFile`; una redirección http a host no permitido se aborta igual que hoy.
- Si un host de la allowlist no sirve https, la descarga falla con `DownloadError` explícito (ruta existente): nunca hay fallback a texto plano.

**D3 — Variantes de formato Z-code.**

- `normalizeFormat`: minúsculas + `[\s_]+`→`-` (como hoy) + sinónimos `zcode`→`z-code` y `zmachine`→`z-machine`; conjunto aceptado {`z-code`, `z-machine`}.
- `zblorb`/`blorb`/`zip` no se aceptan: la validación final de cabecera cruda fallaría con error explícito, y marcarlos «descargable» prometía una importación imposible. Si algún día el importador soporta Blorb, se reevalúa.

**D4 — Un único punto de aplicación.**

- Toda la normalización vive en `server/src/ifdb/download.ts`; `isAllowedUrl`, `downloadRejection` y `fetchStoryFile` la consumen: flag de la ficha y descarga real nunca divergen. Sin cambios en rutas ni en el importador.

**D5 — Tests con datos reales.**

- Unidad (`server/test/ifdb.test.ts`): los casos de `isAllowedUrl` se actualizan (`http://ifarchive.org/a` pasa a true por el upgrade; `sub.ifarchive.org` sigue false), más variantes de formato (`zcode`, `Z-Machine`, separadores), hosts con `www.` y el ejemplo real `http://www.ifarchive.org/if-archive/games/zcode/zdungeon.z5` con formato `zcode` → descargable y resuelto a `https://ifarchive.org/...`.
- Integración (`server/test/ifdb-routes.integration.test.ts`): descarga de una opción `zcode` en `http://www.ifarchive.org/...` → 200 y el fetch simulado recibe la URL https.

## Risks / Trade-offs

- [Un host de la allowlist sin https disponible] → la descarga falla con error explícito (sin fallback a http); ifarchive.org verificado (200 por https).
- [Quitar `www.` pudiera parecer permiso de lookalikes] → solo se elimina el prefijo inicial del hostname completo: `www.ifarchive.org.evil.example` → `ifarchive.org.evil.example`, que no coincide con la allowlist.
- [IFDB declarase `zcode` a un fichero que no es Z-machine crudo] → la validación de cabecera aborta con error explícito (escenario «Cabecera no válida» vigente).
- [Los tests actuales de `isAllowedUrl` cambian de semántica] → se actualizan en este mismo cambio (D5).

## Migration Plan

No aplica: cambio de política solo en servidor, sin datos. Rollback: revert del commit.

## Open Questions

(Ninguna.)
