# Design

## Context

Ver proposal.md (Why). Estado actual que condiciona el diseño:

- `STORIES_DIR` (env, obligatoria en producción) se monta en el contenedor con `docker-compose*.yml` como `${STORIES_DIR}:/srv/stories:ro`. Los montajes de Docker no pueden cambiarse en caliente: la única carpeta visible es la montada.
- Al arrancar (`index.ts`): `discoverStories(storiesDir)` (no recursivo, `catalog.json` opcional) → `loadCatalog` (cabeceras Z) → catálogo en memoria `deps.catalog` y `syncCatalogToStore` en MongoDB (colección `games`, `_id` = `gameId`). Las sesiones (`playSessions`) referencian `gameId` pelado; `game-routes.ts` construye `gameById` una sola vez y sirve `GET /games` desde él.
- Los ajustes runtime son por usuario (`userSettings`, grupos `llm`/`thresholds`/`quotas` + `uiLanguage` en la raíz del patch), resueltos sobre defaults del despliegue (`settings/resolve.ts`, `settings/patch.ts`).
- El cliente (`GameList.tsx`) pinta todos los juegos en un `<select>`; `Conversation.tsx` bloquea la entrada con `inputLocked = busy || creating || failed` y muestra un banner de partida finalizada.
- `GameDoc` no guarda el flag `saves` (vive solo en el catálogo en memoria).

## Goals / Non-Goals

**Goals:**

- Carpeta de juegos configurable por usuario como subcarpeta relativa de la raíz montada, con recarga inmediata de la lista al cambiarla.
- Catálogo y partidas resueltos por namespace de carpeta, sin colisiones entre bibliotecas y sin migración de datos existentes.
- Partidas con el juego desaparecido en modo solo lectura (ver y borrar sí; jugar, editar, reiniciar y guardar no).
- Selector de juegos colapsado a 10 con diálogo de lista completa (orden y filtro).

**Non-Goals:**

- Vigilancia del filesystem (`fs.watch`) ni refresco en vivo más allá de la caducidad de caché.
- Selector visual de carpetas (el ajuste es un campo de texto con validación).
- Descubrimiento recursivo: cada carpeta (raíz o subcarpeta) se descubre de forma no recursiva.
- Cambios en las rutas `/dev/*` de desarrollo (siguen con `fixtures/stories`).
- Nuevas variables de entorno ni cambios en `docker-compose*.yml` o `deploy.mjs`.

## Decisions

### D1. La raíz sigue siendo `STORIES_DIR`; sin variables nuevas

`STORIES_DIR` pasa a documentarse como **raíz del árbol de juegos**. El montaje docker existente (`/srv/stories:ro`) es la raíz visible; las subcarpetas del usuario se resuelven dentro. Alternativa descartada: env nueva `GAMES_ROOT` — mismo efecto con más cambios (compose, `.env.example`, despliegue, `check.ts`) y cero ganancia funcional.

### D2. Ajuste `gamesDir` en la raíz del override, no en un grupo

`SettingsOverride.gamesDir?: string` al nivel de `uiLanguage` (es un atributo del usuario, no un grupo de campos). Patch: `gamesDir: string | null` (`null` borra el override → raíz). `EffectiveSettings` gana `gamesDir: string` (default `""` = raíz). Validación en el PATCH: forma de ruta relativa, sin segmentos `..`, no absoluta, longitud acotada (zod). La contención dentro de la raíz se comprueba **en el uso** (resolución con `realpath`, como `resolveStoryPath`), no al guardar: la subcarpeta puede no existir todavía. Alternativa descartada: grupo `games: { dir }` — anidado sin beneficio; la raíz ya aloja `uiLanguage`.

### D3. Documentos de juego namespaceados: `<subcarpeta>/<gameId>`

`GameDoc._id` = `gameId` pelado en la raíz (compatibilidad total: sesiones, documentos y admin existentes siguen igual) y `<gamesDir>/<gameId>` en subcarpetas, con `gamesDir` normalizado (sin barras inicial/final, separador `/`). Es inequívoco porque `gameId` solo admite `[a-z0-9-]`: se parsea separando por el último `/`. La sincronización (`syncFromCatalog`) de una subcarpeta es **lazy**: al construirse su catálogo (caché miss), con las mismas reglas de conservación de estado manual. Alternativas descartadas:

- _Documento por usuario_ (`<userId>/<gameId>`): dos usuarios que compartan la misma biblioteca duplicarían detección de idioma y `saveVerb`.
- _`gameId` pelado global con guarda de colisión_: «el primero gana» re-apuntaría `storyPath`/`header` de una biblioteca existente a un fichero ajeno, corrompiendo la validación de saves (checksum/serial) de sesiones ya creadas.

### D4. La partida guarda su carpeta de origen (`PlaySessionDoc.gamesDir`)

Campo opcional (ausente = raíz), fijado al crear. Las operaciones de una partida resuelven su juego en **su** namespace, no en la carpeta efectiva vigente: cambiar `gamesDir` no bloquea partidas en curso mientras el fichero exista; «el juego ya no está» significa que el fichero o la carpeta desaparecieron. Alternativa descartada: resolver siempre con la carpeta efectiva — sorprendería al usuario con partidas bloqueadas al cambiar de carpeta y mezcla dos reglas («cambié de biblioteca» ≠ «desinstalé el juego»).

### D5. Caché de catálogos con TTL de 60 s

`Map<directorioAbsolutoResuelto, { games, loadedAt }>` con TTL de 60 s. La clave es el directorio resuelto (varias usuarios con la misma subcarpeta comparten entrada); cambiar el ajuste produce una clave nueva y por tanto recarga inmediata (requisito). El TTL acota la obsolescencia cuando se añaden ficheros a una carpeta sin tocar el ajuste. En cada miss: `discoverStories` + `loadCatalog` sobre la subcarpeta (rutas relativas a la raíz para `resolveStoryPath`) y sync lazy (D3). Alternativas descartadas: descubrir por petición (el parseo de cabeceras lee ficheros enteros; inviable en cada turno) y `fs.watch` (complejidad y comportamiento irregular en contenedores).

### D6. Gating de partidas sin juego: `409 game_unavailable`

- `POST /sessions/:id/turns` y `POST /sessions/:id/turns/:n/edit`: antes de tocar el pool, resolver el juego en el namespace de la partida; si falta, `409 { error: "game_unavailable" }` sin efectos. Al ir `/deshacer`, `/reiniciar` y el guardado automático por la ruta de turno, una sola puerta los cubre a todos.
- `GET /sessions`: `gameAvailable` por partida (namespace resuelto con caché); `continuable` en `false` si no está disponible; título: catálogo → documento persistido → `gameId`.
- `GET /sessions/:id`: añade `gameAvailable`; `savesSupported` desde la entrada del catálogo si está, si no desde el documento.
- Sin puerta en `DELETE /sessions/:id`, `PATCH /sessions/:id/settings` y `GET /sessions/:id/intro` (borrar, ajustes de metadatos e historial no necesitan el fichero).
- `GameDoc` gana `saves: boolean` (se sincroniza desde la entrada del catálogo; los documentos heredados se leen como `true`). Hace falta para `savesSupported`/`continuable` cuando el fichero falta.
- El código `game_unavailable` es identificable y recibe mensaje i18n propio en el cliente.

### D7. `GameRouteDeps`: catálogo estático → resolutor por carpeta

`deps.catalog` (array único) se sustituye por un resolutor `catalogFor(gamesDir)` respaldado por la caché D5 y por el `gamesDir` efectivo de `settingsFor(userId)`; `gameById` estático desaparece. `guarded()` (marca `finished` en errores fatales de juegos sin guardado) pasa a usar el mismo resolutor namespaceado, con el documento como respaldo. Las rutas `/dev/*` y `check.ts` (raíz en el arranque) no cambian.

### D8. Cliente: colapso a 10 + `MoreGamesDialog`

`GameList`: constante `MAX_INLINE_GAMES = 10`; si hay más, el `<select>` muestra los 10 primeros (orden del catálogo) y una opción «Más juegos...» que abre el diálogo. Nuevo `MoreGamesDialog` (patrón portal de `NewGameDialog`/`ConfirmDialog`): lista completa, conmutador de orden por título (A–Z/Z–A) y filtro de texto sin distinción de mayúsculas por título; elegir juego fija la selección del panel y cierra. `Conversation`: `inputLocked` incluye `!gameAvailable`; banner permanente de juego no disponible (patrón del banner de finalizada); `messageFor` mapea `game_unavailable`. `SettingsDialog`: campo de texto `gamesDir` (vacío = raíz) con dirty tracking como el resto. `api.ts`: `gameAvailable` en resumen y detalle, `gamesDir` en `MySettings` y en el payload de patch. i18n: claves nuevas en los 6 idiomas (`moreGames`, filtro, orden, marca de panel, banner, error, campo de ajustes).

### D9. Documentación

README y `.env.example`: `STORIES_DIR` es la raíz de juegos montada; cada usuario elige su subcarpeta en Ajustes → Carpeta de juegos. Sin cambios en compose ni en `deploy.mjs`.

## Risks / Trade-offs

- [Enrutado de `/admin/games/:gameId/language` con ids que llevan `/`] → los ids de subcarpeta viajan percent-encoded (`%2F`); la ruta `:gameId` debe coincidir sobre el segmento codificado y Fastify decodifica el parámetro. Mitigación: test de integración con id encoded; si el enrutado no lo admite, ruta wildcard de respaldo registrada en paralelo.
- [Obsolescencia de la caché (ficheros nuevos tardan hasta 60 s en aparecer sin tocar el ajuste)] → aceptado; cambiar el ajuste recarga al instante (requisito cubierto).
- [Subcarpeta que es un enlace simbólico fuera de la raíz] → la resolución con `realpath` la excluye (misma lógica que `resolveStoryPath`); el catálogo de ese namespace queda vacío y el motivo va al log. Nunca se sirve un fichero fuera de la raíz.
- [Guardar una subcarpeta con forma válida pero inexistente] → se acepta el guardado (validación de forma en el PATCH); el catálogo sale vacío hasta que la carpeta exista (la caché la recoge al caducar). Documentado en la ayuda del campo.
- [Rollback del despliegue con partidas de subcarpeta] → el código anterior ignora `gamesDir` y busca en el catálogo de la raíz: esas partidas responderían `unknown_game`. Aceptado en una instalación local; las partidas de raíz (sin `gamesDir`) siguen funcionando.
- [`GET /sessions` resuelve un namespace por partida] → las resoluciones se agrupan por namespace distinto y usan caché; el número de namespaces por usuario es acotado en la práctica.

## Migration Plan

Sin migración de datos: campos aditivos (`PlaySessionDoc.gamesDir`, `GameDoc.saves`, claves de respuesta nuevas) con defaults que reproducen el comportamiento actual; documentos y sesiones existentes siguen resolviéndose por `gameId` pelado. Despliegue habitual (`npm run deploy`); verificación con `/health` y una carga de `GET /games`. Rollback: reversión del despliegue (limitaciones registradas en Risks).

## Open Questions

(ninguna)
