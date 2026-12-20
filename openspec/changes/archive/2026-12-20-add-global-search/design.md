# Design

## Context

Ver `proposal.md` — Why. Estado actual: el botón «Buscar» vive en la cabecera del panel (`App.tsx`, deshabilitado); `GameList.tsx` renderiza el listado completo (hoy sin paginar). Los turnos se persisten en la colección `turns` con `input`, `command`, `rawOutput` y `styledOutput` opcional (`server/src/store/repositories.ts`); el listado de partidas (`GET /sessions`) ya resuelve el título efectivo y el estado fijado. El diálogo «Nueva partida» ya filtra el catálogo por título en el cliente.

## Goals / Non-Goals

- **Goal**: búsqueda global del panel (juegos en cliente, partidas por título y conversación en servidor) con filtros [Todo, Juegos, Partidas] y extracto de coincidencias.
- **Non-Goal**: resaltado/navegación a la posición exacta del turno coincidente dentro de la conversación; búsqueda en `styledOutput` (deriva de la salida cruda); indexación `$text` de MongoDB; búsqueda dentro del catálogo por campos distintos del título.

## Decisions

- **D1 — Vista de resultados en el propio panel.** Con consulta activa, el panel sustituye el listado por los resultados (filtros arriba); Escape o re-clic en «Buscar» cierra y limpia, restaurando el listado. Alternativa descartada: diálogo modal (rompería el patrón de acceso rápido junto al panel).
- **D2 — Endpoint `GET /sessions/search?q=`.** Autenticado, siempre acotado al `userId` de la sesión. Parámetros: `q` (1–80 tras trim; vacío o demasiado largo → 400) y resultado limitado (20 partidas). Consulta case-insensitive (`$regex` con opción `i`, escapando metacarácteres) sobre `turns` con `$or`: `input`, `rawOutput` y título de la partida (vía `customTitle`/juego). Extracto: ~120 caracteres centrados en la primera coincidencia de cada partida. Alternativa descartada: `$text` index (gestión de índices y stopwords innecesarias para este volumen); búsqueda solo de títulos en cliente (no cubre conversaciones).
- **D3 — Mezcla en cliente.** `App` posee `searchOpen`/`searchQuery`; los juegos se filtran en cliente (`trim().toLowerCase().includes`, patrón de `NewGameDialog`) y las partidas llegan del endpoint con debounce de 300 ms. Los filtros [Todo, Juegos, Partidas] acotan la vista de resultados; «Todo» muestra ambos grupos con sus etiquetas.
- **D4 — Abrir resultados.** Partida → flujo de apertura existente (marca visitada, `lastSeen`, cierre del panel en pantalla estrecha). Juego → abre «Nueva partida» sin preselección (la preselección `initialGameId` llega con `add-game-library`; sin dependencia dura entre cambios).
- **D5 — i18n.** Claves nuevas: `searchTabAll`, `searchTabGames`, `searchTabSessions`, `searchPlaceholder`, `searchNoResults` en los 6 idiomas.
- **D6 — Accesibilidad.** El campo lleva `aria-label={dict.search}` y `autoFocus` al abrir; el botón «Buscar» añade `aria-expanded`; los filtros son botones con `aria-pressed`; el estado «cargando resultados» se informa con `role="status"`. Tests con `getAttribute` (jsdom).

## Risks / Trade-offs

- [`$regex` sobre `turns` sin índice puede ser lento con grandes volúmenes] → resultados limitados a 20 y consulta acotada por usuario; si el volumen crece, migrar a `$text` o índice dedicado (fuera de alcance).
- [El extracto puede mostrar texto estilizado vs. crudo] → se extracta siempre de la salida cruda (`rawOutput`), que es texto estable.
- [`add-game-library` comparte el escenario «Botones de acceso rápido»] → orden de aplicación: este cambio primero (su delta ya refleja «Buscar» activo).

## Migration Plan

Sin datos que migrar (consultas sobre colección existente). Rollback: revert del commit; el botón vuelve a su estado deshabilitado anterior.

## Open Questions

(ninguna)
