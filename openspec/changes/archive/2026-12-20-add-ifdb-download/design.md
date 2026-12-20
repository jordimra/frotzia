# Design

## Context

- El catálogo se forma al arrancar: `discoverStories(STORIES_DIR)` + `loadCatalog()` en `index.ts`, y `deps.catalog` (array inmutable) y `gameById` se reparten a las rutas. No hay forma actual de añadir juegos en caliente.
- La validación de ficheros (`parseZHeader`) solo admite cabeceras Z-machine v1–8; el runtime (Quetzal/IFhd, `saveVerb`) asume Z-code. La descarga se acota a Z-code por decisión del usuario.
- IFDB expone `https://ifdb.org/search?json&game&searchfor=…` y `https://ifdb.org/viewgame?json&id=TUID`. IFDB no aloja ficheros: los enlaces apuntan a hosts externos (mayoritariamente IF Archive). Cloudflare rechaza sin User-Agent propio (error 1010) y no emite cabeceras CORS, así que el navegador no puede llamar a IFDB directamente.
- La biblioteca (`LibraryDialog`) ya usa `ModalShell` y tiene vista de lista + detalle conmutable; el patrón de búsqueda con debounce está en `SearchDialog`.

## Goals / Non-Goals

**Goals:**

- Buscar juegos en IFDB y descargar juegos Z-code jugables desde el diálogo de la biblioteca, con el servidor como único interlocutor de IFDB y de los hosts de descarga.
- Incorporar el juego importado al catálogo vivo (listado, detalle y arranque de partida) sin reiniciar.
- Política de seguridad explícita: https, allowlist de hosts con coincidencia exacta, sin redirecciones fuera de la allowlist, tope de tamaño y validación de cabecera antes de escribir.

**Non-Goals:**

- Glulx u otros formatos (el catálogo y el runtime son Z-machine; sería un cambio propio).
- Catálogo local sincronizado con IFDB (crawls periódicos, exportaciones trimestrales): solo bajo demanda.
- Subir/publicar fichas a IFDB (putific), jugar en línea ni gestionar licencias de los ficheros.
- Borrado de juegos importados desde la interfaz (se hace como cualquier juego del directorio).

## Decisions

### D1. Proxy IFDB en el servidor, módulo `server/src/ifdb/`

Todo el acceso a IFDB pasa por el servidor: `search.ts` (búsqueda) y `viewgame.ts` (ficha), con `fetch` nativo, `User-Agent` propio (`frotzia/<version>`), timeout y parseo con Zod del subconjunto usado (`games[].tuid/title/author/devsys/link`; ficha: `identification.format`, `bibliographic.title`, `ifdb.downloads.links[]`). Un fallo de red, un 403 de Cloudflare o un JSON que no valide se traducen a un error explícito (mapeo a `invalid_response`/`upstream_unavailable`), nunca a datos parciales.
_Alternativa descartada:_ llamada directa del navegador (imposible: sin CORS) o catálogo estático precargado (descartado: se pidió descarga bajo demanda).

### D2. Rutas autenticadas nuevas

- `GET /ifdb/search?q=<texto>`: `q` de 1 a 200 caracteres; devuelve `results: [{ tuid, title, author, devsys, link }]`.
- `GET /ifdb/games/:tuid`: ficha con `title`, `author`, `format`, y `downloads: [{ title, format, url, downloadable }]`, donde `downloadable` aplica la política de D3. Las no descargables se devuelven igual (para mostrarlas como referencia externa) pero el servidor nunca las bajará.
- `POST /ifdb/download` body `{ tuid, link: number }`: el cliente pasa el **índice** de la opción dentro de `downloads.links`, no la URL. El servidor vuelve a pedir la ficha (fuente de verdad), valida el índice, comprueba `isGame`, formato `z-code` y allowlist, y descarga. Esto cumple «las URLs no viajan del cliente» y evita que un cliente alterado pida cualquier URL a través del servidor.

### D3. Allowlist y límites en la configuración

Sección `ifdb` en `server/src/config.ts` (Zod): `downloadHosts` (default `["ifarchive.org"]`, hostnames exactos en minúsculas), `maxBytes` (default 8 MiB: holgado para Z-code), `timeoutMs` (default 15 s). El User-Agent y la URL base de IFDB son constantes del módulo (no configurables por ahora). La descarga exige `https:` y, con `redirect: "manual"`, cada salto se valida contra la allowlist antes de continuar.

### D4. Identidad del juego importado y manifiesto

- `gameId` = `ifdb-<tuid>` en minúsculas (los tuid son `[a-z0-9]`, válidos para el regex de gameId). Estable e idempotente: una segunda descarga del mismo juego reutiliza el existente y responde el mismo id.
- Fichero: `<gameId>.z<versión>` según la versión de la cabecera parseada (el descubrimiento solo admite `.z1`–`.z8`).
- Título: `bibliographic.title` de IFDB, recortado a 200 caracteres (límite del esquema del manifiesto).
- Para conservar el título entre arranques, la importación añade/actualiza la entrada `{ file, gameId, title }` en `catalog.json` del directorio de historias (creándolo si no existe). El estado de idioma lo cubre «Conservación del estado del juego entre arranques»: juego nuevo ⇒ `pending`.

### D5. Recarga del catálogo en caliente

Se introduce un registro mutable del catálogo compartido entre `index.ts` y las rutas (`catalog.ts` o módulo nuevo): mantiene `games: CatalogGame[]` y expone `reload()`, que reejecuta `discoverStories` + `loadCatalog` + `syncCatalogToStore` y sustituye el contenido. Al arrancar se construye como hoy; tras una descarga exitosa la ruta invoca `reload()` y el nuevo juego queda en `GET /games`, `GET /games/:gameId` y disponible para crear partida. Las dos descargas concurrentes se serializan con una cadena de promesas simple dentro del módulo IFDB (evita dos `reload()` solapados y colisiones de escritura en el manifiesto).

### D6. Escritura atómica del fichero

El fichero se descarga a memoria con tope `maxBytes` (se aborta al superarlo), se valida con `parseZHeader` **antes** de tocar el directorio, y se escribe como `<gameId>.z<N>.tmp` + `rename` (atomicidad frente a caídas). Un fallo en cualquier paso no deja residuo en `STORIES_DIR`.

### D7. Cliente: pestañas en `LibraryDialog`

La biblioteca añade dos pestañas «Catálogo» / «IFDB» (clave i18n nueva; el resto reutiliza `ModalShell`). La vista IFDB sigue el patrón de `SearchDialog` (debounce ~300 ms) y el de detalle conmutable de la biblioteca: resultados → ficha con opciones. Las opciones `downloadable` muestran botón «Descargar» con spinner y estado de progreso; las demás, un enlace externo (`target="_blank"`, `rel="noopener"`). Al terminar con éxito se refresca el listado de juegos (callback existente de App) y se vuelve a la pestaña «Catálogo» para que el juego aparezca; con error, mensaje explícito inline y la vista IFDB intacta. `api.ts` gana `searchIfdb`, `getIfdbGame` y `downloadIfdbGame`.

### D8. i18n en los 6 idiomas

Claves nuevas (en, es, de, fr, it, pt): pestañas de la biblioteca, búsqueda IFDB, sus avisos (sin resultados, error), ficha (formato, autor, sistema), descarga (acción, en curso, éxito, error) y referencia externa.

## Risks / Trade-offs

- **IFDB puede cambiar o retirar su API** (documentan esa posibilidad): el parseo Zod falla de forma explícita y la vista informa del error; el resto de la aplicación no se ve afectada.
- **Cloudflare podría bloquear la IP del servidor** (403 1010 a pesar del User-Agent): se trata como error explícito de upstream; sin remedio automático más allá de identificar el proyecto en el User-Agent.
- **Los enlaces de IF Archive pueden caducar**: la descarga responde error explícito; el catálogo no se enterera.
- **Crecimiento del directorio de historias**: los juegos importados ocupan disco y no hay borrado desde la UI (non-goal asumido); el tope de tamaño limita lo individual.
- **Licencias**: la allowlist inicial (IF Archive) acota el riesgo; juegos enlazados fuera de ella solo se muestran como referencia, nunca se copian.
- **El manifiesto `catalog.json` pasa a ser escrito por el servidor**: si un operador lo edita a mano, la importación añade entradas sin pisar las existentes (entrada por fichero).
