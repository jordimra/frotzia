# Proposal

## Why

La capa LLM de frotzia solo habla con APIs compatibles con OpenAI que exigen clave, `json_schema` estricto y `stream_options.include_usage`. El despliegue real usa un Ollama local (`127.0.0.1:11434`, modelo `gemma4:e2b`) que no necesita clave y cuya API nativa (`/api/chat`) ofrece salida estructurada (`format`) y streaming con una semántica distinta. Sin un proveedor Ollama nativo no se puede activar la traducción de entrada ni la estilización de salida contra el modelo local.

## What Changes

- Nuevo proveedor `createOllamaProvider` que implementa `LlmProvider` sobre la API nativa de Ollama (`/api/chat`): `format` con JSON Schema para traducción y estilización, streaming NDJSON con `onToken`, conteo de tokens (`prompt_eval_count` + `eval_count`), timeout por petición y errores tipificados (`timeout`, `http_error`, `network`, `invalid_response`).
- Nueva variable `LLM_PROVIDER` (`openai` por defecto, `ollama`) y `LLM_API_KEY` pasa a ser opcional cuando el proveedor es `ollama` (Ollama no usa clave). `LLM_BASE_URL` acepta la raíz de Ollama (`http://127.0.0.1:11434`) y el adaptador añade `/api/chat`, o bien la URL completa terminada en `/api/chat`.
- Comprobación opcional de conectividad y modelo en `npm run check` y aviso de arranque: si `LLM_PROVIDER=ollama`, se consulta `/api/models` (o `/api/tags`) para confirmar que el servidor responde y el modelo está descargado; un fallo se reporta como aviso (no impide arrancar) y se registra en `startup-notices`.
- `.env.example`, `docs/api.md` (si aplica) y `README.md` documentan la configuración con Ollama y el valor de ejemplo `gemma4:e2b`.
- Sin cambios en los contratos de dominio: `LlmProvider`, esquemas `TranslationResultSchema`/`StyleResultSchema`, validador de hechos, cuota y fallback a salida RAW se mantienen. El proveedor OpenAI-compatible sigue disponible sin cambios de comportamiento.

## Capabilities

### New Capabilities

- `llm-provider`: selección y configuración del proveedor LLM (OpenAI-compatible u Ollama nativo), generación estructurada, streaming de tokens, límites de tiempo/errores tipificados y comprobación de disponibilidad del modelo local.

### Modified Capabilities

- `runtime-config`: la regla de "LLM opcional" cambia: `LLM_API_KEY` deja de ser obligatoria cuando `LLM_PROVIDER=ollama`; se añade `LLM_PROVIDER` con validación de valores y la comprobación de dependencias incluye, como aviso, el estado del servidor Ollama y del modelo configurado.

## Impact

- `server/src/llm/`: nuevo `ollama-provider.ts` (y tests unitarios con `fetchImpl` falso), posible extracción de helpers comunes de SSE/JSON con `openai-compatible.ts`.
- `server/src/config.ts` y `server/test/config.test.ts`: `LLM_PROVIDER`, `LLM_API_KEY` condicional.
- `server/src/index.ts`: selección de proveedor según `config.llm.provider`.
- `server/src/check.ts`, `server/src/startup-notices.ts` y sus tests: aviso de disponibilidad de Ollama/modelo.
- `.env.example`, `README.md`, `docs/api.md` (documentación de configuración).
- Sin cambios en cliente, API HTTP pública ni esquema de MongoDB.
