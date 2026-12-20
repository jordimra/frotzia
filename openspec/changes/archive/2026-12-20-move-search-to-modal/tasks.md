# Tasks

## 1. Precondición

- [x] 1.1 Comprobar que la spec principal de `chat-interface` contiene el requisito «Búsqueda global en el panel lateral» tal como lo dejó `add-global-search`; si difiere, rebasar el delta (REMOVED/ADDED) a partir de la spec principal antes de implementar. Verificación: lectura del requisito y, si aplica, ajuste del delta.

## 2. Cliente: modal de búsqueda

- [x] 2.1 Crear `client/src/components/SearchDialog.tsx`: modal con portal (patrón de `NewGameDialog`/`LibraryDialog`), título «Buscar», campo con `autoFocus`, filtros [Todo, Juegos, Partidas] (`aria-pressed`), juegos filtrados en cliente, partidas del endpoint con debounce de 300 ms y `role="status"` mientras carga, extractos y aviso `searchNoResults`; Escape y «Cancelar» cierran. Verificación: `SearchDialog.test.tsx` (abrir/cerrar, filtros, debounce, mezcla de resultados, aviso de sin resultados, callbacks de resultado).

## 3. Wiring en App

- [x] 3.1 `App.tsx`: «Buscar» abre y cierra el modal; se retira la vista de búsqueda integrada en el panel; un resultado de partida abre su conversación y uno de juego abre «Nueva partida» sin preselección, cerrando el modal. Verificación: casos en `App.test.tsx` (tests de la búsqueda reescritos como modal).

## 4. Verificación global

- [x] 4.1 `npm run lint` y `npm run format:check` en verde.
- [x] 4.2 `npm test` completo (servidor y cliente) en verde.
- [x] 4.3 `openspec validate move-search-to-modal --strict` en verde.
