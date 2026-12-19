# Tasks

## 1. Servidor: los tokens de estilización llegan al consumidor

- [x] 1.1 `server/src/llm/quota.ts`: `guardStyle` firma `(raw, ctx, onToken)` como `LlmProvider.styleTurn` y reenvía `onToken` al proveedor envuelto; la cuota se aplica igual (adquisición antes, registro en `finally`).
- [x] 1.2 Test en `server/test/llm-quota.test.ts`: con un proveedor falso que emite fragmentos vía `onToken`, el consumidor del guard los recibe en orden (el wrapper no los descarta).
- [x] 1.3 Nuevo módulo `server/src/style/stream-extractor.ts`: extractor incremental determinista del campo `text` del JSON estructurado (localiza la clave en cualquier posición, decodifica escapes `\n`, `\"`, `\\`, `\uXXXX`, retiene secuencias de escape partidas entre deltas, emite solo prosa recién completa y deja de emitirla al cerrarse la cadena; sin campo `text` no emite nada).
- [x] 1.4 Tests del extractor (`server/test/stream-extractor.test.ts`): prosa con escapes, deltas partidos a mitad de secuencia de escape, `mappings` antes y después de `text`, JSON malformado o sin `text` (cero tokens), salida vacía.
- [x] 1.5 `server/src/style/styler.ts`: `styleRawOutput` envuelve `opts.onToken` con el extractor antes de pasarlo a `provider.styleTurn` (solo cuando `onToken` está definido).
- [x] 1.6 Test en `server/test/styler.test.ts`: proveedor falso que streamea deltas JSON → `onToken` recibe solo la prosa decodificada del campo `text`, sin fragmentos de JSON; con `onToken` ausente no se streamea (comportamiento actual).

## 2. Servidor: validador de hechos sin falsos positivos de direcciones

- [x] 2.1 `server/src/style/fact-validator.ts`: añadir a `DIRECTIONS.es` «baja» → DOWN y «sube» → UP (design.md, D4).
- [x] 2.2 Tests en `server/test/fact-validator.test.ts`: `down a gully` → «baja por una zanja» se supera; `north` → «sur» sigue fallando con `direction_mismatch`; el resto de la suite existente no cambia.

## 3. Verificación

- [x] 3.1 `npm run lint`, `npm run format:check` y `npm test` verdes (servidor y cliente).
- [x] 3.2 `openspec validate fix-styling-stream-and-validator --strict` en verde.
