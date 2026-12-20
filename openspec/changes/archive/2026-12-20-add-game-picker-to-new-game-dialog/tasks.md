# Tasks

## 1. Diálogo de creación con lista de juegos y entrada en el sidebar

- [x] 1.1 Reescribir `NewGameDialog`: props `games: readonly GameItem[]` y `onCreate(gameId, options)`; estado interno de juego elegido (ninguno al abrir); lista con filtro de texto por título (trim, sin distinción de mayúsculas) y conmutador de orden A–Z/Z–A (`localeCompare`, default A–Z), zona con scroll y elección marcada; zona de opciones revelada tras elegir (aviso `noSaveConfirm` si `!savesSupported`, idioma de escritura, idioma del juego, estilización, streaming con sus defaults actuales); confirmar deshabilitado sin juego elegido. Verificación: nuevo `NewGameDialog.test.tsx` en verde (lista con búsqueda y orden, elegir revela opciones y marca, aviso de no guardado, confirmar deshabilitado, `onCreate` recibe gameId y opciones, `pending` bloquea).
- [x] 1.2 En el mismo paso, reconectar `GameList`: botón visible «Nueva partida» (`dict.newGame`, siempre activo) que abre el diálogo pasando `games`; fuera el `<select>`, el colapso (`MAX_INLINE_GAMES`, `MORE_GAMES_OPTION`, `moreOpen`, `selectedOutOfLine`, `selected`/`gameId`/`selectedGame`), el estado `dialogGameId` y el botón `+`; conservar el mensaje de catálogo vacío; eliminar `MoreGamesDialog.tsx` y su test; retirar la clave i18n `moreGames` (interfaz + 6 diccionarios) reutilizando `gamesFilter`/`sortAZ`/`sortZA`; adaptar `GameList.test.tsx` (fuera tests de colapso, creación adaptada a la elección en el diálogo). Verificación: `npm run build --workspace=@frotzia/client` y `GameList.test.tsx` en verde.

## 2. Flujo de creación en App

- [x] 2.1 Adaptar los flujos de creación de `App.test.tsx`: tras abrir el diálogo, elegir juego en la lista antes de configurar y confirmar. Verificación: `App.test.tsx` en verde.

## 3. Verificación global

- [x] 3.1 `npm test`, `npm run build`, `npm run lint` y `npm run format:check` en verde, y `openspec validate add-game-picker-to-new-game-dialog --strict` válido.

## Workflow follow-up

- Commit único y push a `master` tras la revisión del usuario.
- Despliegue con `node scripts/deploy.mjs` y verificación de `http://servidor:1111/health` (flujo habitual del proyecto).
- Archivar el cambio con sync de specs (`openspec/changes/add-game-picker-to-new-game-dialog` → `archive/`) cuando el usuario lo apruebe.
