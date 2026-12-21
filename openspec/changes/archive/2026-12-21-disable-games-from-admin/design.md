# Design

## Context

See proposal.md - Why. Estado actual relevante (`server/src/web/game-routes.ts` salvo indicación):

- El catálogo público vive en disco (`deps.catalog`, `CatalogRegistry`); los documentos de juego (`GameDoc`) se sincronizan al arrancar (`catalog-sync.ts`: solo ruta, título y cabecera) y admiten curaduría (`PATCH /admin/games/:gameId/{language,description,intro-inputs}`).
- Rutas relevantes: `GET /games` (~403, mapea el catálogo), `GET /games/:gameId` (~432), `POST /sessions` (~451), `GET /sessions` (~497, `SessionSummary` con `continuable` derivado de `gameById`), `GET /sessions/:id` (~552), `GET /sessions/:id/save` (~721, exportación), `POST /sessions/:id/save` (~744, restauración), `POST /sessions/:id/turns` (~802, envía comandos — el reinicio viaja como comando `RESTART`), `PATCH /sessions/:id/turns/:n/edit` (~868, edición/rollback).
- `GameList.gameSupportsSaves` consulta el catálogo cliente (`games.find(...)?.savesSupported`); el patrón visual de partida bloqueada ya existe (`locked = s.continuable === false`: candado + título atenuado, ~208).
- La pestaña Juegos de `AdminDialog` consume `api.listGames()` (catálogo público) y cada fila lleva un lápiz que selecciona la fila (~728).
- `ConfirmDialog` (compacto tras `polish-conversation-ui`, si se aplica primero) acepta `title`/`message` y se monta condicionalmente, por lo que su estado interno es fresco en cada apertura.

## Goals / Non-Goals

**Goals:**

- Deshabilitar/habilitar juegos de forma persistente y reversible sin tocar ficheros.
- Partidas de juegos deshabilitados en solo lectura garantizado por servidor (no solo UI), con indicación visual en fila y cabecera.
- Sustituir el lápiz de las filas admin por la acción deshabilitar/habilitar con doble confirmación por título exacto.

**Non-Goals:**

- Borrar ficheros de historias o datos de curaduría.
- Tocar el flujo de importación IFDB (los juegos importados entran habilitados por defecto).
- Cambiar la validación de títulos ni el paginado del listado.

## Decisions

### D1. Flag `disabled` en el documento de juego

`GameDoc.disabled?: boolean` (ausente/false = habilitado) + `repos.games.setDisabled(id, disabled)`. `syncFromCatalog` no lo toca (solo ruta/título/cabecera), así que persiste entre arranques. Endpoint de conmutación: `PATCH /admin/games/:gameId/disabled` con body `{ disabled: boolean }` bajo `requireAdmin` (404 `unknown_game` si no hay documento, patrón de las rutas admin existentes). Alternativa considerada: colección aparte de excepciones — descartada por añadir superficie sin beneficio.

### D2. Catálogo público filtrado; listado admin propio

`GET /games` excluye deshabilitados en servidor (biblioteca, nueva partida y búsqueda dejan de verlos sin cambios de cliente). `GET /admin/games` (requireAdmin) devuelve la misma vista + `disabled` siempre presente; la lógica de mapeo se extrae a un helper compartido. `GET /games/:gameId` se deja accesible (metadatos inofensivos; las partidas existentes siguen referenciando el juego). Alternativa considerada: devolver los deshabilitados en `GET /games` con flag y filtrar en cliente — descartada porque expone títulos a cualquier usuario autenticado.

### D3. Guards de solo lectura en servidor

Helper que resuelve si el juego de una partida está deshabilitado (documento por `gameId`). Rutas protegidas con `409 { error: "game_disabled", message: "juego deshabilitado" }`: `POST /sessions` (creación), `POST /sessions/:id/turns` (cualquier comando, incluido `RESTART`), `PATCH /sessions/:id/turns/:n/edit` (edición/rollback) y `POST /sessions/:id/save` (restauración). Se conservan sin guard: lecturas (`GET /sessions`, `GET /sessions/:id`, `GET /sessions/:id/intro`, `GET /sessions/:id/save`), exportación, borrado de partida y `PATCH` de `title`/`settings`/`archive` (metadatos de la partida, no juego).

### D4. `readOnly` y `savesSupported` en el resumen y el detalle de partida

`GET /sessions` añade `readOnly` (juego deshabilitado) y `savesSupported` (del catálogo: `saves !== false`, misma fuente que ya usa `continuable`); `GET /sessions/:id` añade `readOnly`. `GameList.gameSupportsSaves` pasa a usar el campo del resumen (elimina la dependencia del catálogo público para partidas existentes). Alternativa considerada: dejar que el cliente siga mirando el catálogo — descartada porque el juego deshabilitado ya no está ahí.

### D5. Confirmación por texto esperado en `ConfirmDialog`

Prop opcional `expectedText?: string`: con ella se muestra la consigna (`dict.disableGameConfirmPrompt`) y un campo de texto; el botón de confirmar queda deshabilitado hasta que `input.trim() === expectedText` (coincidencia exacta, sensible a mayúsculas). Flujo admin: deshabilitar = aviso (`dict.disableGameWarning`) → paso de título exacto → `setGameDisabled`; habilitar = acción directa (sin doble confirmación). El estado fresco del montaje garantiza que el campo se reinicia en cada apertura.

### D6. UI admin

`AdminDialog` consume `listAdminGames()`; el lápiz de cada fila se sustituye por el botón deshabilitar/habilitar (icono + tooltip); las filas deshabilitadas se marcan (título atenuado + etiqueta «deshabilitado»). Pulsar la fila sigue abriendo el panel de detalle (curaduría intacta).

### D7. UI de solo lectura del cliente

`App` pasa `readOnly` de la partida abierta a `Conversation`. `Conversation`: aviso permanente en la cabecera (`dict.readOnlyNotice`, icono + texto, no depende de hover), campo de entrada deshabilitado, y se ocultan editar turno, reiniciar y restaurar guardado. `GameList`: fila con icono de juego deshabilitado + título atenuado (`text-zinc-400`, siguiendo el patrón `locked`), tooltip/aria `dict.gameDisabled`; el menú conserva «Cambiar título», «Eliminar» y exportación de saves, y oculta la importación/restauración.

### D8. i18n (6 idiomas)

Claves nuevas: `disableGame`, `enableGame`, `disableGameWarning`, `disableGameConfirmPrompt`, `readOnlyNotice`, `gameDisabled`.

## Risks / Trade-offs

- [Guardes olvido en alguna ruta de mutación] → Las rutas protegidas quedan enumeradas en D3; tests de integración por ruta.
- [Fixtures de tests que construyen `SessionSummary`/`GameItem` sin los campos nuevos] → Actualizar los fixtures base en el mismo cambio (tarea 3.1).
- [Orden con `polish-conversation-ui`: ambos tocan `GameList`, `Conversation`, `App` y `ConfirmDialog`] → Se aplica primero `polish-conversation-ui`; `expectedText` funciona con o sin el panel compacto.
- [Juego deshabilitado con un usuario jugando en otro dispositivo] → El siguiente comando se rechaza con `game_disabled` y el cliente refleja `readOnly` en el siguiente refresco del listado; aceptable.

## Migration Plan

Sin migración de datos (documento ausente = habilitado). Despliegue normal (`npm run deploy -- --skip-checks`) y verificación con `curl http://servidor:1111/health`; rollback = despliegue del commit anterior (los flag `disabled` huérfanos son inofensivos).
