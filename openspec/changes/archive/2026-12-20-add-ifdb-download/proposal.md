# Proposal

## Why

Hoy los juegos entran en `frotzia` solo colocándolos a mano en `STORIES_DIR` (vía `npm run fixtures` o copias manuales). IFDB (ifdb.org) es el catálogo comunitario de referencia de la ficción interactiva y expone APIs JSON públicas (`search?json` y `viewgame?json`) que permiten buscar juegos y obtener sus enlaces de descarga. Dar de alta un juego debería poder hacerse desde la propia biblioteca de la interfaz, sin acceso al servidor.

## What Changes

- El servidor gana un módulo IFDB que consulta la API de IFDB **desde el servidor** (Cloudflare exige User-Agent propio y no hay CORS; el navegador no puede llamarla directamente).
- Nuevas rutas autenticadas: búsqueda de juegos en IFDB, detalle de una ficha de IFDB con sus opciones de descarga, y descarga segura de un fichero.
- La descarga se restringe a enlaces **jugables (`isGame`) con formato z-code y host en una allowlist** (de entrada `ifarchive.org`); los demás enlaces solo se muestran como referencia. El fichero se valida (cabecera Z-machine) antes de entrar en `STORIES_DIR` y el juego pasa al catálogo **sin reiniciar** el servidor.
- El diálogo «Biblioteca» añade una vista de búsqueda en IFDB: buscar, ver resultados, elegir y descargar; tras la descarga el juego aparece en el catálogo local.
- Los juegos importados arrancan con `gameLanguage` pendiente (la detección automática los confirma al jugarse), como cualquier juego nuevo del directorio.
- Fuera de alcance: Glulx y otros formatos (el catálogo y el runtime solo admiten Z-machine); un juego no descargable se ofrece solo como información.

## Capabilities

### New Capabilities

- `ifdb-import`: descubrimiento y descarga de juegos desde IFDB a través del servidor — búsqueda y ficha de IFDB en proxy autenticado, política de descarga segura (allowlist de hosts, https, tope de tamaño, validación de cabecera Z-machine) e incorporación del juego al catálogo en tiempo de ejecución.

### Modified Capabilities

- `game-catalog`: el catálogo deja de formarse solo al arrancar; un juego importado en tiempo de ejecución MUST incorporarse al catálogo validando su fichero, con título tomado de IFDB y `gameLanguage` pendiente.
- `chat-interface`: el diálogo «Biblioteca» MUST incluir una vista de búsqueda en IFDB (búsqueda, resultados, descarga y su feedback), además del listado del catálogo local.

## Impact

- **Servidor**: nuevo módulo `server/src/ifdb/` (cliente de la API y política de descarga), nuevas rutas en la app Fastify, sección `ifdb` en la configuración (allowlist de hosts, User-Agent, tope de tamaño), capacidad de recargar el catálogo en memoria tras una descarga (`catalog`/`game-routes`), entrada en `catalog.json`/`catalog-sync` para persistir título e idioma del juego importado.
- **Cliente**: `api.ts` (tres llamadas nuevas), `LibraryDialog.tsx` (vista IFDB), `i18n.ts` (claves en 6 idiomas).
- **Seguridad**: las URLs de descarga nunca vienen del cliente; el servidor resuelve el enlace desde la ficha de IFDB y aplica allowlist. Riesgo SSRF mitigado con https + hostname exacto + sin seguir redirecciones fuera de la allowlist.
- **Dependencias externas**: ifdb.org (búsqueda y fichas, bajo volumen, User-Agent propio) y los hosts de la allowlist (IF Archive) para los ficheros.
