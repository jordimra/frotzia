# Proposal

## Why

Las partidas terminadas o abandonadas acumulan ruido en el listado principal junto a las activas. El usuario pidió una sección «Partidas archivadas» en el sidebar, debajo de «Partidas en curso» (renombre de la sección actual «Partidas»), de solo lectura: permiten consultar el historial sin seguir jugando.

## What Changes

- La sección «Partidas» pasa a llamarse «Partidas en curso» (valores i18n de los 6 idiomas).
- Nueva subsección plegable «Partidas archivadas» debajo de «Partidas en curso», visible solo si tiene contenido.
- Servidor: campo `archived` en cada partida, `PATCH /sessions/:id/archive` para archivar/desarchivar y el listado (`GET /sessions`) informa del estado archivado.
- Menú «...» de fila: «Archivar» en partidas en curso; «Desarchivar» y «Eliminar» en archivadas (sin fijado en archivadas).
- Solo lectura: abrir una partida archivada muestra su historial sin campo de entrada (aviso de «solo lectura»); si la partida abierta se archiva, su conversación pasa a solo lectura hasta desarchivarla.
- La búsqueda global (`add-global-search`) incluye partidas archivadas en sus resultados de «Partidas» (al abrirlas, conversación de solo lectura).
- Nuevas claves i18n (`sidebarArchived`, `archiveSession`, `unarchiveSession`, `archivedReadOnly`) y cambio del valor de `sidebarGames` en los 6 idiomas.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: el requisito «Barra lateral de partidas» cambia (renombre de subsecciones y nueva subsección «Partidas archivadas»); se añade un requisito nuevo sobre el archivo de partidas y su conversación de solo lectura.

## Impact

- Servidor: `archived` en `PlaySessionDoc` y métodos de repositorio (`server/src/store/repositories.ts`); `PATCH /sessions/:id/archive` y mapeo de `GET /sessions` (`server/src/web/game-routes.ts`).
- Cliente: `client/src/components/GameList.tsx` (subsecciones y menú), `client/src/components/Conversation.tsx` (modo solo lectura), `client/src/App.tsx` (estado y wiring), `client/src/api.ts`, `client/src/i18n.ts`.
- Tests: `server/test/repositories.integration.test.ts`, `server/test/game-routes.integration.test.ts`, `client/src/components/GameList.test.tsx`, `client/src/components/Conversation.test.tsx`, `client/src/App.test.tsx`.
- Sin impacto en despliegue.
