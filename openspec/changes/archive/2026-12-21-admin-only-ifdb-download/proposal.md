# Proposal

## Why

La descarga de IFDB importa el juego al catálogo **global** compartido por todos los usuarios, pero `POST /ifdb/download` solo exige sesión (`server/src/web/ifdb-routes.ts`): cualquier usuario autenticado puede escribir en el catálogo. La descarga debe quedar reservada a los usuarios con permisos de administración (marcados o allowlist, vía `isAdminUser`); la búsqueda y la ficha son de solo lectura y no requieren candado.

## What Changes

- Servidor: `POST /ifdb/download` protegido con `[auth, requireAdmin]` (mismo patrón que `/admin/*`): un no administrador recibe 403 `forbidden` sin tocar disco ni catálogo.
- Cliente: `LibraryDialog` recibe la prop `isAdmin` (App la pasa desde `me.isAdmin`). Para no administradores, la ficha muestra todas las opciones de descarga solo como referencia externa —sin botón de descarga—, reutilizando el renderizado ya existente para las opciones no descargables.
- El 403 reutiliza el error genérico `ifdbDownloadError` (defensa en profundidad: el botón ya está oculto en la UI). Sin claves i18n nuevas y sin cambios de contratos (`IfdbDownloadResult`, errores compartidos).
- Tests: servidor (descargas como administrador; no administrador → 403 sin cambios) y cliente (no admin sin botón de descarga; los flujos de descarga existentes exigen admin).

## Capabilities

### New Capabilities

(Ninguna.)

### Modified Capabilities

- `chat-interface`: «Descarga de juegos de IFDB desde la biblioteca» queda acotada a administradores (403 para el resto; sus opciones se ven solo como referencia externa). Se conservan los escenarios existentes —uno se matiza al administrador— y se añaden dos (rechazo 403 y opciones de referencia para no administrador).

## Impact

- Servidor: `server/src/web/ifdb-routes.ts` (preHandler de la descarga) y `server/test/ifdb-routes.integration.test.ts` (usuarios de las pruebas de descarga promoviados a admin; prueba nueva de 403).
- Cliente: `client/src/components/LibraryDialog.tsx` (prop `isAdmin` y renderizado de opciones), `client/src/App.tsx` (paso de `me.isAdmin`) y sus tests.
- No afectados: búsqueda y ficha IFDB (siguen abiertas a usuarios autenticados), E2E (sin flujo IFDB), i18n, contratos compartidos.
