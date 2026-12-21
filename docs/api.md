# API HTTP de frotzia

Base: el mismo origen que sirve la aplicación. Todas las respuestas son JSON salvo el streaming
SSE indicado. Las rutas marcadas con **sesión** requieren la cookie `frotzia_session`; las que
modifican estado (POST, PATCH, DELETE) además exigen la cabecera `Origin` igual a `PUBLIC_ORIGIN`
y `X-CSRF-Token` con el valor de `csrfToken` devuelto por `GET /me`.

El `userId` se deriva solo de la sesión. Un recurso de otro usuario responde **404**, igual que uno
inexistente.

## Trazado de peticiones

Todas las respuestas incluyen la cabecera `X-Request-Id` con el identificador de la petición
(también los **404**). El servidor registra cada petición con ese identificador en sus líneas de
log. El nivel de log se configura con `LOG_LEVEL` (niveles de pino: `fatal`, `error`, `warn`,
`info` —valor por defecto—, `debug`, `trace` y `silent`). Los logs nunca incluyen cabeceras de
autenticación ni cookies de sesión, ni claves API, tokens ni bytes de saves.

## Autenticación

### GET /auth/providers

Pública. Lista los métodos de inicio de sesión activos: `{ "methods": ["google", "github", "dev"] }`.
Solo aparecen los proveedores con credenciales completas y `dev` si `DEV_LOGIN=true`. No incluye ids
de cliente, secretos ni URLs de callback.

### GET /auth/:provider/login

`provider` ∈ `google`, `github`. Otro valor, o un proveedor sin credenciales, responde 404 sin iniciar
ningún flujo. Redirige (302) al proveedor y fija la cookie `frotzia_oauth` con el `state`.

### GET /auth/:provider/callback

Parámetros `code` y `state`. Éxito: 302 a `PUBLIC_ORIGIN/` y cookie `frotzia_session` (httpOnly,
SameSite=Lax, Secure si el origen es https).

Errores: 302 a `PUBLIC_ORIGIN/?authError=<código>`, sin crear sesión. La aplicación muestra un mensaje
traducido y retira el código de la URL. Códigos: `invalid_state` (state ausente, reutilizado, caducado
o distinto del de la cookie), `provider_error` (el proveedor no devolvió el perfil) y
`provider_disabled` (proveedor sin credenciales). Un nombre de proveedor desconocido responde 404 JSON.

### POST /auth/dev/login

Solo existe con `DEV_LOGIN=true` (nunca en producción); si no, 404. Cuerpo: `{ "name": "ana" }`. El nombre
se normaliza a minúsculas y admite de 1 a 32 caracteres `[a-z0-9_-]`. Éxito: 204 y cookie
`frotzia_session`. Nombre no válido: 400 `invalid_name`. Requiere `Origin` igual a `PUBLIC_ORIGIN`
(no hay sesión todavía, así que no hay token CSRF). El usuario es `(dev, nombre)`.

### POST /auth/logout · sesión

Invalida la sesión y limpia la cookie. 204.

## Usuario

### GET /me · sesión

```json
{
  "id": "…",
  "provider": "google",
  "name": "…",
  "email": "…",
  "uiLanguage": "es",
  "isAdmin": false,
  "csrfToken": "…"
}
```

### PATCH /me/language · sesión

Cuerpo `{ "uiLanguage": "de" }`. 200 con el idioma guardado; 400 `invalid_language` si no es un
código soportado (el valor anterior se conserva).

### GET /me/settings · sesión

Ajustes efectivos del usuario (defaults del despliegue + sus overrides):

```json
{
  "uiLanguage": "es",
  "llm": {
    "provider": "openai",
    "baseUrl": "https://api.example/v1",
    "model": "model-x",
    "timeoutMs": 15000,
    "hasApiKey": true
  },
  "thresholds": {
    "gameLangMinTextChars": 400,
    "gameLangConfidence": 0.8,
    "inputTranslationConfidence": 0.7
  },
  "quotas": { "requestsPerMinute": 20, "dailyTokenBudget": 1000000 }
}
```

El valor de la clave de API nunca se expone: `hasApiKey` indica si hay clave disponible (del usuario
o del despliegue). Los campos que no resuelven son `null` (`baseUrl`, `model`).

### PATCH /me/settings · sesión

Cuerpo parcial `{ "uiLanguage"?, "llm"?, "thresholds"?, "quotas"? }`. Por campo: valor = guardar
override, `null` = eliminar el override (vuelve al valor del despliegue), ausente = sin cambios.
`llm` admite `provider` (`openai` | `ollama`), `baseUrl`, `model`, `apiKey` y `timeoutMs`. Valores
no válidos, o una configuración LLM efectiva que tras el patch se queda sin datos de conexión
(`baseUrl` o `model`): 400 `invalid_settings` sin guardado parcial. `openai` sin clave es válido
(relay local sin autenticación). 200 con la nueva vista efectiva (la misma de `GET /me/settings`).

### POST /me/settings/llm/test · sesión

Prueba de conexión con candidatos fusionados sobre la configuración guardada (todos opcionales):
`{ "llm"?: { "provider"?, "baseUrl"?, "model"?, "apiKey"?, "timeoutMs"? } }`. Ollama se sondea vía
`/api/tags` (no consume cuota); openai-compatible realiza una llamada mínima real (entrada fija
corta, timeout efectivo, consume cuota). Respuesta: `{ "ok": true }` o `{ "ok": false, "reason":
"not_configured" | "unreachable" | "timeout" | "http_error" | "invalid_response" }`; `http_error`
lleva `status` (código HTTP del proveedor) y `not_configured` indica configuración incompleta sin
llamar al proveedor. Cupo agotado: 429 `llm_limited`. La respuesta no contiene secretos.

### GET /admin/status · sesión de administrador

403 para usuarios que no son administradores. 200 con el estado del sistema:
`{ "users": n, "games": n, "playSessions": n, "turns": n, "saves": n, "version": "…",
"llmConfigured": bool }` (conteos de usuarios, juegos, partidas, turnos y guardados, versión del
servidor y si hay un LLM configurado).

### GET /admin/users · sesión de administrador

403 para usuarios que no son administradores. 200 con
`{ "users": [ { "id", "provider", "name", "email", "isAdmin", "allowlisted" } ] }`. `isAdmin` es
el estado efectivo (flag en BD o allowlist); `allowlisted` indica si la allowlist de configuración
concede la administración (en ese caso no se degrada por BD). La respuesta no incluye secretos ni
tokens de sesión.

### PATCH /admin/users/:id/admin · sesión de administrador

Cuerpo `{ "isAdmin": bool }`: promueve o degrada a un usuario. 409 con código `self_demotion`
(no puedes degradarte a ti mismo), `allowlisted_admin` (el usuario es administrador por la
allowlist) o `last_admin` (la instalación quedaría sin administradores). 404 si el usuario no
existe.

### GET /admin/sessions · sesión de administrador

403 para usuarios que no son administradores. 200 con `{ "sessions": [ { "id", "userId",
"provider", "userName", "userEmail", "expiresAt" } ] }`. `id` es el tokenHash del token de sesión
(unidireccional: no permite autenticarse). El modelo de sesión no guarda dispositivo ni IP.

### DELETE /admin/sessions/:id · sesión de administrador

Revoca una sesión: cualquier petición posterior con esa cookie recibe 401. 404 si la sesión no
existe.

### DELETE /admin/users/:id/sessions · sesión de administrador

Revoca todas las sesiones de un usuario. 200 con `{ "revoked": n }`. 404 si el usuario no existe.

### PATCH /admin/games/:gameId/language · sesión de administrador

Cuerpo `{ "gameLanguage"?: "en", "saveVerb"?: "save" }` (al menos uno). `gameLanguage` (ISO
639-1) guarda `source: manual`, `confidence: 1`, estado `confirmed`. `saveVerb` fija el verbo de
guardar del juego (minúsculas, 2 a 20 caracteres). 404 si el juego no existe.

## Catálogo y partidas

### GET /games · sesión

```json
{
  "games": [
    {
      "id": "advent",
      "title": "Advent",
      "savesSupported": true,
      "gameLanguage": "en",
      "languageStatus": "confirmed",
      "saveVerb": "save"
    }
  ]
}
```

Nunca expone rutas del sistema de ficheros. `savesSupported` es `false` en los juegos que no
admiten guardado: se juegan sin saves y no se pueden editar ni rehidratar. `gameLanguage` es el
código ISO 639-1 del juego o `null` si el idioma todavía no se conoce; `languageStatus` es
`"confirmed"` o `"pending"`; `saveVerb` es el verbo de guardar vigente del juego.

### POST /sessions · sesión

Cuerpo `{ "gameId": "advent", "playerLanguage": "auto" | "es" | … }`. Crea la partida con estado
`creating` y su directorio de saves y responde **201 inmediato** con
`{ id, gameId, playerLanguage, stylingEnabled, savesSupported }` (sin `intro`). La preparación
(arranque del intérprete, entradas de introducción, turno 0 y estilización) corre en segundo plano;
su progreso se observa en `GET /sessions/:id` (campo `status`) y en el stream
`GET /sessions/:id/intro`.
404 `unknown_game`, 400 `invalid_request`. Los fallos de preparación ya no se responden aquí: la
partida pasa a `failed` con `statusError` identificable (`intro_not_reached`, `spawn_failed`,
`user_limit`, `global_limit`, `creation_lost`, …) y se informan por esos dos canales.

### GET /sessions · sesión

Partidas del usuario, la más reciente primero: `{ "sessions": [ { id, gameId, title, activeTurn, lastActivityAt, pinned, continuable } ] }`.
`title` es el título efectivo de la partida: el personalizado si existe (ver
`PATCH /sessions/:id/title`) y si no el del juego del catálogo. `pinned` es el estado fijado de la
partida (subsección «Fijados» del panel lateral).
`continuable` es `false` solo en las partidas sin guardado que ya no pueden continuarse (proceso
perdido o juego terminado). Las partidas con guardado siempre son `true`: se rehidratan desde su
save.

### GET /sessions/:id · sesión

Detalle con los turnos en orden: `{ id, gameId, playerLanguage, gameLanguage, effectiveGameLanguage, stylingEnabled, savesSupported, finished, status, activeTurn, turns: [ { number, input, rawOutput, styledOutput, fallbackReason } ] }`.
`gameLanguage` es la opción configurada de la partida (`auto` o código); `effectiveGameLanguage` es
el idioma efectivo resuelto (el override si no es `auto` y, si no, el del juego; `null` si todavía
no se conoce).
`status` es el estado de preparación: `creating` (todavía preparándose), `ready` o `failed`; si es
`failed`, `statusError` trae el código identificable del fallo. Los documentos heredados sin el
campo se interpretan como `ready`.
`styledOutput` es null si se entregó la salida cruda; `fallbackReason` indica el motivo (`validation_failed`, `provider_unavailable`, `limit_reached`, `llm_disabled` si no hay LLM configurado).
`savesSupported` indica si el juego admite guardado; `finished` que la partida ya no admite turnos.

### GET /sessions/:id/intro · sesión

Stream SSE (`text/event-stream`) de la introducción del turno 0. Query `stream`: `1` activa la
reproducción en trozos, ausente u otro valor la desactiva. Eventos:

- `token`: texto provisional de la estilización del turno 0 (solo hay tokens si la estilización
  produjo deltas; con `stream=1` y sin tokens, la salida final se reproduce en trozos antes de
  `final`).
- `final`: turno 0 persistido, mismo JSON que los elementos de `turns`.
- `error`: `{ status, error, message }` con el estado HTTP equivalente del fallo de preparación.

Un suscriptor tardío recibe el buffer de eventos ya emitidos y después los eventos en vivo; si la
preparación ya terminó, el terminal se lee de la base de datos y la respuesta se cierra.

### DELETE /sessions/:id · sesión

Borrado atómico de la partida, sus turnos, saves y glosario. 204. Es irreversible: la interfaz debe
confirmarlo antes.

### PATCH /sessions/:id/settings · sesión

Cuerpo parcial `{ "playerLanguage": "en", "stylingEnabled": false, "pinned": true }`.
`stylingEnabled: true` responde 409 `styling_unavailable` si el servidor no tiene proveedor de
estilización configurado. `pinned` fija o desfija la partida. La respuesta refleja los ajustes
vigentes de la partida, incluido `pinned`.

### PATCH /sessions/:id/title · sesión

Cuerpo `{ "title": "Mi aventura" }`. Guarda el título personalizado de la partida: tras `trim` debe
medir entre 1 y 80 caracteres, si no 400 `invalid_request`. 404 si la partida no existe o no
pertenece al usuario. Respuesta `{ "title": "<título guardado>" }`. El listado de partidas muestra
después el título efectivo (el personalizado o, si no, el del juego).

## Turnos

### POST /sessions/:id/turns · sesión

Cuerpo `{ "input": "north", "stream": false, "confirmed": false }`.

Resultado según la entrada (`kind`):

- `turn`: `{ kind, ok, turnNumber, rawOutput, styledOutput, fallbackReason, notices }`.
- `clarify`: entrada ambigua; `{ kind, alternatives }`. No se crea turno.
- `meta`: `/guardar`, `/deshacer` o `/reiniciar`. El reinicio exige `"confirmed": true`; sin él, 409 `not_confirmed`.

Errores: 400 `invalid_input` (vacía o demasiado larga) y `unknown_command` (meta-comando desconocido),
409 `busy` (operación en curso en esa partida), 429 `llm_limited` con `limit` (`rate_limited` o
`budget_exhausted`) sin llamar al LLM, 422 `translation_failed` o `translation_invalid`, 410 `session_ended`,
422 `save_unavailable` (la partida es de un juego sin guardado: no admite deshacer),
504 `timeout`, 429 `user_limit` (demasiados procesos del usuario), 503 `global_limit` (sin capacidad global de procesos).

Con `"stream": true`, la respuesta es `text/event-stream`: eventos `token` con el texto provisional
mientras se estiliza, y al terminar `event: turn` y `event: final` con el mismo JSON del resultado
(o `event: error` con `{ ...cuerpo, status }` llevando el estado HTTP que se habría respondido).
Sin tokens de estilización (p. ej. sin LLM), la salida final se reproduce en trozos como `token`
antes de `turn`/`final`.

### POST /sessions/:id/turns/:n/edit · sesión

Cuerpo `{ "input": "south" }`. Reconstruye desde el save del turno `n-1` y ejecuta la entrada como
turno `n`, descartando los turnos posteriores. `n` debe ser ≥ 1 y ≤ turno activo. Responde
`{ turn, notices }`. 400 para el turno 0, 404 si no existe, 422 `save_unavailable` si la partida es
de un juego sin guardado (no hay save desde el que reconstruir).

## IFDB

Búsqueda y descarga de juegos desde la Interactive Fiction Database (IFDB). Todas exigen sesión.
La descarga se referencia por el índice de la opción dentro de la ficha de IFDB: el servidor nunca
acepta URLs de ficheros del cliente. Las llamadas a IFDB salen del servidor (IFDB no emite
cabeceras CORS) con timeout y User-Agent propio.

### GET /ifdb/search · sesión

Query `q` (1 a 200 caracteres, con `trim`). 400 `invalid_request` si no es válida. 200 con
`{ "results": [ { tuid, title, author, devsys, year, rating } ] }`; `year` y `rating` son `null`
cuando el juego no los declara. Sin coincidencias responde una lista vacía, no un error. Errores
explícitos de upstream: 502 `ifdb_unavailable` (fallo de red, timeout o bloqueo 1010 de Cloudflare)
y 502 `ifdb_invalid_response` (JSON inválido o contrato incumplido).

### GET /ifdb/games/:tuid · sesión

`TUID` de 1 a 32 caracteres alfanuméricos; fuera de eso, 400 `invalid_request`. 200 con la ficha:
`{ tuid, title, author, format, description?, series, firstPublished, genre, language, tags,
coverArtUrl, rating, ratingCount, downloads }`. `description` solo viaja cuando IFDB la declara y
los campos no declarados son `null` (`tags` es `[]` y `ratingCount` es `0`). Cada elemento de
`downloads` trae `title`, `format`, `url` y `downloadable`: `true` si el servidor puede descargarlo
según la política (es un juego, formato Z-code y host permitido). Mismos errores 502 de búsqueda.

### POST /ifdb/download · sesión

Cuerpo `{ "tuid": "…", "link": 0 }`: descarga la opción `link` de la ficha y la importa a
`STORIES_DIR` con `gameId` estable derivado del TUID (`ifdb-<tuid>`), escribe el manifiesto de
forma atómica y recarga el catálogo vivo. Idempotente por `gameId`: importar dos veces el mismo
juego no duplica el fichero. Las importaciones se serializan (una descarga a la vez). 200 con
`{ gameId, title }`; 400 `invalid_request` (cuerpo inválido) o `not_downloadable` (la opción no es
un juego jugable o queda fuera de la política), 422 `download_failed` (fallo de red, tamaño o
contrato durante la descarga) y los 502 `ifdb_unavailable` / `ifdb_invalid_response` de la ficha.
