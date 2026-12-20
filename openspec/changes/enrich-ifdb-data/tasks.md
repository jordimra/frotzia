# Tasks

## 1. Cliente IFDB del servidor

- [x] 1.1 En `server/src/ifdb/client.ts`: ampliar `searchSchema` (`published.machine`, `starRating`) y `viewgameSchema` (`series`, `firstpublished`, `genre`, `language`, `coverart`, `starRating`, `ratingCountTot`, `tags`), los tipos `IfdbSearchResult`/`IfdbGame` y los mapeos (año derivado, `ratingCountTot ?? 0`, tags a nombres) (D1). Verificación: `npm run build`.
- [x] 1.2 En `server/src/web/ifdb-routes.ts`: exponer los campos nuevos en la respuesta de `/ifdb/games/:tuid` (D1). Verificación: `npm run build`.

## 2. Tests de servidor

- [x] 2.1 En `server/test/ifdb.test.ts`: actualizar el `toEqual` de la búsqueda (año/valoración null), añadir mapeo de año y valoración (fecha ISO y año suelto, sin valorar) y ficha enriquecida (con y sin valoración, tags, portada) (D6). Verificación: `npx vitest run --root server test/ifdb.test.ts`.
- [x] 2.2 En `server/test/ifdb-routes.integration.test.ts`: actualizar el `toEqual` de `/ifdb/search` (D6). Verificación: la suite de integración en verde.

## 3. Cliente web

- [x] 3.1 En `client/src/api.ts`: ampliar los tipos `IfdbSearchResult` e `IfdbGame` (D1). En `client/src/i18n.ts`: 8 claves nuevas en la interfaz y los 6 locales (D5). Verificación: test de paridad de i18n en verde.
- [x] 3.2 En `client/src/components/LibraryDialog.tsx`: helpers puros (`yearOf`, `formatStars`, `languageName`, `ifdbDescriptionToText` exportada) (D2, D3); sublínea de fila con año y valoración (D4); ficha con portada, metadatos y descripción saneada con scroll interno (D2). Verificación: `npm run build`.

## 4. Tests de cliente y verificación integral

- [x] 4.1 En `client/src/components/LibraryDialog.test.tsx`: completar fixtures, test de ficha enriquecida, test de sublínea con año y valoración y tests unitarios de `ifdbDescriptionToText` (D6). Verificación: `npx vitest run --root client`.
- [x] 4.2 Ejecutar las comprobaciones del repo: `npm test`, `npm run format`, `npm run lint` y `npm run build`. Verificación: todo en verde.
