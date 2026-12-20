# Proposal

## Why

La búsqueda global implementada en `add-global-search` integró el campo y los resultados dentro del panel lateral, sustituyendo al listado de partidas mientras hay consulta activa. La superficie acordada para explorar y buscar es un modal, coherente con los demás diálogos («Nueva partida», «Biblioteca»): el área principal conserva la conversación o el listado y la búsqueda queda como superposición independiente.

## What Changes

- «Buscar» sigue siendo el botón de acceso rápido del panel, pero ahora abre un diálogo modal con portal (patrón de `NewGameDialog` y `LibraryDialog`) en lugar de sustituir el contenido del panel.
- El modal contiene el campo de búsqueda (foco al abrir), los filtros [Todo, Juegos, Partidas], los resultados (juegos filtrados en cliente, partidas del endpoint con extracto) y el aviso de sin resultados.
- Escape o «Cancelar» cierran el modal y limpian la consulta; re-clic en «Buscar» también cierra.
- Un resultado de partida abre su conversación (y cierra el panel en pantallas estrechas, como hoy); un resultado de juego abre «Nueva partida» sin preselección.
- Sin claves i18n nuevas: se reutilizan `search`, `searchTabAll`, `searchTabGames`, `searchTabSessions`, `searchPlaceholder`, `searchNoResults` y `cancel`.
- Sin cambios de servidor: el endpoint `GET /sessions/search` y su contrato no se tocan.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: se retira el requisito «Búsqueda global en el panel lateral» y se añade «Búsqueda global en un modal» con el mismo comportamiento funcional en superficie modal.

## Impact

- Cliente: `client/src/components/SearchDialog.tsx` (nuevo), `client/src/components/SearchDialog.test.tsx` (nuevo), `client/src/App.tsx` (el botón abre el modal; se retira la vista en panel), `client/src/App.test.tsx` (tests de la búsqueda reescritos como modal).
- Servidor: sin impacto.
- Tests: `SearchDialog.test.tsx` (nuevo), `App.test.tsx` (wiring).
