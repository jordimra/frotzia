# Tasks

## 1. Precondición

- [ ] 1.1 Comprobar que el escenario «Botones de acceso rápido» de `openspec/specs/chat-interface/spec.md` refleja el estado de `add-global-search` y `add-game-library` (ambos botones activos); si no, rebasar el bloque MODIFIED del delta a partir de la spec principal antes de implementar. Verificación: lectura del escenario y, si aplica, ajuste del delta.

## 2. i18n

- [ ] 2.1 Cambiar el valor de `sidebarGames` a «Partidas en curso» (y equivalentes) en los 6 idiomas y añadir `sidebarArchived`, `archiveSession`, `unarchiveSession` y `archivedReadOnly` en los 6 idiomas en `client/src/i18n.ts`. Verificación: los tests de i18n (paridad de claves entre idiomas) pasan.

## 3. Servidor: estado archivado

- [ ] 3.1 `archived` en `PlaySessionDoc`, método `setArchived` en `server/src/store/repositories.ts` y mapeo del estado en `GET /sessions`. Verificación: tests en `server/test/repositories.integration.test.ts` (archivar/desarchivar persiste y el listado lo informa).
- [ ] 3.2 Ruta `PATCH /sessions/:id/archive` con body `{ archived: boolean }` validado (400 body inválido, 404 partida ajena). Verificación: tests de integración en `server/test/game-routes.integration.test.ts`.

## 4. Cliente: sidebar y archivo

- [ ] 4.1 `GameList.tsx`: subsecciones «Fijados», «Partidas en curso» y «Partidas archivadas» (cada una solo con contenido); filas archivadas sin fijado ni indicadores y con menú «Desarchivar»/«Eliminar»; acciones `onArchive`/`onUnarchive`. Verificación: casos en `GameList.test.tsx` (agrupación por estado, menús por tipo de fila, títulos de subsección).
- [ ] 4.2 `App.tsx` + `api.ts`: wiring de archivar/desarchivar (refresco del listado y título de sección actualizado). Verificación: casos en `App.test.tsx`.

## 5. Cliente: conversación de solo lectura

- [ ] 5.1 `Conversation.tsx` acepta prop `readOnly`: oculta entrada y envío, muestra aviso `archivedReadOnly` y deshabilita la edición de mensajes; `App.tsx` la deriva del estado archivado de la partida abierta. Verificación: casos en `Conversation.test.tsx` (solo lectura oculta entrada y muestra aviso) y `App.test.tsx` (archivar la partida abierta la vuelve de solo lectura; desarchivar la restaura).

## 6. Verificación global

- [ ] 6.1 `npm run lint` y `npm run format:check` en verde.
- [ ] 6.2 `npm test` completo (servidor y cliente) en verde.
- [ ] 6.3 `openspec validate add-session-archive --strict` en verde.
