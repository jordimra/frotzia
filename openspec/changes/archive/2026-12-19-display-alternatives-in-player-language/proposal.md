# Proposal

## Why

Las opciones de desambiguación salen en el idioma del juego: la traducción devuelve `alternatives` como comandos en `gameLanguage`, la interfaz las pinta tal cual y, al pulsarlas, se reenvían como entrada nueva (que se re-traduce). En una partida con `playerLanguage` `es` y juego `en`, quien escribe `mirar arroyo` ve botones en inglés («examine stream», «look at creek»…) y tiene que adivinar qué comando inglés expresa su intención. El texto sí se traduce antes de dfrotz (las candidatas en inglés son la prueba): el resultado se marcó ambiguo y la desambiguación bloquea el envío por diseño, así que nada llegó a dfrotz. La brecha es el idioma de las opciones y el reenvío re-traducido.

## What Changes

- Servidor: el esquema de traducción y el prompt (openai-compatible y ollama) piden `alternatives` como pares `{ command, display }`: `command` en el idioma del juego (lo que se envía a dfrotz) y `display` en el idioma del jugador (lo que se muestra); el prompt pasa a indicar además el idioma del jugador. `resolveInput` devuelve la desambiguación con pares (si `display` viene vacío, se usa `command`).
- Servidor: la ruta de turnos acepta `resolved: true` — entrada que ya es un comando en el idioma del juego (una elección de desambiguación): se sanea y se envía directa a dfrotz sin re-traducir (meta-comandos y saneamiento siguen aplicándose; sin llamada al LLM).
- Cliente: `ClarifyResult.alternatives` pasa a ser pares; los botones muestran `display` y al pulsar envían `command` con `resolved: true`.
- Delta de specs: «Traducción estructurada» y «Desambiguación» (MODIFIED) en `input-translation`; «Envío de entradas» (MODIFIED) en `chat-interface`.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `input-translation`: alternativas en pares `{ command, display }` con `display` en el idioma del jugador; la alternativa elegida se envía directa como comando, sin re-traducción.
- `chat-interface`: las opciones de desambiguación se muestran en el idioma de escritura.

## Impact

- `server/src/llm/provider.ts` (`TranslationResultSchema`), `llm/openai-compatible.ts` y `llm/ollama-provider.ts` (esquema estricto + prompt con el idioma del jugador), `lang/resolve-input.ts` (clarify con pares), `web/game-routes.ts` (`resolved` en `turnBody` y en `handleInput`).
- `client/src/api.ts` (`ClarifyResult`, `postTurn`, `streamTurn`), `client/src/components/Conversation.tsx` (pintado de `display` y envío de `command` con `resolved`).
- Tests: `resolve-input.test.ts`, `game-routes.integration.test.ts`, adaptadores (`openai-compatible.test.ts`, `ollama-provider.test.ts`, `llm-provider.test.ts`) y fixtures con `alternatives` (`llm-quota`, `create-provider`, `runtime-settings`, `settings-routes`), `Conversation.test.tsx`, `api.test.ts`.
- Sin dependencias nuevas ni claves i18n (la etiqueta `alternatives` ya existe).
