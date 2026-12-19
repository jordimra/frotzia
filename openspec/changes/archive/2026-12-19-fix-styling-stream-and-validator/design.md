# Design

## Context

Ver proposal.md (Why). Estado actual del pipeline de estilización en el servidor:

- `LlmQuota.guardStyle` (`server/src/llm/quota.ts`) devuelve `{ styleTurn: async (raw, ctx) => ... styler.styleTurn(raw, ctx) }`: el wrapper pierde el tercer argumento `onToken` que `LlmProvider.styleTurn` declara opcional y que `styleRawOutput` (`server/src/style/styler.ts`) pasa siempre que `opts.onToken` está definido.
- Ambos proveedores streamean `message.content` cuando `onDelta !== undefined`: `readDeltas` en `openai-compatible.ts` (SSE) y `readNdjson` en `ollama-provider.ts` (NDJSON con `format` JSON Schema). En modo estructurado esos deltas son el documento JSON.
- El stream de introducción marca `tokensSent` al recibir cualquier token y reproduce la salida final en trozos solo si no hubo tokens (`server/src/web/intro-stream.ts`). Los turnos normales usan el mismo `onToken` vía `turnDepsOf` (SSE `/turns`).
- `DIRECTIONS` en `server/src/style/fact-validator.ts` tiene tablas `en`/`es` de palabras exactas con límites de palabra (`containsTerm`); «baja» no se reconoce y produce `direction_mismatch`.
- El spec `llm-provider` («Streaming de tokens en Ollama») ya define que el proveedor reenvía cada delta de `message.content`: no cambia; la extracción se sitúa por encima, en el styler.

## Goals / Non-Goals

**Goals:**

- Que al pedir streaming los fragmentos del proveedor lleguen al consumidor (intro y turnos) para los dos proveedores.
- Que el texto provisional sea la prosa estilizada decodificada, no el JSON estructurado.
- Que el validador no rechace traducciones correctas de direcciones con formas flexionadas habituales.

**Non-Goals:**

- No se cambia el parsing SSE/NDJSON de los proveedores ni su contrato de deltas.
- No se cambia la lógica de replay/fallback del intro-stream ni los avisos RAW.
- No se cubren todas las flexiones posibles del idioma: la tabla sigue siendo determinista y se amplía solo con evidencia.
- No se toca la contabilidad de cuota (el guard sigue contando la petición).

## Decisions

- **D1 — `guardStyle` reenvía `onToken`.** El wrapper se firma `(raw, ctx, onToken)` y pasa el callback al proveedor envuelto; la cuota sigue aplicándose igual (adquisición antes, registro en `finally`). Alternativa rechazada: eliminar el wrapper y aplicar la cuota en el styler — duplicaría la lógica de `guard` (traducción) y dispersaría la responsabilidad de cuota.
- **D2 — El extractor vive en la capa del styler, no en cada proveedor.** Nuevo módulo `server/src/style/stream-extractor.ts`: máquina de estados determinista que, sobre los deltas acumulados del JSON, localiza la clave `text` (esté donde esté), captura su valor de cadena decodificando escapes (`\n`, `\"`, `\\`, `\uXXXX`) y emite a `onToken` solo los trozos de prosa recién completos; al cerrarse la cadena deja de emitir. Los fragmentos de escape incompletos se retienen hasta el delta siguiente. Si el JSON nunca muestra `text`, no emite nada: `tokensSent` queda en `false` y se conserva el replay en trozos (comportamiento actual de fallback). Alternativas rechazadas: (a) parsear el JSON incremental con una librería general — dependencia desproporcionada para un único campo conocido con esquema `strict`; (b) no streamear llamadas estructuradas y rectificar el spec — perdería la UX que `chat-interface` ya promete.
- **D3 — Cableado único en `styleRawOutput`.** El styler envuelve `opts.onToken` con el extractor antes de pasarlo a `provider.styleTurn`; así intro y turnos, y los dos proveedores, reciben el mismo tratamiento sin tocar `game-routes.ts` ni los adaptadores.
- **D4 — Tabla de direcciones ampliada con evidencia.** Se añaden a `DIRECTIONS.es` las formas verbales «baja» → DOWN y «sube» → UP (caso real de Advent: «down a gully» → «baja por una zanja»). Se mantiene `containsTerm` con límites de palabra para no reconocerlas incrustadas en otras palabras. El caso negativo (dirección alterada, `north` → `sur`) sigue detectándose porque la comparación es por conceptos.

## Risks / Trade-offs

- [El extractor asume un único campo de texto conocida (`text`)] → El esquema `json_schema`/`strict` fija la forma de la salida; la máquina de estados busca la clave en cualquier posición y ante JSON inesperado no emite tokens (fallback de replay, sin regresión).
- [«baja»/«sube» añadidos a la tabla podrían enmascarar un error de dirección si aparecen en acepción no direccional] → La comprobación compara conceptos presentes; una alteración real (norte → sur) sigue generando `direction_mismatch`. La tabla se amplía de forma mínima y con tests.
- [Los modelos de razonamiento emiten `reasoning_content` antes de `content`: durante ese tiempo no hay tokens] → El indicador de progreso de estilización (spec `chat-interface`) cubre la espera; fuera del alcance de este cambio.
- [Tokens ya emitidos (provisoria en español) seguidas de un `final` con salida cruda si la validación falla] → Comportamiento ya definido por el spec: el evento final sustituye el texto provisional por la salida cruda con aviso RAW.

## Migration Plan

Despliegue normal con `node scripts/deploy.mjs` (tests + build remoto); sin migración de datos ni cambios de configuración. Rollback: redesplegar el commit anterior.
