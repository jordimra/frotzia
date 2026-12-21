# Proposal

## Why

`server/src/llm/openai-compatible.ts` (237 líneas) y `server/src/llm/ollama-provider.ts` (232) duplican ~150-180 de sus 469 líneas: `TRANSLATION_SCHEMA` y `STYLE_SCHEMA` son literales idénticos (`openai-compatible.ts:38-83` vs `ollama-provider.ts:23-68`), el esqueleto `call()` repite fetch + `AbortSignal.timeout` + traducción de errores + parseo del contenido estructurado (`94-166` vs `84-143`) y los wrappers `translate()`/`styleTurn()` son idénticos salvo el esquema (`168-196` vs `145-171`). Además `ollama-provider.ts:1` importa `ProviderError` de `openai-compatible.js`: la dirección de dependencia está invertida. Cualquier cambio de esquema o de manejo de errores exige dos ediciones sincronizadas con riesgo de divergencia silenciosa.

## What Changes

- Crear `server/src/llm/provider-core.ts` con el núcleo compartido: esquemas JSON de traducción y estilización, `call()` genérico (fetch con timeout, `TimeoutError`/`AbortError` → `ProviderError("timeout")`, fallo de red → `"network"`, `!res.ok` → `"http_error"`, parseo del contenido estructurado → `"invalid_response"`) y wrappers `translate()`/`styleTurn()` con validación `TranslationResultSchema`/`StyleResultSchema`.
- Mover `ProviderError` a `server/src/llm/provider.ts` (que ya define la interfaz `LlmProvider`); ambos adaptadores importan de ahí.
- Cada adaptador conserva solo lo propio del proveedor: URL y cuerpo de la petición (`response_format.json_schema` + `stream_options` vs `format` + `options`), lector de stream (SSE `data:`/`[DONE]` vs NDJSON `done:true`) y extracción de contenido/tokens.
- Sin cambio de comportamiento: mismos códigos de error, mismos mensajes, mismos payloads. Los tests existentes (`openai-compatible.test.ts`, `ollama-provider.test.ts`, `llm-provider.test.ts`, `create-provider.test.ts`, `openai-stream.test.ts`) deben pasar sin cambios funcionales.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: refactor puro. Los requisitos de `llm-provider` se mantienen; el cambio declara `skip_specs: true`.)

## Impact

- **Servidor**: `server/src/llm/` — nuevo `provider-core.ts`; modificaciones en `openai-compatible.ts`, `ollama-provider.ts` y `provider.ts`.
- **Tests**: los de adaptadores solo si importan `ProviderError` desde `openai-compatible.js`.
- Sin cambios en la API HTTP, el esquema de MongoDB ni dependencias. Sin impacto en el cliente.
