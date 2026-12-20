# Tasks

## 1. Configuración e i18n

- [x] 1.1 `server/src/config.ts`: sección `ifdb` con Zod (`downloadHosts` default `["ifarchive.org"]`, `maxBytes` default 8 MiB, `timeoutMs` default 15 s) y prueba en `server/test` de configuración.
- [x] 1.2 `client/src/i18n.ts`: claves nuevas para las pestañas de la biblioteca, la búsqueda IFDB (campo, sin resultados, error), la ficha (autor, sistema, formato), la descarga (acción, en curso, éxito, error) y la referencia externa, en los 6 idiomas (en, es, de, fr, it, pt).

## 2. Servidor: cliente IFDB y política de descarga

- [ ] 2.1 Módulo `server/src/ifdb/`: cliente de `search?json` y `viewgame?json` con User-Agent propio, timeout y parseo Zod del subconjunto usado; errores explícitos para fallo de red, 403/Cloudflare y contrato incumplido (D1).
- [x] 2.2 Política de descarga en el módulo: validación de `downloadable` (https, host exacto en allowlist, `isGame`, formato `z-code`, índice dentro de la ficha) y descarga con `redirect: "manual"` validando cada salto, tope `maxBytes` y escritura atómica `.tmp` + `rename` tras `parseZHeader` (D3, D6). Tests unitarios de allowlist, redirecciones, tope y cabecera.
- [x] 2.3 Identidad e importación: `gameId` derivado de `tuid` (`ifdb-<tuid>`), fichero `<gameId>.z<versión>`, título de IFDB recortado a 200 caracteres y alta/actualización de la entrada en `catalog.json`; segunda descarga del mismo juego reutiliza el existente (idempotencia, D4). Tests unitarios.

## 3. Servidor: recarga en caliente y rutas

- [x] 3.1 Registro mutable del catálogo compartido (`reload()` con `discoverStories` + `loadCatalog` + `syncCatalogToStore`), usado por `index.ts` al arrancar y por la descarga tras importación; serialización de importaciones concurrentes (D5). Tests de que un fichero nuevo en el directorio entra en el listado sin reiniciar.
- [x] 3.2 Rutas autenticadas `GET /ifdb/search?q=`, `GET /ifdb/games/:tuid` y `POST /ifdb/download` (`{ tuid, link }` por índice, sin aceptar URLs del cliente) con sus errores explícitos (D2). Tests de integración con el cliente IFDB inyectado (mock): búsqueda, ficha con opciones descargables y no, descarga correcta y rechazos (índice inexistente, host fuera de allowlist).

## 4. Cliente: biblioteca con vista IFDB

- [x] 4.1 `client/src/api.ts`: tipos y métodos `searchIfdb`, `getIfdbGame` y `downloadIfdbGame`.
- [x] 4.2 `client/src/components/LibraryDialog.tsx`: pestañas «Catálogo»/«IFDB»; vista IFDB con búsqueda debounced, resultados (título, autor, sistema), ficha conmutable con opciones (descargable con botón y spinner; no descargable como enlace externo `rel="noopener"`), error inline y éxito que refresca el listado y vuelve a «Catálogo» (D7). Tests en `LibraryDialog.test.tsx`: conmutación, búsqueda con/sin resultados, error de búsqueda, descarga con éxito y con error, opción no descargable.

## 5. Verificación

- [x] 5.1 `npm run lint` y `npm run format:check` en verde.
- [x] 5.2 `npm test` completo (servidor y cliente) y `npm run build` en verde.
- [x] 5.3 `openspec validate add-ifdb-download --strict` en verde.
