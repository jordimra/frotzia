# Proposal

## Why

El selector de juegos del panel lateral pinta todo el catálogo en un único `<select>`; cuando la biblioteca crece más allá de una decena de juegos —como la instalación actual, con decenas de `.z5`/`.z8` en la carpeta montada— la lista se vuelve impracticable. Este cambio retoma la parte del selector de la experiencia de cambio revertida `add-configurable-games-folder`: colapso de la lista con una opción «Más juegos...» y un diálogo con la lista completa, ordenable por título y con filtro de texto. El resto de aquel cambio (carpeta de juegos por usuario, modo solo lectura sin fichero) queda fuera de alcance.

## What Changes

- `GameList`: si el catálogo tiene más de 10 juegos, el selector muestra los primeros 10 (en orden de catálogo) y una opción «Más juegos...»; con 10 juegos o menos se comporta exactamente igual que ahora. Si la selección queda fuera del tramo en línea (elegida en el diálogo), ese juego se añade al selector para que no quede vacío.
- Nuevo `MoreGamesDialog` (mismo patrón portal que `ConfirmDialog`/`NewGameDialog`): lista completa de juegos, conmutador de orden por título A–Z/Z–A y filtro de texto por título sin distinción de mayúsculas; elegir un juego fija la selección del panel y cierra el diálogo, cancelar no cambia la selección.
- i18n: cuatro claves nuevas (`moreGames`, `gamesFilter`, `sortAZ`, `sortZA`) en los 6 idiomas.
- Sin cambios en el servidor ni en la API; sin dependencias nuevas.

Queda excluido (perteneció al cambio revertido, fuera de alcance): ajuste `gamesDir` por usuario, modo solo lectura de partidas sin fichero de juego, marca y banner de «juego no disponible».

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: requisitos nuevos para el selector de catálogo de juegos largo (colapso a 10 con «Más juegos...») y el diálogo de la lista completa (orden por título, filtro de texto, selección que se refleja en el panel); textos i18n en los 6 idiomas.

## Impact

- **Cliente**: `client/src/components/GameList.tsx` (colapso y opción centinela), nuevo `client/src/components/MoreGamesDialog.tsx`, tests en `client/src/components/GameList.test.tsx` y nuevo `client/src/components/MoreGamesDialog.test.tsx`, `client/src/i18n.ts` (claves y textos en 6 idiomas).
- **Servidor**: sin cambios. **API**: sin cambios. **Despliegue**: sin cambios (mismo flujo habitual).
