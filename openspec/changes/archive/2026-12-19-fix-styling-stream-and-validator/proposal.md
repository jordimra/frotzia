# Proposal

## Why

La estilización no llega al usuario ni por streaming ni validada, por tres defectos confirmados en el servidor:

1. **`LlmQuota.guardStyle` descarta el callback `onToken`**: el wrapper que aplica la cuota se firma `(raw, ctx)` y llama al proveedor envuelto con solo dos argumentos, pese a que el styler pasa `onToken` como tercero (TypeScript lo acepta porque la interfaz lo declara opcional). El proveedor se invoca siempre **sin streaming**: cero tokens al stream de introducción y al SSE de turnos; la intro reproduce la salida cruda en el idioma del juego y el usuario no ve español por ninguna parte.
2. **Los deltas serían JSON crudo**: aun reenviando `onToken`, los proveedores devuelven la salida estructurada (`json_schema`/`format`) y sus deltas son el documento `{"text": ...`, no prosa. El spec `chat-interface` promete «la salida estilizada en streaming... como texto provisional».
3. **Falso positivo del validador de hechos**: reproducido contra un relay OpenAI-compatible real, la estilización devuelve un español perfecto pero el validador la rechaza con `direction_mismatch`: la tabla de direcciones solo reconoce «abajo», no la forma flexionada «baja» («down a gully» → «baja por una zanja») → `validation_failed` → aviso RAW.

## What Changes

- `guardStyle` reenvía `onToken` al proveedor envuelto (firmando el wrapper como `LlmProvider.styleTurn`); afecta a intro y turnos, y a los dos proveedores (OpenAI-compatible y Ollama).
- El styler, cuando se pide streaming, envuelve `onToken` con un extractor incremental determinista del campo `text` del JSON estructurado: el texto provisional es la prosa estilizada decodificada, no el JSON. Si el proveedor no emite el campo `text`, no se emite ningún token (se conserva el fallback de replay en trozos).
- La tabla de direcciones del validador de hechos incorpora las formas flexionadas habituales en español («baja» → DOWN, «sube» → UP), manteniéndolo determinista.
- Sin cambios de API ni de contratos de servidor.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: «Streaming opcional de la salida» concreta que, con salida estructurada, el texto provisional MUST contener la prosa del campo de texto estilizado, no el JSON crudo (escenario nuevo).
- `output-styling`: «Validador de hechos» aclara que la conservación de números y direcciones se evalúa con tablas deterministas por idioma que reconocen las formas flexionadas habituales; escenarios nuevos: dirección correctamente flexionada se supera, dirección alterada sigue fallando.

## Impact

- `server/src/llm/quota.ts` (reenvío de `onToken` en `guardStyle`).
- `server/src/style/`: nuevo módulo extractor de deltas + cableado en `styler.ts`; tabla de direcciones en `fact-validator.ts`.
- Tests: `llm-quota`, styler, extractor y `fact-validator` en `server/test/`.
- `docs/api.md` no requiere cambios: ya describe `token` como texto provisional de la estilización.
