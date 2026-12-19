# Design

## Context

Ver proposal.md (Why). Estado actual: `TranslationResultSchema.alternatives` es `string[]` (comandos en el idioma del juego); el prompt de traducción (texto idéntico inline en `openai-compatible.ts` y `ollama-provider.ts`) solo menciona el idioma del juego; `resolveInput` devuelve `{ kind: "clarify", alternatives: string[] }` y la ruta lo responde tal cual; `Conversation` pinta botones con el texto crudo y al pulsar llama a `runInput(text)`, que reentra en la vía normal de entrada y **re-traduce** la candidata (riesgo de desambiguación en bucle). `TranslateContext` ya lleva `playerLanguage`, sin usar en el prompt.

## Goals / Non-Goals

**Goals:**

- Las alternativas de desambiguación se muestran en el idioma del jugador (`display`) y su comando en el idioma del juego (`command`) viaja con ellas.
- La alternativa elegida llega a dfrotz directa y saneada, sin re-traducción.

**Non-Goals:**

- No cambian los umbrales de ambigüedad/confianza ni el criterio del LLM para pedir desambiguación.
- No se toca «Registro de la entrada en el turno» (el turno sigue persistiendo el comando; su desviación conocida con la spec es previa y ajena a este cambio).
- No se cambia la edición: su desambiguación comparte el nuevo shape de alternativas y al elegirla se envía un turno normal (comportamiento existente).

## Decisions

- **D1 — Esquema en pares**: `TranslationResultSchema.alternatives: z.array(z.object({ command: z.string(), display: z.string() })).default([])` y el `TRANSLATION_SCHEMA` estricto (`additionalProperties: false`, `command`+`display` requeridos) en ambos adaptadores. Fuera de esquema = `invalid_response` (422), como hoy.
- **D2 — Prompt con el idioma del jugador**: el system prompt de traducción (mismo texto inline en openai-compatible y ollama, patrón existente) pasa a indicar el idioma del jugador (`TranslateContext.playerLanguage`): `display` en ese idioma; con `playerLanguage` `auto`, en el idioma detectado de la entrada (`sourceLanguage`). Si el modelo devuelve `display` vacío, `resolveInput` lo rellena con `command`.
- **D3 — resolveInput**: `clarify` devuelve `alternatives: ReadonlyArray<{ command, display }>` (con el relleno de D2). El saneamiento de los comandos alternativos se aplica en el envío resuelto (D4), no aquí: cubre el requisito «el mismo saneamiento a cualquier comando devuelto por el LLM» en el punto de envío a dfrotz.
- **D4 — Envío resuelto**: `turnBody.resolved?: boolean`. En `handleInput`, tras el parseo de meta-comandos (inalterado), si `resolved`: se salta `resolveInput`, se sanea con `sanitizeCommand` (400 `empty`/`too_long`, mismo cuerpo que hoy) y se ejecuta `runTurn` con ese comando, sin avisos de traducción. `postTurn`/`streamTurn` llevan el flag. Seguridad: saneamiento y meta-comandos siguen aplicándose, y quien quiera enviar comandos en el idioma del juego ya puede poner `playerLanguage` a ese idioma — la traducción no es una frontera de seguridad. Sin llamada al LLM (sin cuota).
- **D5 — Cliente**: `ClarifyResult.alternatives` en pares; `Conversation` pinta `display || command` y al pulsar envía `command` con `resolved: true` (`runInput(text, confirmed, resolved)`; `api.postTurn` y `streamTurn` con parámetro adicional con default `false`).

## Risks / Trade-offs

- [Modelo no cumple `display`] → relleno con `command` (comportamiento actual); esquema estricto y 422 como hoy.
- [Coste/latencia] → ninguno: la misma llamada, respuesta más rica; el envío resuelto ahorra la re-traducción por clic.
- [Abuso del flag `resolved`] → inocuo: saneamiento y meta-comandos aplicados; equivale a jugar con `playerLanguage` = idioma del juego.
