# Proposal

## Why

El botón «Buscar» del panel lateral quedó como _placeholder_ deshabilitado en `redesign-main-layout` (D7). La funcionalidad acordada es una búsqueda global del panel: un campo con botones de filtro [Todo, Juegos, Partidas] donde «Juegos» recorre el catálogo y «Partidas» incluye el título de las partidas **y el contenido de sus conversaciones**. El contenido de los turnos solo existe en el servidor, de modo que la búsqueda en conversaciones requiere un endpoint nuevo.

## What Changes

- «Buscar» (botón-icono de lupa) deja de estar deshabilitado: al pulsarlo se muestra un campo de búsqueda en el panel lateral.
- Con una consulta activa, el panel muestra resultados con botones de filtro arriba: «Todo», «Juegos» y «Partidas».
- «Juegos»: filtrado en cliente del catálogo (`GET /games`) por título, sin distinguir mayúsculas.
- «Partidas»: endpoint nuevo `GET /sessions/search?q=` que devuelve las partidas del usuario cuyo título vigente **o** el contenido de sus turnos (entrada cruda y salida cruda) contiene la consulta; cada resultado incluye un extracto del primer turno coincidente.
- «Todo» muestra ambos grupos. Pulsar un resultado de partida abre su conversación; pulsar uno de juego abre «Nueva partida» (la preselección del juego llega con `add-game-library`).
- Sin resultados: aviso por filtro. Escape o re-clic en «Buscar» restaura el listado normal.
- Nuevas claves i18n (`searchTabAll`, `searchTabGames`, `searchTabSessions`, `searchPlaceholder`, `searchNoResults`) en los 6 idiomas.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: el escenario «Botones de acceso rápido» cambia (el botón «Buscar» pasa a estar activo); se añade un requisito nuevo sobre la búsqueda global en el panel lateral.

## Impact

- Servidor: ruta nueva `GET /sessions/search` (autenticada, acotada al usuario, consulta limitada y resultados limitados) y consulta de búsqueda sobre la colección `turns` (`input`, `rawOutput`) en `server/src/store/repositories.ts`.
- Cliente: `client/src/App.tsx` (campo y vista de resultados), `client/src/api.ts` (cliente del endpoint), `client/src/i18n.ts`.
- Tests: `server/test/game-routes.integration.test.ts`, `client/src/App.test.tsx`, `client/src/components/GameList.test.tsx`.
- Sin cambios de esquema más allá de consultas sobre datos existentes; sin impacto en despliegue.
