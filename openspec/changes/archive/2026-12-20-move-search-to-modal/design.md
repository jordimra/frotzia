# Design

## Context

Ver `proposal.md` — Why. Estado actual: `add-global-search` (archivado como `2026-12-20-add-global-search`) implementó la búsqueda dentro del panel lateral: el estado `searchOpen` de `App.tsx` sustituye el listado (`GameList`) por el campo, los filtros y los resultados mientras hay consulta activa, con debounce de 300 ms sobre `api.searchSessions`. Los diálogos del proyecto (`NewGameDialog`, `LibraryDialog`) ya establecen el patrón de modal con portal sobre `document.body`.

## Goals / Non-Goals

- **Goal**: mover la búsqueda a un modal con el mismo comportamiento funcional (campo, filtros, debounce, extractos, aviso de sin resultados) y el mismo punto de entrada («Buscar» en el panel).
- **Non-Goal**: cambiar el endpoint de búsqueda ni sus resultados; mover el botón «Buscar» de sitio; añadir claves i18n; tocar el panel lateral más allá de retirar la vista integrada.

## Decisions

- **D1 — Modal con portal, no vista en panel.** Coherente con `NewGameDialog`/`LibraryDialog`: `role="dialog"`, `aria-modal`, `aria-labelledby` con el título «Buscar»; el panel conserva el listado detrás del modal.
- **D2 — Campo y cierre.** El campo se abre con el foco (`autoFocus`), `aria-label` y placeholder existentes; Escape, «Cancelar» (`dict.cancel`) o re-clic en «Buscar» cierran el modal. El estado de la consulta vive dentro del modal: al desmontar se descarta, así que reabrir siempre empieza vacío.
- **D3 — Resultados.** Filtros [Todo, Juegos, Partidas] con `aria-pressed`; juegos filtrados en cliente (`trim().toLowerCase().includes`); partidas del endpoint con debounce de 300 ms, `role="status"` mientras carga y extracto del primer turno coincidente; aviso `searchNoResults` según el filtro activo.
- **D4 — Acciones de resultado.** Partida → cierra el modal y abre su conversación (marca visitada y cierra el panel en pantallas estrechas, comportamiento existente de `openSession`); juego → cierra el modal y abre «Nueva partida» sin preselección.
- **D5 — i18n.** Se reutilizan las claves existentes (`search`, `searchTabAll`, `searchTabGames`, `searchTabSessions`, `searchPlaceholder`, `searchNoResults`, `cancel`); no se añade ninguna.
- **D6 — Tests.** `SearchDialog.test.tsx`: filtros, debounce, mezcla de resultados, aviso de sin resultados, cierre y callbacks. `App.test.tsx`: el botón abre/cierra el modal, un resultado de partida abre su conversación y un resultado de juego abre «Nueva partida».

## Risks / Trade-offs

- [Pérdida de consulta al cerrar] → asumido: el cierre limpio es el comportamiento ya acordado en `add-global-search` (Escape/re-clic limpian).
- [El modal tapa el listado] → aceptado: es la superficie pedida; el panel queda visible al cerrar.

## Migration Plan

Sin datos que migrar (solo interfaz; el endpoint no cambia). Rollback: revert del commit (la búsqueda vuelve al panel lateral).

## Open Questions

(ninguna)
