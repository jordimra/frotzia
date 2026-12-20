# Proposal

## Why

El selector de juegos del panel lateral se vuelve impracticable con bibliotecas grandes (la instalación actual tiene decenas de juegos) y concentra dos funciones que la interfaz ya duplica: elegir juego y configurar la partida. El usuario pide un único punto de entrada: quitar el desplegable del sidebar y convertir el botón `+` en «Nueva partida», que siempre abre el modal de creación, con la elección del juego (lista con búsqueda y orden) dentro del propio modal. Esto retira además el slice del colapso a 10 y `MoreGamesDialog` (cambio `add-more-games-dialog`, commit `cbcbf42`), que pierde su contexto al desaparecer el selector.

## What Changes

- Panel lateral: se elimina el `<select>` de juegos —incluido el colapso a 10 con opción «Más juegos…» y la opción fuera de línea introducidos en `cbcbf42`— y el botón `+` pasa a ser un botón visible «Nueva partida» (clave i18n `newGame` existente), siempre activo y siempre abierto del diálogo de creación.
- `NewGameDialog`: recibe el catálogo completo en lugar de un juego fijado. Muestra la lista de juegos con filtro de texto por título (sin distinción de mayúsculas) y orden conmutable A–Z/Z–A; elegir un juego revela sus opciones de configuración (idioma de escritura, idioma del juego, estilización, streaming) y el aviso de juego sin guardado cuando corresponde. Confirmar permanece deshabilitado hasta elegir juego; `onCreate` pasa a recibir `(gameId, options)`.
- Se elimina `MoreGamesDialog` y sus tests; el patrón de lista con búsqueda y orden se reimplementa dentro de `NewGameDialog`.
- i18n: se retiran las claves `moreGames` y `noSaveWarning` (quedan sin uso al desaparecer el selector y el botón `+`); se reutilizan `gamesFilter`, `sortAZ` y `sortZA` en la nueva lista.
- Catálogo vacío: el sidebar conserva el mensaje «no hay historias disponibles» y el modal muestra la misma nota con confirmar deshabilitado.
- Sin cambios en el servidor ni en la API; sin dependencias nuevas.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: se retiran los requisitos «Selector de catálogo de juegos largo» y «Diálogo de la lista completa de juegos» (el selector del panel desaparece); se modifican «Barra lateral de partidas» (botón «Nueva partida» en lugar de selector) y «Diálogo de configuración inicial al crear partida» (la elección del juego ocurre dentro del diálogo, con búsqueda y orden).

## Impact

- **Cliente**: `client/src/components/GameList.tsx` (fuera selector, colapso y botón `+`; entra el botón «Nueva partida»), `client/src/components/NewGameDialog.tsx` (picker integrado), eliminados `client/src/components/MoreGamesDialog.tsx` y su test, `client/src/i18n.ts` (claves `moreGames` y `noSaveWarning` fuera), tests adaptados (`GameList.test.tsx`, `App.test.tsx`) y nuevo `NewGameDialog.test.tsx`.
- **Servidor**: sin cambios. **API**: sin cambios. **Despliegue**: flujo habitual.
