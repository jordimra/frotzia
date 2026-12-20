# Design

## Context

Ver proposal.md (Why). Estado actual relevante:

- La descripción de un juego vive **solo** en el manifiesto `catalog.json` de `STORIES_DIR` (clave `description`, máx. 2000 chars, `MAX_DESCRIPTION_CHARS` en `server/src/game/discovery.ts`). `GET /games` y `GET /games/:gameId` ya la exponen cuando se declara; `GameItem` del cliente ya la recoge.
- El importador IFDB (`server/src/ifdb/importer.ts`) ya escribe en el manifiesto: `readManifestStories` (lectura tolerante: ENOENT → lista vacía; JSON inválido → aborta) y `writeManifestEntry` (sustituye o añade la entrada, conserva el resto), y tras escribir recarga el catálogo vivo vía `catalogRegistry.reload()`. Existe `createSerialQueue` para serializar escrituras concurrentes.
- La escritura de ficheros de historia ya es atómica (`writeStoryFileAtomically` en `server/src/ifdb/download.ts`).
- El panel de administración ya tiene la pestaña de juegos (`adminTabGames`): tabla con columnas Juego/Idioma/Verbo de guardar/Acciones; pulsar la fila monta el formulario de esa fila (`gameForms`) y guarda vía `PATCH /admin/games/:gameId/language` (solo administradores). Los idiomas se cargan con `api.listGames()` (`GET /games`).
- El cliente IFDB (`server/src/ifdb/client.ts`) parsea la ficha (`viewgame?json`) pero **no** `bibliographic.description`; las rutas `GET /ifdb/search` y `GET /ifdb/games/:tuid` exigen sesión autenticada.
- IFDB está bloqueada judicialmente desde la IP del servidor de producción (decisión vigente: sin bypass); es alcanzable desde equipos de desarrollo.
- `adminTabGames` está mal etiquetado fuera de inglés: es/pt «Partidas», de «Partien», fr «Parties», it «Partite» — vocabulario de sesiones de juego, no de juegos del catálogo.

## Goals / Non-Goals

**Goals:**

- Curaduría de descripciones desde el panel de administración, persistida en `catalog.json` y efectiva sin reinicio.
- Acción «obtener» que vuelca la descripción de IFDB al campo editable (revisión previa al guardado).
- Corrección de la etiqueta de la pestaña en los 6 locales.

**Non-Goals:**

- No se edita el título, `gameId`, `introInputs` ni `saves` desde la UI (siguen siendo del manifiesto).
- No se guardan metadatos IFDB adicionales (autor, año, portada): no existen en el modelo de datos.
- No se añade selector de coincidencias múltiples de IFDB ni autoguardado tras «obtener».
- No hay cambios en MongoDB ni en los contratos de `GET /games` y `GET /games/:gameId`.

## Decisions

### D1 — La descripción curada se persiste en `catalog.json`, no en la base de datos

El manifiesto es la fuente única de verdad de los datos curados del catálogo (decisión add-game-library D6) y el importador IFDB ya escribe en él. Alternativa descartada: campo override en el documento `games` de MongoDB (como `gameLanguage`/`saveVerb`): crearía dos fuentes de verdad con reglas de precedencia y ocultaría ediciones manuales del manifiesto. `gameLanguage`/`saveVerb` viven en la BD porque son comportamiento en tiempo de ejecución; la descripción es contenido del catálogo.

### D2 — Escritura del manifiesto: lectura cruda, fusión de entrada y escritura atómica

Nuevo módulo `server/src/game/manifest.ts` con los helpers que hoy son privados del importador (`readManifestStories` y una variante de escritura atómica: `tmp` + `rename`, patrón de `writeStoryFileAtomically`). El importador pasa a delegar en ellos (sin cambio de comportamiento, cubierto por sus tests). La curaduría:

1. Resuelve el fichero de la historia desde la entrada del catálogo vivo (`gameId` → fichero); gameId desconocido → 404.
2. Lee `stories` crudo; busca la entrada por `file` (o `gameId`); si existe, conserva **todos** sus campos y fija o borra solo `description`; si no existe, añade `{ file, description }`.
3. Serializa con una cola (instancia compartida del patrón `createSerialQueue`) para no entrelazar con importaciones IFDB.
4. Escribe atómicamente y recarga el catálogo vivo (`catalogRegistry.reload()`): el listado refleja el cambio al instante.
5. Manifiesto ilegible o JSON inválido → error explícito **antes** de escribir nada (mismo criterio que el importador).

Alternativa descartada: reescribir el manifiesto validando con el esquema zod de `discovery.ts` — perdería campos desconocidos y ordenaría de forma distinta a la entrada; la fusión sobre datos crudos conserva el resto tal cual (igual que el importador).

### D3 — Endpoint `PATCH /admin/games/:gameId/description`

En `game-routes.ts`, junto a `/admin/games/:gameId/language`, con `preHandler: [auth, requireAdmin]`. Cuerpo zod: `{ description: string }` con `MAX_DESCRIPTION_CHARS`; se recorta (`trim`); vacío tras recortar → borra la declaración. Respuesta: `{ gameId, description }` (`description: null` al borrar). Errores: 400 (demasiado larga), 403 (no administrador), 404 (gameId fuera del catálogo vivo), 500 explícito si el manifiesto no se puede leer/escribir. Alternativa descartada: ampliar la ruta `/language` — su nombre y validación son específicos de idioma.

### D4 — «Obtener»: descripción de la ficha IFDB

- `server/src/ifdb/client.ts`: `viewgameSchema` parsea `bibliographic.description` (opcional) y `IfdbGame` la expone; la ruta `GET /ifdb/games/:tuid` ya devuelve la ficha completa, así que el campo fluye sin cambio de ruta. Sin descripción declarada en IFDB → clave ausente en la respuesta.
- Cliente (AdminDialog): obtener → `api.ifdbSearch(título del juego)`; sin resultados → mensaje explícito sin tocar campos; con resultados → `api.ifdbGame(primer resultado.tuid)` → `setGameField(id, "description", ficha.description ?? "")`. Nada se guarda automáticamente; el administrador revisa y pulsa guardar. Se toma la primera coincidencia (la búsqueda devuelve autor y sistema para contexto futuro); el selector de coincidencias queda fuera de alcance.
- IFDB no disponible en producción: la respuesta de error explícita ya existente (`upstream_unavailable`) se muestra tal cual; no hay bypass.

### D5 — UI de la pestaña «Juegos»

- Tabla: nueva columna «Descripción» (ancho flexible, entre Juego e Idioma). En visualización, texto truncado (`truncate`); en edición, `input[type=text]` (las descripciones curadas son texto de una línea; el manifiesto admite más, pero la lista ya la trunca).
- Columna Acciones: fuera de edición, icono de editar (lápiz) visible al hover/foco con `HOVER_ACTION_CLASSES`; en edición, iconos cancelar (aspa), guardar (disco, reutiliza `SaveIcon`/`settingsSave`) y obtener (descarga). Pulsar la fila sigue activando la edición (comportamiento y tests vigentes).
- `GameForm` gana el campo `description`; cancelar restaura los valores vigentes del listado; guardar compara con el valor actual, valida longitud en cliente (mismo patrón que `saveVerb`) y llama a `api.updateGameDescription`; obtener reutiliza `gamesBusy` y `adminErrorText`.
- i18n (6 locales): nuevas claves `adminGamesColDescription`, `adminGameEdit`, `adminGameFetch` (tooltip/aria de obtener), `adminGameFetchNone` (sin coincidencias); el botón cancelar reutiliza la clave existente `cancel`. Corrección de `adminTabGames`: es «Juegos», de «Spiele», fr «Jeux», it «Giochi», pt «Jogos» (en «Games» sin cambio). El test de paridad de claves exige idénticas en todos los locales.

## Risks / Trade-offs

- [IFDB bloqueada desde producción] «Obtener» fallará allí con error explícito → la curaduría manual sigue funcionando en todos los entornos; si el bloqueo se levanta, la acción funciona sin cambios.
- [Escrituras concurrentes al manifiesto (curaduría + importación IFDB)] → cola serializada compartida + escritura atómica; un fallo deja el manifiesto intacto.
- [Reescritura del manifiesto pierde campos desconocidos] → el propio esquema de descubrimiento ya los ignora; el manifiesto lo gestionan la app y el administrador, no terceros.
- [Descripción multi-línea pegada en un `input`] → solo cosmético (se muestra colapsada); se guarda tal cual y la lista la trunca.
- [Refactor del importador para delegar en `manifest.ts`] → riesgo de regresión en la importación IFDB; se cubre con los tests de integración existentes de importación.

## Migration Plan

Sin migración de datos: el despliegue habitual (`npm run deploy`) no toca `STORIES_DIR`. Rollback: redesplegar la versión anterior; las descripciones curadas en `catalog.json` son datos inertes para versiones sin esta función.
