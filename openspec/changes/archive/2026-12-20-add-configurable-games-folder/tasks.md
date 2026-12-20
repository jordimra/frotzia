# Tasks

## 1. Ajuste `gamesDir` (servidor: settings)

- [x] 1.1 Añadir `gamesDir` a `SettingsOverride`, `EffectiveSettings` (default `""` = raíz) y al patch (`string | null`, `null` borra el override) en `server/src/settings/resolve.ts` y `server/src/settings/patch.ts`; verificar con los tests unitarios de resolve/patch (casos: guardado, heredado, `null` → raíz, aislamiento entre usuarios).
- [x] 1.2 Validar y exponer `gamesDir` en `server/src/web/settings-routes.ts`: PATCH rechaza rutas absolutas, segmentos `..` y vacíos con `400 invalid_settings` sin guardado parcial; `GET /me/settings` devuelve la subcarpeta efectiva; verificar con tests de integración de rutas de ajustes (válida, `../otros`, absoluta, null).

## 2. Catálogos por namespace (servidor: game)

- [x] 2.1 Crear los helpers de namespace en `server/src/game/`: normalización de `gamesDir` (sin barras inicial/final), id `<gamesDir>/<gameId>` y parseo separando por el último `/`; verificar con tests unitarios (raíz → id pelado, subcarpetas, ida y vuelta de parseo, `gameId` con guiones).
- [x] 2.2 Implementar la caché de catálogos `catalogFor(gamesDir)` (design D5): descubrimiento no recursivo por subcarpeta con `realpath` de contención, TTL de 60 s, clave por directorio resuelto y sync lazy al catálogo a MongoDB con ids namespaceados; verificar con tests unitarios (clave por carpeta, recarga al caducar, symlink que escapa de la raíz excluido, sync con conservación de estado manual).
- [x] 2.3 Añadir `saves: boolean` a `GameDoc` (`syncFromCatalog` lo fija al insertar desde la entrada del catálogo; lectura de documentos heredados con default `true`); verificar con tests de integración del repositorio y de sync (juego con `saves: false`, documento heredado sin el campo).

## 3. Rutas por usuario: listado, creación y administración (servidor: game-routes)

- [x] 3.1 Sustituir `deps.catalog`/`gameById` estáticos por el resolutor namespaceado (`catalogFor` + `gamesDir` efectivo vía `settingsFor`, design D7); `GET /games` lista los juegos de la carpeta efectiva del usuario; verificar con tests de integración (usuario con y sin override ven catálogos distintos, sin rutas en la respuesta).
- [x] 3.2 `POST /sessions` valida el `gameId` contra la carpeta efectiva (404 fuera de ella) y registra `gamesDir` en el documento de la partida; verificar con tests de integración (crear en subcarpeta, crear con id ajeno a la carpeta efectiva → 404).
- [x] 3.3 Compatibilidad de `/admin/games/:gameId/language` con ids namespaceados: recibir el id percent-encoded (`%2F`) y conservar el comportamiento con ids pelados; verificar con test de integración (admin fija idioma en `clasics/zork` encoded; si el enrutado no decodifica, registrar wildcard de respaldo según design D7/Risks). Nota: Fastify decodifica el parámetro; el test con id encoded pasa sin wildcard.

## 4. Partidas sin juego disponible (servidor: game-routes)

- [x] 4.1 Puerta `game_unavailable` en `POST /sessions/:id/turns` y `POST /sessions/:id/turns/:n/edit`: resolver el juego en el namespace de la partida antes de tocar el pool y responder `409` sin efectos si falta; verificar con tests de integración (turno, `/deshacer` y `/reiniciar` rechazados; conversación y versión intactas).
- [x] 4.2 `GET /sessions` informa `gameAvailable`, `continuable: false` sin juego y título con respaldo en el documento persistido; `GET /sessions/:id` añade `gameAvailable` y toma `savesSupported` del documento cuando el catálogo no lo tenga; verificar con tests de integración (partida con fichero borrado: listado y detalle).
- [x] 4.3 Adaptar `guarded()` para resolver el juego namespaceado de la sesión (marca `finished` de juegos sin guardado con respaldo en el documento); verificar con test de integración (error fatal en juego sin guardado con fichero presente y ausente).
- [x] 4.4 Test de integración del ciclo completo (design D4/D6): partida creada en `clasics`, el usuario cambia la carpeta efectiva a `otras` y sigue jugando; borrado el fichero → solo lectura (ver y borrar sí); restaurado el fichero → rehidratación y turno normal; verificar que los cuatro pasos pasan.

## 5. Cliente: tipos, ajustes e i18n

- [x] 5.1 Actualizar `client/src/api.ts`: `gameAvailable` en `SessionSummary` y `SessionDetail`, `gamesDir` en `MySettings` y en `SettingsPatchPayload`; verificar con `npm run build --workspace=@frotzia/client` (tsc estricto).
- [x] 5.2 Campo «Carpeta de juegos» en `SettingsDialog` (texto, vacío = raíz, dirty tracking como el resto del formulario); verificar con tests de `SettingsDialog` (se muestra el valor efectivo, se manda solo si cambió, 400 del servidor no cierra el diálogo).
- [x] 5.3 Claves i18n nuevas en los 6 idiomas de `client/src/i18n.ts` (`moreGames`, filtro, orden A–Z/Z–A, marca de panel «juego no disponible», banner de conversación, error `game_unavailable`, etiqueta y ayuda del campo de ajustes); verificar con `i18n.test.ts` (claves no vacías en todos los idiomas).

## 6. Cliente: selector largo y conversación en solo lectura

- [x] 6.1 Colapso del selector en `GameList`: con más de 10 juegos mostrar los 10 primeros + opción «Más juegos...» que abre el diálogo; con 10 o menos, comportamiento actual; verificar con tests de `GameList` (once juegos colapsan, diez no, elegir en el diálogo fija la selección).
- [x] 6.2 Crear `MoreGamesDialog` (portal, patrón de `NewGameDialog`): lista completa ordenable por título A–Z/Z–A y filtro de texto sin distinción de mayúsculas; verificar con tests del diálogo (orden conmutable, filtro, selección cierra y fija, cancelar no cambia).
- [x] 6.3 `Conversation`: `inputLocked` incluye partida sin juego disponible, banner permanente «juego no disponible» (patrón del banner de finalizada) y `messageFor` mapea `game_unavailable` a su mensaje i18n; verificar con tests de `Conversation` (entrada deshabilitada, banner visible, mensaje del rechazo conserva lo escrito).

## 7. Documentación y verificación global

- [x] 7.1 Documentar en `README.md` y `.env.example` la semántica de `STORIES_DIR` como raíz del árbol de juegos montada y la subcarpeta por usuario en Ajustes; verificar que `npm run format:check` pasa y que el texto describe el montaje existente sin cambiar compose.
- [x] 7.2 Verificación global: `npm run build`, `npm run lint`, `npm run format:check`, `npm test` y `openspec validate add-configurable-games-folder --strict` en verde.

## Workflow follow-up

- Commit único con implementación + tests + documentación, marcado de tareas `[x]` conforme se completan y verifican.
- Archive del cambio con sync de las cuatro specs delta (`openspec archive add-configurable-games-folder`).
- Push a `master` y despliegue con `node scripts/deploy.mjs`; verificación post-despliegue con `curl.exe http://servidor:1111/health`.
- Prueba manual en el servidor: cambiar la carpeta de juegos de un usuario y comprobar recarga de la lista, diálogo «Más juegos...» y partida en solo lectura con el fichero borrado.
