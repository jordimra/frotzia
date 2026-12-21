# Tasks

## 1. Servidor: datos y superficie admin

- [x] 1.1 `GameDoc.disabled?: boolean` y `repos.games.setDisabled(id, disabled)` en `server/src/store/repositories.ts`; test de persistencia (el flag sobrevive a `syncFromCatalog`).
- [x] 1.2 `PATCH /admin/games/:gameId/disabled` (requireAdmin, body `{ disabled: boolean }`; 404 `unknown_game`, 400 body inválido); tests de integración.
- [x] 1.3 Helper de mapeo compartido: `GET /admin/games` (requireAdmin, misma vista + `disabled`) y `GET /games` filtrando deshabilitados; tests de integración (usuario solo ve habilitados; admin ve todos con flag).

## 2. Servidor: guards de solo lectura

- [x] 2.1 `POST /sessions` rechaza juegos deshabilitados con `409 { error: "game_disabled" }`; test de integración.
- [x] 2.2 Guards `409 game_disabled` en `POST /sessions/:id/turns` (incluido `RESTART`), `POST /sessions/:id/turns/:n/edit` y `POST /sessions/:id/save`; se conservan sin guard lecturas, exportación (`GET /sessions/:id/save`), borrado y `PATCH` de `title`/`settings`/`archive`; tests de integración por ruta.
- [x] 2.3 `readOnly` en `GET /sessions` y `GET /sessions/:id`; `savesSupported` en el resumen del listado; tests de integración.

## 3. Cliente: tipos y API

- [x] 3.1 `client/src/api.ts`: `SessionSummary.readOnly` y `SessionSummary.savesSupported`, `GameItem.disabled?`, `listAdminGames()` y `setGameDisabled(id, disabled)`; actualizar fixtures de tests que construyen resúmenes/juegos.

## 4. Cliente: UI de administración

- [x] 4.1 `ConfirmDialog` con prop opcional `expectedText` (consigna `dict.disableGameConfirmPrompt` + campo de texto; confirmar deshabilitado hasta coincidencia exacta tras trim); tests.
- [x] 4.2 `AdminDialog`: fuente `listAdminGames()`; sustituir el lápiz de cada fila por deshabilitar/habilitar; filas deshabilitadas marcadas (título atenuado + etiqueta); deshabilitar con doble confirmación (aviso + título exacto) y habilitar directo; tests.

## 5. Cliente: solo lectura en juego y partida

- [x] 5.1 `GameList`: fila de partida `readOnly` con icono de juego deshabilitado + título atenuado (tooltip/aria `dict.gameDisabled`, patrón `locked`); `gameSupportsSaves` usa `s.savesSupported`; menú oculta importación/restauración en solo lectura y conserva renombrar, eliminar y exportar; tests.
- [x] 5.2 `App` + `Conversation`: prop `readOnly` → aviso permanente en la cabecera (`dict.readOnlyNotice`), campo de entrada deshabilitado y ocultar editar turno, reiniciar y restaurar guardado; tests.
- [x] 5.3 Claves i18n nuevas en los 6 idiomas: `disableGame`, `enableGame`, `disableGameWarning`, `disableGameConfirmPrompt`, `readOnlyNotice`, `gameDisabled`.

## 6. Verificación

- [x] 6.1 `npm run format`, `npm run format:check`, `npm run lint`, `npm run build` y `npm test` en verde.
