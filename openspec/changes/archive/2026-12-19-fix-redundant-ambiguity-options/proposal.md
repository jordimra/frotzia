# Proposal

## Why

En una partida de Adventure (juego `en`) con `playerLanguage` `es`, la entrada `mirar arroyo` devuelve una desambiguación de cinco opciones: «mirar arroyo», «examinar arroyo», «mirar arroyo (forma abreviada)», «mirar arroyo (creek)» y «mirar arroyo (brook)». La primera es la propia entrada del jugador y las demás son paráfrasis o variaciones de sinónimos de la misma intención: el modelo fragmenta stream/creek/brook en «interpretaciones» distintas cuando en el contexto del juego («A small stream flows from the building») hay un único comando razonable. El prompt actual solo pide «alternatives con las candidatas» y «ambiguous si hay más de una interpretación razonable», sin exigir que sean genuinamente distintas ni prohibir reproducir la entrada. Además, `resolveInput` reenvía las candidatas tal cual: sin deduplicar, sin comparar con el comando principal ni con la entrada. Y hay un callejón sin salida latente: un `ambiguous` con candidatas vacías produce un `clarify` sin opciones — el cliente no pinta nada y no se crea turno.

## What Changes

- Servidor: el prompt de traducción (openai-compatible y ollama) exige que `ambiguous` solo se marque cuando haya dos o más interpretaciones genuinamente distintas — distinto objeto o acción del parser según el contexto reciente del juego; los sinónimos o paráfrasis de la misma intención no cuentan — y que `alternatives` traiga comandos semánticamente distintos entre sí y de `command`, sin reproducir la entrada ni paráfrasis de ella.
- Servidor: `resolveInput` filtra deterministamente las candidatas: normaliza el comando (espacios y mayúsculas), descarta las iguales al comando principal o a la entrada saneada y deduplica; si tras el filtrado quedan menos de dos candidatas distintas, no hay desambiguación posible y se envía el comando principal (esto cubre también el caso `ambiguous` con candidatas vacías o todo redundante).
- Delta de specs: «Desambiguación» (MODIFIED) en `input-translation`.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `input-translation`: las candidatas de desambiguación son genuinamente distintas; las redundantes se filtran y, si quedan menos de dos, se envía el comando principal en lugar de pedir desambiguación.

## Impact

- `server/src/llm/openai-compatible.ts` y `llm/ollama-provider.ts` (texto del prompt de traducción, idéntico en ambos).
- `server/src/lang/resolve-input.ts` (filtrado y colapso en la rama de desambiguación).
- Tests: `resolve-input.test.ts` (descarte de duplicados y ecos, colapso a menos de dos, `ambiguous` con candidatas vacías) y `game-routes.integration.test.ts` (cuerpo `clarify` filtrado; colapso sin `clarify`).
- Sin cambios de cliente ni de esquema: `ClarifyResult` y los botones ya pintan `display` y envían `command` con `resolved: true`.
