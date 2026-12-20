# Design

## Context

Ver proposal.md (Why) para la evidencia recogida de la API real de IFDB (2026-12-21). Estado actual:

- `server/src/ifdb/client.ts`: `searchSchema` parsea `tuid`, `title`, `author`/`devsys` nullish; `viewgameSchema` parsea `identification.format`, `bibliographic.{title,author,description}` y `ifdb.{tuid,downloads.links[]}`. Los mapeos normalizan nullish a `""`/`undefined`/`null`.
- `server/src/web/ifdb-routes.ts`: `/ifdb/search` devuelve `{ results }` tal cual; `/ifdb/games/:tuid` reconstruye la respuesta campo a campo y solo incluye `description` cuando existe (patrón condicional vigente).
- `client/src/components/LibraryDialog.tsx` (`IfdbPanel`, tras redesign-ifdb-view): filas con título + sublínea `autor · sistema` y enlace externo; ficha inferior con autor, sistema, descargas y «x».
- Escala de valoración verificada: `starRating` es entero o medio (Zork 4 con 33 valoraciones; XYZZY 2.5); sin valoraciones viene `averageRating: null`, `numRatings: 0` y `starRating` ausente. `published.machine` puede ser fecha ISO («2022-05-11») o año suelto («2001»).
- i18n: `gameLanguage` existe pero significa «Idioma del juego» (filtro del catálogo); la ficha necesita una clave propia «Idioma».

## Goals / Non-Goals

**Goals:**

- Mostrar en la ficha todo lo útil que ya trae el contrato JSON de IFDB, ocultando lo no declarado.
- Enriquecer las filas de búsqueda con año y valoración sin recargar la lista con portadas.

**Non-Goals:**

- No se muestran reseñas (no están en el JSON; el scrape del HTML público queda descartado).
- No se parsea `ifdb.link`: la UI ya construye la URL pública desde el `tuid` (enlace de fila) y no se usará en la ficha.
- No cambian la descarga segura, la búsqueda (debounce/errores) ni el resto del flujo IFDB.
- No se añade portada a las filas (decisión del usuario: solo año y valoración).

## Decisions

### D1 — Esquemas y tipos: nullish en todo lo nuevo, estrictos en lo identificable

`searchSchema` gana `published: z.object({ machine: z.string().nullish() }).nullish()` y `starRating: z.number().nullish()` (ausente en juegos sin valorar). `viewgameSchema` gana en `bibliographic` `series`/`firstpublished`/`genre`/`language` nullish, y en `ifdb` `coverart: z.object({ url: z.string().min(1) }).nullish()`, `starRating`/`ratingCountTot` number nullish y `tags: z.array(z.object({ name: z.string().min(1) })).optional()`. `IfdbSearchResult` añade `year: string | null` (derivado de `published.machine` con `/^\d{4}/`) y `rating: number | null`. `IfdbGame` añade `series`, `firstPublished`, `genre`, `language` (`string | null`), `tags: readonly string[]`, `coverArtUrl: string | null`, `rating: number | null` y `ratingCount: number` (`ratingCountTot ?? 0`). La ruta replica los campos en la respuesta de la ficha (siempre, con null explícito; `description` conserva su condicional vigente).

### D2 — Ficha: portada, metadatos y descripción saneada

La ficha gana, junto al título: miniatura de portada (`coverArtUrl`, 48×64, `loading="lazy"`, se oculta si falla la carga) y filas de `dl` para serie, año (derivado de `firstPublished` con el mismo regex), género, idioma, etiquetas (unidas por «, ») y valoración (`★ N/5` + `(n)` con `title` explicativo), cada una solo si está declarada. El idioma se traduce con `Intl.DisplayNames` (locale del navegador) con reserva al código crudo. La descripción («About the Story») se renderiza bajo un encabezado, como texto plano en un bloque con `max-h-36 overflow-y-auto whitespace-pre-line`.

### D3 — Sanear la descripción con una función pura determinista

`ifdbDescriptionToText(html)` (exportada para tests): `<br>` y cierres de bloque (`p`, `div`, `li`, `ul`, `ol`, `h1-6`, `table`, `tr`, `blockquote`) y `<li>` de apertura → salto de línea; el resto de etiquetas se elimina; se decodifican las entidades básicas (`&amp;` `&lt;` `&gt;` `&quot;` `&#39;` `&nbsp;`) DESPUÉS de quitar etiquetas (nunca se re-procesa HTML); colapsa espacios y máximos 2 saltos consecutivos. Sin `dangerouslySetInnerHTML`: el texto se renderiza como texto (React escapa).

### D4 — Filas: año y valoración en la sublínea

La sublínea pasa a `[autor, sistema, año, ★ valoración].filter(≠ "").join(" · ")`; la valoración se formatea con un decimal máximo (`Math.round(n * 10) / 10`: «4», «2.5») y se oculta si `rating` es null. La URL del enlace externo no cambia (se construye desde `tuid`).

### D5 — i18n

8 claves nuevas (`ifdbSeries`, `ifdbYear`, `ifdbGenre`, `ifdbLanguage`, `ifdbTags`, `ifdbRating`, `ifdbAbout`, `ifdbRatingsCount`) en la interfaz `Dict` y los 6 locales; la paridad la exige el test de i18n existente. Sin pluralización: el número de valoraciones va entre paréntesis con `title` descriptivo.

### D6 — Tests

Servidor: `ifdb.test.ts` actualiza el `toEqual` de la búsqueda (nuevos campos null) y añade mapeo de año/valoración (fecha ISO y año suelto) y de la ficha enriquecida (con y sin valoración). Integración: `ifdb-routes.integration.test.ts` actualiza el `toEqual` de `/ifdb/search`. Cliente: `LibraryDialog.test.tsx` completa los fixtures (tipos requeridos), test de la ficha enriquecida (metadatos, valoración, portada, descripción sin `<br>`), test de sublínea con año y valoración, y tests unitarios de `ifdbDescriptionToText`.

## Risks / Trade-offs

- [Portada hotlinkada] la imagen se pide a `ifdb.org` desde el navegador del usuario (volumen mínimo, mismo origen que el enlace público); si falla, se oculta. Aceptado.
- [Idioma según locale del navegador] `Intl.DisplayNames` usa el locale del navegador, no el de la UI; divergencia posible pero cosmética, con reserva al código.
- [Descripción como texto plano] se pierden hipervínculos y formato rico de la descripción; a cambio, cero riesgo de inyección. Aceptado (el enlace canónico ya existe en la fila).

## Migration Plan

Sin migración de datos. Despliegue por la vía única (`npm run deploy -- --skip-checks` tras las comprobaciones locales); rollback: redesplegar el commit anterior.
