# Design

## Context

Ver `proposal.md` — Why. Estado actual: `PlaySessionDoc` ya tiene `pinned` y `customTitle` (patrón de flags por partida con endpoints `PATCH /sessions/:id/settings` y `PATCH /sessions/:id/title`); `GameList.tsx` agrupa en subsecciones «Fijados»/«Partidas» con sus controles de fila (fijar, menú «...» con renombrar/eliminar); `Conversation.tsx` muestra el historial y el campo de entrada según el estado de la partida (ocupada, terminada). El flujo de aplicación acordado sitúa este cambio después de `add-global-search` y `add-game-library`.

**Dependencia de orden**: el bloque MODIFIED de la spec asume que `add-global-search` y `add-game-library` ya están sincronizados (escenario «Botones de acceso rápido» con ambos botones activos). Si se aplicara antes, el bloque debe rebasarse a partir de `openspec/specs/chat-interface/spec.md` en ese momento.

## Goals / Non-Goals

- **Goal**: archivar/desarchivar partidas desde el menú de fila, nueva subsección «Partidas archivadas» y conversación de solo lectura para archivadas.
- **Non-Goal**: archivado automático al terminar una partida (el archivo es manual); editar el historial archivado (el rollback por edición sigue disponible solo en partidas no archivadas); migrar partidas terminadas existentes al archivo.

## Decisions

- **D1 — Flag `archived` en `PlaySessionDoc`** con el mismo patrón que `pinned`: método de repositorio `setArchived`, `PATCH /sessions/:id/archive` con body `{ archived: boolean }` validado con Zod (ajena → 404) y `GET /sessions` informando del estado.
- **D2 — Agrupación de subsecciones**: «Fijados» = `pinned && !archived`; «Partidas en curso» = `!pinned && !archived`; «Partidas archivadas» = `archived`. Las filas archivadas no muestran botón de fijado ni indicadores de actividad; su menú «...» ofrece «Desarchivar» y «Eliminar» (con la confirmación existente).
- **D3 — Solo lectura en `Conversation`**: prop opcional `readOnly` que oculta el campo de entrada y el botón de envío, muestra el aviso `archivedReadOnly` y deshabilita las acciones de edición de mensajes (el rollback exige escribir turnos nuevos). `App` la deriva del estado archivado de la partida abierta, de modo que archivar la partida abierta la vuelve de inmediato de solo lectura y desarchivarla la restaura.
- **D4 — i18n**: nuevo valor de `sidebarGames` («Partidas en curso» y equivalentes) y claves nuevas `sidebarArchived`, `archiveSession`, `unarchiveSession`, `archivedReadOnly` en los 6 idiomas.
- **D5 — Interacción con la búsqueda global**: el endpoint `GET /sessions/search` de `add-global-search` incluye partidas archivadas en sus resultados; abrirlas desde resultados muestra la conversación de solo lectura (D3). Sin cambios adicionales en ese endpoint.
- **D6 — Tests**: repositorio (archivar/desarchivar persiste, listado informa), rutas (200/400/404 en `PATCH archive`), `GameList` (tres subsecciones, menú por tipo de fila, renombrado del título de sección), `Conversation` (modo solo lectura oculta entrada y muestra aviso), `App` (archivar la abierta vuelve solo lectura).

## Risks / Trade-offs

- [El usuario archiva por error] → desarchivar es una acción simétrica inmediata en el menú de la fila; no hay destrucción de datos.
- [Partidas terminadas siguen apareciendo en «Partidas en curso»] → decisión consciente (archivado manual); el lock de «juego terminado» ya informa su estado.
- [Conflictos de delta con cambios previos en la barra lateral] → dependencia de orden documentada; el primer task verifica el estado de la spec principal y rebasa el bloque MODIFIED si procede.

## Migration Plan

Sin migración de datos (el flag nace ausente = no archivado). Rollback: revert del commit; las partidas archivadas vuelven a «Partidas» conservando su historial (el campo `archived` queda huérfano en Mongo, inerte).

## Open Questions

(ninguna)
