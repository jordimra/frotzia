# Design

## Context

Ver proposal.md (Why). Estado actual relevante:

- Las entradas de introducción de un juego viven **solo** en el manifiesto `catalog.json` de `STORIES_DIR` (clave `introInputs`, máx. `MAX_INTRO_INPUTS`=10 entradas de `MAX_INTRO_INPUT_CHARS`=200 caracteres, sin saltos de línea; constantes en `server/src/game/discovery.ts`; este cambio amplía el tope a 16, ver D2). Una entrada es una línea que el servidor envía al juego tras la introducción y antes del `save` del turno 0; la cadena vacía es una pulsación de Enter. `CatalogGame` (`server/src/game/catalog.ts`) ya expone `introInputs: readonly string[]` (vacía si no se declara).
- Ninguna superficie de la API expone hoy `introInputs`: ni `GET /games` (`GameItem` del cliente) ni `GET /games/:gameId` (`GameDetail`). Solo `server/src/game/intro.ts` y `game-routes.ts` los consumen internamente.
- La curaduría de descripciones (admin-game-curation) ya fijó el patrón completo: endpoint `PATCH /admin/games/:gameId/description` en `game-routes.ts` (`auth` + `requireAdmin`), fusión de la entrada del manifiesto con `readManifestStories` + `findManifestEntryIndex` + `writeManifestStories` de `server/src/game/manifest.ts`, serializada con la cola compartida `manifestQueue` (`deps.manifestQueue ?? createSerialQueue()`), escritura atómica (tmp + rename), recarga del catálogo vivo (`deps.reloadCatalog()`), errores 400/403/404/500 (`ManifestError` → `manifest_error`).
- La pestaña «Juegos» del `AdminDialog` monta la edición **en línea en la fila** (`editingGame` + `gameForms` con `language`/`saveVerb`/`description`): al pulsar la fila o su lápiz, esa fila swap-ea los textos por inputs; guardar encadena `updateGameAdmin` (idioma/verbo, BD) y `updateGameDescription` (manifiesto). El modal ya se siente apelotonado con 6 columnas.
- La Biblioteca (`LibraryDialog.tsx`) ya implementa el patrón de **panel de detalle fijo abajo del modal**: fila seleccionada (`selectedGameId`, toggle al pulsar) → tarjeta `shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2` debajo del área scrollable, con «x» de cierre y `<dl>` de campos.
- `ModalShell` fija la altura del diálogo; el pie del modal ya muestra confirmación (`adminGameSaved`) y errores de la pestaña de juegos (`gamesError`) a la izquierda del botón de cierre.

## Goals / Non-Goals

**Goals:**

- Curar `introInputs` por juego desde el panel de administración, persistido en `catalog.json` y efectivo sin reinicio.
- Mover la edición de la pestaña «Juegos» a un panel de detalle inferior (patrón Biblioteca), donde vive también el editor de entradas de introducción.

**Non-Goals:**

- No se editan título, `gameId` ni `saves` desde la UI (siguen siendo del manifiesto).
- No se reordenan entradas (las secuencias curadas son cortas; para reordenar se quita y se vuelve a añadir).
- No hay auto-tuning ni detección de puertas desde la UI (el tuner es herramienta de desarrollo).
- No hay edición masiva ni cambios en MongoDB (`gameLanguage`/`saveVerb` siguen en BD; `introInputs` es contenido del catálogo como la descripción).
- No se toca el comportamiento del turno 0 (`game-runtime` ya envía `introInputs` del catálogo).

## Decisions

### D1 — `introInputs` se cura en `catalog.json`, no en la base de datos

Mismo criterio que la descripción (admin-game-curation D1): el manifiesto es la fuente única de verdad de los datos curados del catálogo y `introInputs` ya vive ahí (descubierto en `discovery.ts`). `gameLanguage`/`saveVerb` viven en BD porque son comportamiento en runtime por juego con detección automática; las entradas de introducción son contenido curado a mano. Alternativa descartada: campo en el documento `games` de MongoDB — crearía dos fuentes de verdad y ocultaría las entradas escritas a mano en el manifiesto (las de producción ya existen ahí).

### D2 — Endpoint `PATCH /admin/games/:gameId/intro-inputs`

En `game-routes.ts`, junto a la ruta de descripción, con `preHandler: [auth, requireAdmin]`. Cuerpo zod: `{ introInputs: string[] }` validado con las constantes del catálogo:

- Máximo `MAX_INTRO_INPUTS` (16; este cambio lo amplía desde 10 —ver tareas 1.1— porque secuencias validadas de producción como `Musha hierba.z5` y `hierba.z8` necesitan 13 pulsaciones) entradas; cada una ≤ `MAX_INTRO_INPUT_CHARS` (200) caracteres y sin `\r`/`\n` (mismo refinamiento que `discovery.ts`).
- **Sin `trim`**: cada entrada es una pulsación enviada tal cual; los espacios son significativos (p. ej. `[" ", " "]`) y la cadena vacía es una entrada válida (Enter). Diferencia deliberada con la descripción, que sí se recorta.
- Lista vacía → borra la declaración `introInputs` de la entrada del manifiesto (como la descripción vacía).

Persistencia idéntica a la descripción: `manifestQueue.run` → `readManifestStories` → `findManifestEntryIndex(stories, fileName, gameId)` → fusión conservando el resto de la entrada (`{ file, ...resto }`, sustituir o borrar solo `introInputs`) o creación de `{ file, introInputs }` si no hay entrada previa → `writeManifestStories` atómico → `deps.reloadCatalog()`. Errores: 400 (validación), 403 (no administrador), 404 (`gameId` fuera del catálogo vivo), 500 `manifest_error` si el manifiesto no se puede leer/escribir (nunca se escribe estado parcial). Respuesta: `{ gameId, introInputs }`, con `introInputs: null` al quitar (paridad con la descripción).

Alternativa descartada: ampliar la ruta `/language` — su nombre y validación son específicos de idioma/verbo (y viven en BD).

### D3 — `GET /games` expone `introInputs` cuando se declaran

El panel de administración carga el listado con `api.listGames()` (`GET /games`); para inicializar el editor con los valores vigentes, el listado expone `introInputs: readonly string[]` **solo cuando la lista es no vacía** (mismo patrón condicional que `description`; los juegos sin entradas no incluyen la clave). `GameItem` del cliente gana `introInputs?: readonly string[]`. No es sensible: son pulsaciones de introducción, sin rutas ni datos de usuario; el listado ya expone título, descripción e idioma. Alternativa descartada: endpoint admin dedicado — duplicaría el listado y el panel ya consume `GET /games`. El detalle `GET /games/:gameId` no cambia (la UI de administración no lo consume).

### D4 — Panel de detalle inferior en la pestaña «Juegos» (requisito del usuario)

La edición en línea de la fila se retira:

- **Filas en visualización**: título, versión/release, descripción, idioma y verbo como texto (columnas de `GAME_ROW_COLS_ADMIN_CLASS` sin cambios), con el icono de lápiz (se ve al hover/foco, `HOVER_ACTION_CLASSES`). Pulsar la fila **o** el lápiz selecciona el juego (toggle: volver a pulsar la seleccionada deselecciona).
- **Panel de detalle**: tarjeta fija abajo del área scrollable (clases del panel de la Biblioteca), visible solo en la pestaña «Juegos» con un juego seleccionado. Contiene los campos editables del juego seleccionado — descripción (`input`), idioma (`select` con «sin fijar» + `UI_LANGUAGES`), verbo de guardar (`input`) y el editor de entradas de introducción (D5) — y las acciones cancelar, guardar y obtener.
- **Borradores por juego**: se mantiene `gameForms` (Record por `gameId`); el panel pinta el borrador del juego seleccionado. Cambiar de selección conserva el borrador del juego anterior (no se pierden ediciones al revisar otros juegos); cancelar restaura el borrador del juego seleccionado a los valores vigentes del listado y cierra el panel; guardar cierra el panel y confirma en el pie (`gamesSaved`).
- Guardar encadena como hoy, más el tercer endpoint: `updateGameAdmin` (solo si idioma/verbo cambiaron) → `updateGameDescription` (solo si cambió) → `updateGameIntroInputs` (solo si cambió, comparando por referencia de contenido). Tras guardar, el borrador se sincroniza con lo persistido.
- La geometría compartida `game-row-grid.ts` no cambia (las filas siguen siendo las mismas columnas; lo que se mueve es dónde viven los controles).

### D5 — Editor de entradas de introducción

Dentro del panel de detalle, sección con etiqueta y una línea de ayuda («Líneas que se envían al juego tras la introducción, antes de guardar. Una entrada vacía es pulsar Enter.»):

- Una fila por entrada: `input[type=text]` (una línea; `maxLength` = `MAX_INTRO_INPUT_CHARS` replicada en cliente) + botón quitar (icono, aria-label propio). La entrada vacía se distingue visualmente con `placeholder` de Enter (clave i18n propia) para que «vacío» no se confunda con «sin escribir».
- Botón «añadir entrada» que agrega una entrada vacía al final; deshabilitado al llegar a `MAX_INTRO_INPUTS` (16).
- Validación en cliente antes de guardar: ≤ 16 entradas y ≤ 200 caracteres cada una (misma regla que el servidor; los inputs de una línea ya impiden `\n`). **Sin recorte** al enviar.
- El orden importa (se envían secuencialmente); no hay UI de reordenación (non-goal): para reordenar se quita y se vuelve a añadir.

### D6 — i18n (6 locales)

Claves nuevas en `client/src/i18n.ts` (paridad exigida por el test de idiomas): `adminGameIntroInputs` (etiqueta de la sección), `adminGameIntroInputsHint` (ayuda), `adminGameIntroInputAdd` («Añadir entrada»), `adminGameIntroInputRemove` (aria de quitar), `adminGameIntroInputEnter` (placeholder de la entrada vacía, p. ej. «⏎ Enter»). Se reutilizan: `cancel`, `settingsSave`, `adminGameEdit`, `adminGameFetch`, `adminGameFetchNone`, `adminGameSaved`, `adminGameNotSet`, `libraryDescription`, `gameLanguage`, `adminSaveVerb`, `adminGamesColActions`.

## Risks / Trade-offs

- [Guardar encadena tres endpoints] si el segundo o el tercero falla, los anteriores ya se aplicaron (comportamiento igual al actual con dos). El error se muestra en el pie; al reintentar solo se envía lo que aún difiere. Aceptable: son operaciones atómicas independientes sobre el mismo juego.
- [Cambio de UX de la pestaña] la edición deja de estar en la fila: el usuario pidió explícitamente el panel inferior; los tests de AdminDialog se reescriben a partir del estado `selectedGameId`.
- [Escrituras concurrentes al manifiesto (curaduría + importación IFDB)] → misma cola serializada compartida + escritura atómica; un fallo deja el manifiesto intacto.
- [Entradas con espacios significantes] un `trim` involuntario en cliente o servidor rompería puertas como `[" ", " "]`; la validación y la persistencia van sin recorte y hay escenario de spec y test específico.
- [`GET /games` expone más datos] solo pulsaciones de introducción; sin rutas ni identificadores internos. Riesgo nulo conocido.

## Migration Plan

Sin migración de datos: `introInputs` ya existe en `catalog.json` de producción (Boxman, PuebloFantasma y los que curó el tuner); el endpoint y el listado son aditivos. Rollback: redesplegar la versión anterior; las entradas curadas en el manifiesto son inertes para versiones sin esta función.
