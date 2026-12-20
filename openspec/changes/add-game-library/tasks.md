# Tasks

## 1. Precondición

- [ ] 1.1 Comprobar que el escenario «Botones de acceso rápido» de `openspec/specs/chat-interface/spec.md` refleja el estado de `add-global-search` («Buscar» activo); si no, rebasar el bloque MODIFIED del delta de este cambio a partir de la spec principal antes de implementar. Verificación: lectura del escenario y, si aplica, ajuste del delta.

## 2. i18n

- [ ] 2.1 Añadir las claves `playGame`, `libraryNoResults`, `noSaveBadge`, `gameDetails`, `libraryVersion`, `libraryRelease`, `libraryDescription` y `languageFilterAll` a la interfaz y a los 6 idiomas (en, es, de, fr, it, pt) en `client/src/i18n.ts`. Verificación: los tests de i18n (paridad de claves entre idiomas) pasan.

## 3. Servidor: descripción y detalle de juego

- [ ] 3.1 Parsing de `description` (texto opcional) en el descubrimiento del catálogo: valor no textual excluye la historia y registra el motivo. Verificación: tests de catálogo (descripción conservada, inválida excluye con log, ausente entra sin descripción).
- [ ] 3.2 Ruta `GET /games/:id` en `server/src/web/game-routes.ts`: responde id, título, versión, release, descripción cuando existe, `savesSupported` y `gameLanguage` (sin rutas, serial ni checksum); 404 si el `gameId` es desconocido. Verificación: tests de integración en `server/test/game-routes.integration.test.ts` (detalle completo, sin campos internos, 404, 401 sin sesión).

## 4. Diálogo de biblioteca

- [ ] 4.1 Crear `client/src/components/LibraryDialog.tsx`: diálogo modal con portal (patrón de `NewGameDialog`), título «Biblioteca», filtro por título (`gamesFilter`), filtro por idioma («Todos los idiomas» + códigos presentes), conmutador de orden A–Z/Z–A y lista de juegos con título, badge de idioma conocido y badge de no guardado; botón «Jugar» por entrada y cierre por «Cancelar». Verificación: `LibraryDialog.test.tsx` (lista con indicadores, filtra por título sin distinguar mayúsculas, filtra por idioma, conmuta el orden, llama al jugar con el id correcto y al cancelar).
- [ ] 4.2 Vista de detalle conmutable dentro del diálogo: versión, release, descripción cuando existe, idioma y soporte de guardado, con control de volver a la lista. Verificación: casos en `LibraryDialog.test.tsx` (detalle completo, sin descripción, volver a la lista).
- [ ] 4.3 Estados vacíos del diálogo: catálogo vacío muestra `noStoriesAvailable`; filtros sin coincidencias muestran `libraryNoResults`. Verificación: casos en `LibraryDialog.test.tsx`.

## 5. Preselección en «Nueva partida»

- [ ] 5.1 `NewGameDialog.tsx` acepta prop opcional `initialGameId?: string` y preselecciona ese juego al abrir (la selección marca la entrada de la lista). Verificación: caso en `NewGameDialog.test.tsx` (con `initialGameId` la entrada aparece marcada y «Confirmar» habilitado para ese juego).

## 6. Wiring en App

- [ ] 6.1 `App.tsx`: el botón «Biblioteca» deja de estar deshabilitado y abre el diálogo; en pantallas estrechas cierra el panel como superposición. Verificación: casos en `App.test.tsx` (botón activo; al pulsarlo se abre el diálogo; el panel se cierra en ventana estrecha).
- [ ] 6.2 «Jugar» en la biblioteca cierra el diálogo y abre «Nueva partida» con `initialGameId`; cerrar la biblioteca sin elegir no crea partidas. Verificación: casos en `App.test.tsx` (flujo biblioteca → «Nueva partida» preseleccionada; cancelación sin creación).

## 7. Verificación global

- [ ] 7.1 `npm run lint` y `npm run format:check` en verde.
- [ ] 7.2 `npm test` completo (servidor y cliente) en verde.
- [ ] 7.3 `openspec validate add-game-library --strict` en verde.
