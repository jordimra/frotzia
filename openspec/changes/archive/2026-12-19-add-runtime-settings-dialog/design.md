# Design

## Context

Ver `proposal.md` (Why). Estado actual que acota el enfoque:

- La configuración vive en `server/src/config.ts`: se valida en el arranque y se captura estáticamente. `config.llm` es un `LlmConfig | null` único; umbrales (`thresholds`) y cuotas (`requestsPerMinute`, `dailyTokenBudget`) son globales.
- `index.ts` ya cablea ganchos **por usuario**: `translatorFor(userId)` y `stylingFor(userId)` construyen el proveedor por petición, y `LlmQuota` ya cuenta uso por usuario (colecciones `llmUsage`, bucket en memoria por usuario). Lo estático es el _origen de los parámetros_, no el punto de uso.
- `game-routes.ts` recibe `confidenceThreshold`, `languageThresholds` y `maxInputChars` como deps estáticas; la detección de idioma (`observeGameOutput`) ya recibe los umbrales como parámetro por llamada.
- Auth y CSRF centrally: el hook `authenticate` (`auth-routes.ts`) deriva el usuario de la sesión y exige Origin+`X-CSRF-Token` en métodos mutables; `requireAdmin` existe pero no se necesita aquí (todo es self-service por usuario).
- Cliente: patrón modal ya establecido (`ConfirmDialog`, `NewGameDialog`: portal a `document.body`, `fixed inset-0 z-40 bg-black/60`, `role="dialog"` + `aria-modal`). `uiLanguage` ya es por usuario (BD) y se cambia vía `PATCH /me/language`. Hay 6 idiomas en `i18n.ts` con claves `settings` y `uiLanguage` ya existentes.

## Goals / Non-Goals

**Goals:**

- Ajustes runtime por usuario aplicados en la siguiente petición, sin reiniciar el servidor, persistidos en MongoDB.
- Resolución efectiva determinista y testeable: override del usuario > valor por defecto de entorno, campo a campo, con la regla especial de la clave de API.
- Secreto (clave LLM) inaccesible desde cualquier respuesta, log o mensaje de error.
- Diálogo modal único con secciones Interfaz / LLM / Avanzados (plegable, oculta de primeras) y prueba de conexión.

**Non-Goals:**

- No cambia la validación de arranque con variables de entorno (`runtime-config` sigue igual en eso).
- No hay toggle "desactivar LLM" por usuario: la estilización ya se desactiva por partida y la traducción depende del idioma.
- No se tocan los ajustes por partida (`playerLanguage`, estilización, streaming), que siguen en la cabecera de la conversación.
- No se expone limpieza de overrides en el cliente v1 (la API sí la soporta; ver D6).
- Sin cifrado en reposo adicional de la clave en MongoDB (ver Risks).

## Decisions

### D1: Almacenamiento — colección nueva `userSettings`

Un documento por usuario: `_id` = `userId`, con subdocumentos opcionales `llm` (`provider`, `baseUrl`, `model`, `apiKey`, `timeoutMs`), `thresholds` (`gameLangMinTextChars`, `gameLangConfidence`, `inputTranslationConfidence`) y `quotas` (`requestsPerMinute`, `dailyTokenBudget`), más `updatedAt`. Campo ausente = sin override. Repositorio nuevo `userSettings` en `createRepositories` (patrón existente: get/set por `_id`).

_Alternativa considerada_: añadir los campos al documento `users`. Descartada: el repo de usuarios se lee en cada petición autenticada (ruta caliente de auth) y mezclar identidad con configuración ensucia ese contrato.

### D2: Resolución efectiva — función pura + lectura por petición

Nuevo módulo `server/src/settings/` con:

- `resolve.ts`: función pura `effective(config, override)` que mezcla campo a campo (`override ?? default`) y aplica la regla de clave (D5). Devuelve la configuración LLM efectiva (`LlmConfig | null`) y los umbrales/cuotas efectivos.
- Lectura de la BD por petición (índice por `_id`, documento pequeño). No se introduce caché: cada turno hace unas pocas lecturas indexadas; la caché con invalidación es optimización prematura (queda como vía si mide).

### D3: Cableado — sustituir deps estáticas por resolvers en el punto de uso

- `index.ts`: `llmFor(userId)` pasa a recibir la configuración efectiva del usuario (la obtiene el llamante y la pasa, o `llmFor` se vuelve async — decisión de implementación; el punto clave es que el proveedor se construye con la config efectiva de `userId`).
- `game-routes.ts`: en el handler del turno se resuelven una vez los ajustes efectivos del usuario (`settingsFor(userId)`) y se usan para: `confidenceThreshold` de `resolveInput`, umbrales de `observeGameOutput`, límite de estilización y cuota. `LlmQuota` pasa de recibir `requestsPerMinute`/`dailyTokenBudget` en el constructor a recibirlos **por llamada** (`acquire(userId, limits)` / `guard(userId, provider, limits)`); el bucket ya es por usuario, así que la capacidad por llamada encaja sin estado nuevo. Si el usuario no tiene LLM efectivo, no hay cuota ni llamadas (comportamiento actual con `llm === null`).
- La cuota sigue existiendo solo si hay LLM: con effective config `null` el proveedor es `DisabledLlmProvider` (como hoy).

### D4: API HTTP — tres endpoints nuevos en `server/src/web/settings-routes.ts`

Registrados en `index.ts` con `preHandler: [authenticate]` (heredan auth + CSRF):

- `GET /me/settings` → valores **efectivos** (lo que está activo ahora) + `hasApiKey: boolean`. Nunca el valor de la clave.
- `PATCH /me/settings` → cuerpo `{ uiLanguage?, llm?, thresholds?, quotas? }`. Semántica por campo: valor = guardar override; `null` = eliminar override (vuelve al default); ausente = sin cambios. Validación Zod (mismo estilo que `config.ts`): proveedor enum, URL http/https, enteros positivos, confianzas 0–1, idioma en `SUPPORTED_UI_LANGUAGES` (`auth/languages.ts`). Error `400 { error: "invalid_settings" }` sin guardado parcial.
- `POST /me/settings/llm/test` → cuerpo con candidatos opcionales (lo que el usuario está editando, sin guardar) fusionados sobre la config efectiva guardada. Respuesta `{ ok: true }` o `{ ok: false, reason }` con `reason ∈ { unreachable, timeout, invalid_response }`. Sin secretos en la respuesta. Consume cuota (es una llamada real al LLM salvo el caso ollama de D7).

`PATCH /me/language` existente se mantiene intacto (compatibilidad con `user-auth`); el diálogo usa el endpoint nuevo para el guardado único.

_Alternativa considerada_: extender `/me`. Descartada: `/me` es bootstrap de sesión y se llama en cada arranque; los ajustes son un recurso con su propio ciclo.

### D5: Regla de la clave de API (por qué no se mezcla la clave de entorno)

La clave de entorno solo es efectiva si el usuario **no** ha sobrescrito `provider` ni `baseUrl`. Razón: si se permitiera, un usuario que apunte `baseUrl` a un endpoint propio recibiría en las peticiones la clave del despliegue (fuga de secreto). Con la regla:

- Override solo de `model` (o de `timeoutMs`/umbrales/cuotas): la clave de entorno sigue siendo efectiva (el destino no cambia).
- Override de `provider` o `baseUrl` con proveedor efectivo `openai`: hace falta clave del usuario; si no existe → `400` al guardar ("falta la clave").
- `ollama`: nunca necesita clave (la ignora, ya speccado).

### D6: Semántica de guardado del cliente — solo campos sucios

`GET /me/settings` devuelve efectivos; el diálogo inicializa el formulario con ellos y guarda **únicamente los campos modificados** (dirty tracking contra los valores iniciales). Si se mandaran todos, cada campo pasaría a override y el usuario dejaría de recibir cambios futuros de los defaults de entorno. La limpieza de overrides (`null`) existe en la API pero no se expone en el cliente v1: editar un campo con su valor por defecto es funcionalmente equivalente.

### D7: Prueba de conexión — sonda por proveedor

- `ollama`: reutilizar `ollama-probe.ts` (`GET /api/tags`): comprueba servidor accesible y presencia del modelo sin gastar tokens. Sin cuota.
- `openai`-compatible: llamada mínima real por el mecanismo de proveedor existente (entrada fija corta, `max_tokens` pequeño, timeout efectivo). Universal (no depende de que el relay exponga `/models`) y valida URL+modelo+clave de punta a punta. Consume cuota como una petición normal.
- La clave candidato: la del cuerpo si el usuario escribió una nueva; si no, la efectiva guardada (el cliente nunca la conoce).

### D8: Cliente — `SettingsDialog` y recolocación de controles

- Nuevo `client/src/components/SettingsDialog.tsx` con el patrón portal de `ConfirmDialog`/`NewGameDialog`. Secciones: **Interfaz** (select `uiLanguage`), **LLM** (select proveedor, URL, modelo, clave `type="password"` con placeholder según `hasApiKey`, timeout numérico, botón "Probar conexión" con línea de resultado `role="status"`), **Avanzados** (plegable con `<details>` o toggle, oculto de primeras: umbrales + cuotas).
- Estado de formulario local inicializado al abrir desde `GET /me/settings`; **Guardar** = un `PATCH` con los campos sucios → cerrar y refrescar `me.uiLanguage`; **Cancelar** cierra sin tocar nada; error 400/de red se muestra dentro del diálogo sin cerrarlo ni perder valores (clave incluida).
- `App.tsx`: el nav gana un pie fijo (`shrink-0`, bajo el `GameList` que pasa a `flex-1`) con "Ajustes" encima de "Cerrar sesión"; la cabecera pierde el select de idioma y el botón de logout (queda control de panel + título). Estado `settingsOpen` en `App`.
- `api.ts`: `getMySettings()`, `updateMySettings(payload)`, `testLlmConnection(candidate?)` (nombres que no colisionan con el `updateSettings` por partida).
- `i18n.ts`: claves nuevas en los 6 idiomas (título de secciones, campos, prueba de conexión y sus resultados, mensajes de error). Reutilizar `settings` y `uiLanguage` existentes.

### D9: Tests

- Servidor (integración, patrón Vitest existente): endpoints GET/PATCH/test (auth 401, CSRF, validación 400, aislamiento entre usuarios, `null` elimina override, `hasApiKey` sin valor, regla D5, persistencia tras reinicio simulado); resolución efectiva (función pura D2); cuota con límites por llamada; umbral de traducción y de detección efectivos por usuario.
- Cliente: `SettingsDialog.test.tsx` (secciones, avanzada oculta, guardado solo sucios, error 400 mantiene abierto, prueba de conexión); `App.test.tsx` actualizado (controles en el panel, cabecera sin idioma/logout, apertura del diálogo).

## Risks / Trade-offs

- [SSRF] Cualquier usuario autenticado puede apuntar su `baseUrl` (y la prueba de conexión) a URLs arbitrarias http/https y el servidor hará peticiones desde ahí. → Mitigación: validación de esquema; se asume el riesgo porque el despliegue es propio/limitado y bloquear IPs privadas rompería el caso legítimo de Ollama en localhost. Documentado en la spec como comportamiento aceptado.
- [Secreto en BD] La clave del usuario vive en texto plano en MongoDB, igual que hoy el `.env` en disco. → Mitigación: nunca se expone por API/logs/errores (spec `user-runtime-settings`); el acceso a la BD exige acceso al servidor. Cifrado en reposo fuera de alcance.
- [Regla D5 confusa] Un usuario que cambia solo la URL con `openai` debe traer su clave o el guardado falla. → Mitigación: mensaje 400 explícito; el hint del campo en el diálogo lo aclara.
- [Refactor de `LlmQuota`] Cambiar la firma (límites por llamada) toca el rate limiting existente. → Mitigación: mantener en verde los tests de integración de cuota actuales + tests nuevos de límites efectivos.
- [Detección compartida con umbrales por usuario] El `gameLanguage` del catálogo es compartido; con umbrales distintos por usuario, la confirmación depende de cuyo turno sea. → Aceptado y speccado (`game-catalog`); es el coste de hacer el umbral personal.
- [Tests de `App`] La recolocación rompe asserts del header. → Mitigación: actualizarlos en el mismo cambio (D9).

## Migration Plan

1. Sin migración de datos: la colección nueva empieza vacía y la ausencia de documento equivale a "todo default" (comportamiento idéntico al actual).
2. Despliegue habitual (`npm run deploy`); el rollback es revertir el despliegue: el código antiguo ignora la colección `userSettings` y todo vuelve a los defaults de `.env` (los overrides guardados quedan inertes, no se pierden).

## Open Questions

- ¿Añadir en una revisión futura un affordance por campo para limpiar el override desde el diálogo (la API ya lo soporta, D6)? No afecta a specs ni a la estructura de tareas actual.
- ¿Mostrar en el diálogo qué campos están sobrescritos (marca visual)? Independiente del comportamiento speccado.
