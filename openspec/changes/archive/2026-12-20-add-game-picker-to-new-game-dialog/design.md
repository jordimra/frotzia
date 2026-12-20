# Design

## Context

Ver proposal.md (Why). Estado actual que condiciona el diseño (tras `cbcbf42`):

- `GameList.tsx`: fila de `<select>` de juegos colapsado a `MAX_INLINE_GAMES = 10` con opción centinela `__more_games__` y opción fuera de línea para la selección; botón `+` (icono, `aria-label` = `dict.newGame`) que abre `NewGameDialog` para el juego seleccionado; mensaje `dict.noStoriesAvailable` cuando el catálogo está vacío (en ese caso la fila select+botón se sustituye por el mensaje).
- `NewGameDialog.tsx`: recibe `game: GameItem` fijado; opciones de escritura/juego, estilización y streaming (defaults desde `getLastNewGameOptions()` de localStorage), aviso `noSaveConfirm` si `!game.savesSupported`, estado `pending` que bloquea botones, y `onCreate(options)` — el `gameId` lo aporta el padre.
- `MoreGamesDialog.tsx` (de `cbcbf42`): lista con filtro y orden A–Z/Z–A — patrón a reimplementar dentro de `NewGameDialog` y componente a eliminar.
- Tests de creación en `App.test.tsx`: abren el diálogo con `findByRole("button", { name: "Neues Spiel" })` (nombre accesible actual del botón `+`) y usan los `combobox` del diálogo (`[0]` = idioma de escritura).

## Goals / Non-Goals

**Goals:**

- Un único punto de entrada de creación: botón «Nueva partida» en el sidebar que siempre abre el diálogo.
- Elección del juego dentro del diálogo, con lista completa, búsqueda por título y orden conmutable.
- Retirar limpiamente el slice de `cbcbf42` (colapso + `MoreGamesDialog`) sin dejar código ni claves muerto.

**Non-Goals:**

- Cambios en `Conversation`, ajustes, API o servidor.
- Persistir la última selección de juego (las opciones de configuración ya se recuerdan; el juego elegido no).
- Búsqueda por gameId o filtros múltiples: solo filtro de texto por título.

## Decisions

### D1. Sidebar: botón «Nueva partida», sin selector

El botón `+` pasa a botón visible con el texto `dict.newGame` (mismo nombre accesible, los tests de App siguen encontrándolo por nombre), ancho completo, siempre activo. Se eliminan el `<select>`, el estado `selected`/`gameId`/`selectedGame`, todo el colapso (`MAX_INLINE_GAMES`, `MORE_GAMES_OPTION`, `moreOpen`, `selectedOutOfLine`) y el estado `dialogGameId` (el diálogo ya no depende de un juego preseleccionado). El mensaje de catálogo vacío (`dict.noStoriesAvailable`) se conserva en el sidebar; el botón se mantiene porque «siempre lanza el modal». Alternativa descartada: ocultar el botón con catálogo vacío — contradice «siempre lanza el modal» y el aviso ya vive en el diálogo.

### D2. `NewGameDialog`: props y flujo

Props: `games: readonly GameItem[]` (catálogo completo), `onCreate: (gameId: string, options: NewGameOptions) => void`, `pending`, `onCancel`, `dict`. Estado interno `selectedGameId: string` (inicial `""` = sin elegir). El diálogo se divide en dos zonas: (1) lista de juegos —filtro de texto (trim, minúsculas) + conmutador de orden A–Z/Z–A (`localeCompare`, default A–Z), altura acotada con scroll, juego elegido marcado; (2) zona de opciones —solo tras elegir juego: aviso `noSaveConfirm` si `!savesSupported`, idioma de escritura, idioma del juego, estilización y streaming (defaults y memoria `getLastNewGameOptions()` sin cambios). Confirmar deshabilitado sin juego elegido o con `pending`; el título del diálogo vuelve a ser solo `dict.newGame` (el juego elegido se ve en la lista y su aviso en la zona de opciones). `GameList` pasa a `onCreate(gameId, options)` → `onCreate` del prop existente. Alternativa descartada: preseleccionar el primer juego — el usuario pide que las opciones aparezcan al elegir.

### D3. Retiro del slice `cbcbf42`

Se eliminan `MoreGamesDialog.tsx` y `MoreGamesDialog.test.tsx`; de i18n se retiran `moreGames` y `noSaveWarning` (interfaz `Dict` + 6 diccionarios; la segunda queda sin uso al perder el botón `+` su `title` de aviso) y se reutilizan `gamesFilter`, `sortAZ` y `sortZA` en la nueva lista (mismos textos). Alternativa descartada: conservar `MoreGamesDialog` y composition con `NewGameDialog` — acopla dos diálogos para un caso de uso que ahora vive en uno.

### D4. Tests

- Nuevo `NewGameDialog.test.tsx`: lista con búsqueda y orden (y conmutación), elegir juego revela opciones y marca la selección, aviso de no guardado según el juego, confirmar deshabilitado sin elección, `onCreate` recibe `(gameId, options)`, `pending` bloquea.
- `GameList.test.tsx`: fuera los tests de colapso; los de creación se adaptan (el botón «Nueva partida» abre el diálogo; la elección de juego ocurre en el diálogo).
- `App.test.tsx`: los flujos de creación añaden el paso de elegir juego en la lista del diálogo antes de configurar y confirmar.

## Risks / Trade-offs

- [Bibliotecas muy grandes (cientos de juegos)] → lista con scroll de altura acotada; sin virtualización (caso no esperado en una instalación local).
- [Cambiar de juego con opciones ya ajustadas] → las opciones de configuración no se resetean al cambiar de juego (siguen la última selección/memoria); solo el aviso de guardado y las opciones visibles siguen al juego elegido. Comportamiento intencional.
- [Accesibilidad de la lista] → cada juego es un botón con su título como nombre accesible; el filtro lleva placeholder y etiqueta accesible (mismo patrón que el diálogo retirado).

## Migration Plan

Sin migración de datos ni de API: cambio solo de cliente. Despliegue habitual (`npm run deploy`); verificación con `/health` y carga de la aplicación. Rollback: reversión del despliegue.

## Open Questions

(ninguna)
