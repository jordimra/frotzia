# Design

## Context

Ver `proposal.md` — Why. Estado actual: el botón «Biblioteca» vive en `App.tsx` como _placeholder_ deshabilitado (slot `belowNewGameAction` de `GameList`). El catálogo está disponible vía `GET /games` (`GameItem`: `id`, `title`, `savesSupported`, `gameLanguage`, estado de confirmación); el descubrimiento del catálogo (`server/src/game/`) forma las entradas desde `catalog.json`/ficheros `.zN` y registra de la cabecera Z-machine versión, release, serial y checksum. El diálogo «Nueva partida» (`NewGameDialog.tsx`) ya implementa filtro por título (`gamesFilter`, `trim().toLowerCase().includes`) y orden conmutable (`sortAZ`/`sortZA`), y se renderiza en `document.body` mediante portal.

**Dependencia de orden**: el bloque MODIFIED de la spec de `chat-interface` asume que `add-global-search` ya está sincronizado (escenario «Botones de acceso rápido» con «Buscar» activo). Si este cambio se aplicara antes, el bloque debe rebasarse a partir de `openspec/specs/chat-interface/spec.md` en ese momento.

## Goals / Non-Goals

- **Goal**: diálogo de catálogo navegable (filtro por título, filtro por idioma, orden, indicadores por juego, detalle por juego) reutilizando el catálogo del servidor, con entrada al flujo de creación existente.
- **Non-Goal**: crear partidas directamente desde la biblioteca sin pasar por «Nueva partida»; mostrar el estado interno de confirmación del idioma (`confirmed`/`pending`); exponer serial/checksum de la cabecera; paginación (el catálogo completo cabe en el cliente, igual que hoy en «Nueva partida»).

## Decisions

- **D1 — Diálogo modal con portal, no vista completa.** Coherente con los diálogos existentes y con que el área principal conserve la conversación/vista de selección. Alternativa descartada: vista a página completa (pelearía con la vista de selección y ampliaría el estado de `App`).
- **D2 — Listado sin cambios de servidor; detalle con endpoint nuevo.** `GET /games` ya sirve el listado (título, `savesSupported`, `gameLanguage`). El detalle (versión, release, descripción) requiere `GET /games/:id`, porque hoy esos datos de cabecera no se exponen; serial y checksum quedan internos.
- **D3 — «Jugar» enlaza con el flujo de creación existente.** El botón cierra la biblioteca y abre `NewGameDialog` con un nuevo prop opcional `initialGameId?: string` que preselecciona el juego. Alternativa descartada: crear directamente con la última configuración recordada — el flujo de creación exige ajustes visibles y confirmación (spec «Diálogo de nueva partida»).
- **D4 — Filtros del diálogo.** Filtro de título con el patrón de `NewGameDialog` (mismas claves `gamesFilter`/`sortAZ`/`sortZA`, misma expresión de coincidencia, orden A–Z por defecto). Filtro por idioma: selector con «Todos los idiomas» (`languageFilterAll`) más los códigos `gameLanguage` distintos presentes en el catálogo (ordenados); los juegos con idioma nulo solo aparecen con «Todos».
- **D5 — Detalle como vista conmutable dentro del mismo diálogo.** Pulsar el detalle de una entrada sustituye la lista por la vista de detalle (título, versión, release, descripción si existe, idioma, soporte de guardado) con un control de volver a la lista; «Jugar» sigue disponible desde ahí. Alternativa descartada: panel lateral dentro del diálogo (espacio insuficiente en el ancho actual del modal).
- **D6 — `description` en el manifiesto.** Clave opcional de texto en `catalog.json`; validación estricta coherente con `introInputs`/`saves`: valor no textual excluye la historia y registra el motivo. Sin descripción, el detalle no incluye el campo.
- **D7 — Contenido de cada entrada del listado**: título + badge con el código de idioma cuando `gameLanguage` no es nulo + badge de no guardado (`noSaveBadge`) cuando `savesSupported` es false. El aviso largo `noSaveConfirm` sigue reservándose al diálogo de creación.
- **D8 — i18n**: claves nuevas en `i18n.ts` (`playGame`, `libraryNoResults`, `noSaveBadge`, `gameDetails`, `libraryVersion`, `libraryRelease`, `libraryDescription`, `languageFilterAll`) en los 6 idiomas; el resto (`library`, `gamesFilter`, `sortAZ`, `sortZA`, `noStoriesAvailable`, `cancel`) se reutiliza.
- **D9 — Pantalla estrecha**: abrir la biblioteca cierra el panel como superposición (`setNavOpen(false)`), igual que abrir una partida; el portal cubre la ventana.
- **D10 — Accesibilidad**: `role="dialog"` + `aria-modal` + `aria-labelledby` (título «Biblioteca»); nombres accesibles en filtro, conmutador, detalle y «Jugar»; vista de detalle anunciada con su propio encabezado; tests con `getAttribute` para atributos aria (jsdom).

## Risks / Trade-offs

- [Aplicación fuera de orden respecto a `add-global-search`] → dependencia documentada aquí y en el proposal; el primer task de implementación verifica el estado del escenario en la spec principal y rebasa el delta si es necesario.
- [Duplicación visual parcial entre la lista de la biblioteca y la de «Nueva partida»] → aceptable: son superficies distintas (explorar vs. crear); se comparte el patrón de filtro/orden, no el código de listas.
- [El endpoint de detalle amplía la superficie de exposición del catálogo] → solo campos no sensibles (versión, release, descripción del manifiesto); serial/checksum y rutas quedan excluidos por diseño (D2, spec `game-catalog`).

## Migration Plan

Sin datos que migrar (la `description` es opcional; el manifiesto existente sigue siendo válido). Rollback: revert del commit (el botón vuelve a su estado deshabilitado anterior; `initialGameId` y `GET /games/:id` quedan inertes).

## Open Questions

(ninguna)
