# Proposal

## Why

El botón «Biblioteca» quedó como _placeholder_ deshabilitado en `redesign-main-layout` (D7), con la funcionalidad aplazada a un cambio posterior. Hoy el catálogo solo es accesible a través de la lista compacta del diálogo «Nueva partida»: el usuario no puede explorar qué hay disponible (títulos, idiomas, soporte de guardado) ni conocer un juego antes de comprometerse a crear una partida. La vista acordada es un catálogo navegable con detalle por juego y filtro por idioma, reutilizando `GET /games`.

## What Changes

- «Biblioteca» (botón debajo de «Nueva partida») deja de estar deshabilitado: al pulsarlo se abre un diálogo con el catálogo de juegos del servidor.
- El diálogo lista cada juego con su título, su idioma de juego cuando se conoce y un indicador si no admite guardado; incluye filtro por título, **filtro por idioma** (códigos presentes en el catálogo) y conmutador de orden A–Z/Z–A (mismo patrón que «Nueva partida»), con avisos de catálogo vacío y de filtro sin coincidencias.
- **Detalle de juego**: cada entrada ofrece ver el detalle (versión de máquina Z, release y descripción del manifiesto cuando exista), en una vista de detalle dentro del mismo diálogo.
- El detalle requiere datos que el listado aún no expone: endpoint nuevo `GET /games/:id` y clave opcional `description` en `catalog.json`.
- Desde el diálogo, «Jugar» en un juego abre el diálogo de «Nueva partida» con ese juego preseleccionado; el flujo de creación (ajustes y confirmación) no cambia.
- En pantallas estrechas, abrir la biblioteca cierra el panel lateral como superposición (coherente con abrir una partida).
- Nuevas claves i18n (`playGame`, `libraryNoResults`, `noSaveBadge`, `gameDetails`, `libraryVersion`, `libraryRelease`, `libraryDescription`, `languageFilterAll`) en los 6 idiomas.
- Orden de aplicación: el delta de `chat-interface` asume que `add-global-search` ya está sincronizado (el escenario compartido «Botones de acceso rápido» queda con «Buscar» activo).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: el escenario «Botones de acceso rápido» cambia (el botón «Biblioteca» pasa a estar activo); se añade un requisito nuevo sobre el diálogo de biblioteca de juegos (listado, filtros, detalle y entrada a la creación).
- `game-catalog`: se añade la descripción opcional de juegos en el manifiesto (`description` en `catalog.json`) y el endpoint de detalle de juego que expone versión, release y descripción al cliente.

## Impact

- Servidor: `GET /games/:id` (detalle) en `server/src/web/game-routes.ts`; parsing de `description` en el descubrimiento del catálogo (`server/src/game/`); tests de rutas y de catálogo.
- Cliente: `client/src/App.tsx` (botón activo, estado del diálogo, enlace con la creación), `client/src/components/LibraryDialog.tsx` (nuevo), `client/src/components/NewGameDialog.tsx` (preselección), `client/src/api.ts`, `client/src/i18n.ts`.
- Tests: `LibraryDialog.test.tsx` (nuevo), `NewGameDialog.test.tsx`, `App.test.tsx`, `server/test/game-routes.integration.test.ts`, tests de catálogo.
- Sin impacto en despliegue.
