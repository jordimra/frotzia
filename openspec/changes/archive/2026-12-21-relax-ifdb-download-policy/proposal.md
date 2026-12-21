# Proposal

## Why

La política de descarga de IFDB (https estricto, allowlist con coincidencia exacta de host y formatos `z-code`/`z-machine` exactos) rechaza la práctica mayoría de opciones reales de IFDB: las entradas clásicas publican formato `zcode` (sin guion) y enlaces antiguos `http://www.ifarchive.org/...`, y otros hosts legítimos (eblong.com, infocom-if.org) quedan fuera salvo configuración. Verificado en vivo: Zork, Zork II y Zork 1 no tienen ni una opción descargable, y «Finding Martin» (TADS 2) tampoco —aunque esta última está correctamente excluida porque frotzia solo ejecuta Z-machine—. El resultado es que el botón «Descargar» casi nunca aparece, incluso para administradores. Los juegos en español de ifarchive.org (sección `zcode/spanish`, servida por https: verificado 200) quedan igualmente inutilizables por el prefijo `www.` y el formato variante.

## What Changes

- Normalizar el formato declarado por IFDB: variantes de Z-code (`z-code`, `zcode`, `z-machine`, `zmachine`, sin distinguir mayúsculas ni separadores) cuentan como Z-code.
- Normalizar el host de las URLs de descarga: se ignora un prefijo `www.` al comparar con la allowlist (los subdominios siguen fuera; la allowlist exacta se mantiene como regla de seguridad).
- Upgrade `http`→`https` de los enlaces cuyo host esté en la allowlist, tanto en el marcado de «descargable» como en la descarga real (incluidas redirecciones dentro de la allowlist). ifarchive.org sirve sus rutas clásicas por https (verificado: `zdungeon.z5` y la sección `zcode/spanish` responden 200).
- Sin cambios de cliente (la UI consume el flag `downloadable` del servidor), de configuración (allowlist por defecto `ifarchive.org`; sigue ampliable con `IFDB_DOWNLOAD_HOSTS`) ni del candado de administrador vigente.
- Fuera de alcance: `.zblorb`/blorb y `.zip` (la importación valida cabecera Z-machine cruda; un contenedor blorb fallaría la validación y se marcaría como error seguro, no como descargable).

## Capabilities

### New Capabilities

(Ninguna.)

### Modified Capabilities

- `ifdb-import`: «Ficha de juego de IFDB con opciones de descarga» (variantes de formato Z-code y host con `www.` cuentan para el marcado de descargable) y «Descarga segura de juegos» (enlace `http` de host allowlistado se descarga por https; host normalizado ignorando `www.`). Escenarios existentes conservados y cuatro añadidos.

## Impact

- Servidor: `server/src/ifdb/download.ts` (normalización de host/formato/esquema en `isAllowedUrl`, `downloadRejection` y `fetchStoryFile`).
- Tests: `server/test/ifdb.test.ts` (casos de política actualizados y nuevos) y prueba de integración del flujo de descarga con datos reales (`format: "zcode"`, `http://www.ifarchive.org/...`).
- No afectados: cliente, E2E, configuración por defecto, contrato `IfdbGame` (`downloadable` sigue siendo el mismo flag).
