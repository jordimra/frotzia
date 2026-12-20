# Proposal

## Why

La ficha de detalle de IFDB muestra una miseria de los datos que la API JSON ya devuelve: el usuario comparó la página pública de un juego («Freeway Fighter», TUID `kx7ml554rmxm60pz`) con nuestra ficha y solo hay título, autor, sistema y descargas. Evidencia recogida de la API real (2026-12-21):

- `viewgame?json` trae además en `bibliographic`: `series`, `firstpublished`, `genre`, `language` y `description` (esta última ya se parsea pero no se muestra; contiene HTML con `<br>`).
- `viewgame?json` trae en `ifdb`: `coverart.url`, `starRating` (escala 0–5, enteros o medios: Zork 4, XYZZY 2.5), `ratingCountTot`, `tags[]` (`{name, tagcnt, gamecnt}`) y `link`.
- `search?json` trae por juego `published.machine` (fecha ISO o año suelto, p. ej. «2001»), `starRating` y `numRatings`; los juegos sin valorar vienen con `averageRating: null`, `numRatings: 0` y `starRating` ausente.
- Las reseñas («1 review») NO están en el contrato JSON (solo en el HTML público); se excluyen.

## What Changes

- El cliente IFDB del servidor parsea y expone los campos enriquecidos: búsqueda con `year` (derivado de `published.machine`) y `rating` (`starRating`); ficha con `series`, `firstPublished`, `genre`, `language`, `tags`, `coverArtUrl`, `rating` y `ratingCount`. Todos nullish-tolerantes (contrato real IFDB: ausente o null).
- La ruta `/ifdb/games/:tuid` expone los nuevos campos; `/ifdb/search` los lleva ya en el mapeo.
- Las filas de resultados muestran año y valoración (★ N) cuando IFDB los declare.
- La ficha muestra: miniatura de portada, serie, año, género, idioma (nombre vía `Intl.DisplayNames` con reserva al código), etiquetas, valoración (★ N/5 y nº de valoraciones) y la descripción «About the Story» como texto plano saneado (saltos de párrafo, sin etiquetas visibles), con scroll interno.
- 8 claves i18n nuevas en los 6 idiomas.
- Sin cambios en la descarga segura ni en el resto del flujo IFDB.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: requisito ADDED «Datos enriquecidos de IFDB en la lista y la ficha» (filas con año y valoración; ficha con metadatos completos y descripción saneada; reseñas excluidas por no estar en el contrato JSON).

## Impact

- `server/src/ifdb/client.ts` (esquemas, tipos y mapeos), `server/src/web/ifdb-routes.ts` (respuesta de la ficha), `server/test/ifdb.test.ts` y `server/test/ifdb-routes.integration.test.ts` (el `toEqual` de búsqueda cambia de forma), `client/src/api.ts` (tipos), `client/src/i18n.ts` (8 claves × 6 locales), `client/src/components/LibraryDialog.tsx` (fila y ficha enriquecidas, helpers puros) y `client/src/components/LibraryDialog.test.tsx`.
- Sin cambios en dependencias ni en el contrato de descarga.
