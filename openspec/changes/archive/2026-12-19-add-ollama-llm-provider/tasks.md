# Tasks

## 1. Configuración del proveedor

- [x] 1.1 Añadir `LLM_PROVIDER` (`openai | ollama`, por defecto `openai`) al esquema de `server/src/config.ts`, exponerlo en `LlmConfig.provider` y hacer `apiKey` opcional cuando el proveedor es `ollama`; verificar con tests en `server/test/config.test.ts` (valor ausente → `openai`; `ollama` sin clave válido; `ollama` con solo URL → error que nombra `LLM_MODEL`; valor desconocido → error que nombra `LLM_PROVIDER`; `openai` sin clave sigue siendo inválido).
- [x] 1.2 Actualizar los hints de `config.ts` para las variables `LLM_*` y añadir el bloque de Ollama a `.env.example` (con `LLM_BASE_URL=http://127.0.0.1:11434`, `LLM_MODEL=gemma4:e2b`, `LLM_API_KEY=` vacía y nota sobre `127.0.0.1` dentro de docker compose); verificar con `npm run check` contra `.env.example` y con los tests de config.

## 2. Proveedor Ollama nativo

- [x] 2.1 Crear `server/src/llm/ollama-provider.ts` con `ollamaChatUrl(baseUrl)` y `createOllamaProvider(opts)` implementando `LlmProvider.translate` sobre `POST /api/chat` con `format` JSON Schema y validación Zod; verificar con tests unitarios en `server/test/ollama-provider.test.ts` usando `fetchImpl` falso (URL raíz y URL `/api/chat` sin duplicar sufijo, ausencia de cabecera `authorization`, traducción válida, contenido no JSON y fuera de esquema → `ProviderError("invalid_response")`).
- [x] 2.2 Implementar `styleTurn` con streaming NDJSON: emitir cada delta de `message.content` a `onToken`, acumular, cerrar en `done: true` y fallar con `invalid_response` si el flujo se trunca o no valida; verificar con tests que comprueban el orden de los tokens, el resultado final parseado y el flujo truncado.
- [x] 2.3 Contabilizar uso (`prompt_eval_count + eval_count`, 0 si faltan) y mapear errores `timeout`, `network`, `http_error` (p. ej. 404 por modelo ausente) y `invalid_response`; verificar con tests que cubren cada código y que `onUsage` recibe la suma esperada.
- [x] 2.4 Elegir el adaptador en `server/src/index.ts` según `config.llm.provider` manteniendo `onUsage` → `quota.recordTokens`; verificar con un test que la creación del proveedor para cada valor de `provider` (extraer la función de construcción a un módulo o helper testeable si hace falta) y con `npm test`.

## 3. Aviso de disponibilidad de Ollama

- [x] 3.1 Implementar la sonda de disponibilidad contra `/api/tags` con timeout corto y resultado `ok | model_missing | unreachable` (comparando `model` con o sin sufijo `:latest`); verificar con tests unitarios de los tres resultados y del timeout.
- [x] 3.2 Integrar la sonda en `server/src/check.ts` (solo con `provider === "ollama"`, como aviso —no como incidencia— y sin cambiar el código de salida) y en el arranque (`server/src/startup-notices.ts` / `server/src/index.ts`) con mensajes que indiquen problema y corrección; verificar con tests en `server/test/startup-checks.test.ts` (o nuevos) y mostrando el aviso en `npm run check` con Ollama apagado.

## 4. Documentación

- [x] 4.1 Documentar en `README.md` cómo activar el LLM con Ollama (`LLM_PROVIDER=ollama`, URL local o LAN `http://192.168.1.10:11434`, `LLM_MODEL=gemma4:e2b`, clave vacía) y el comportamiento sin LLM; verificar leyendo la sección y ejecutando los comandos documentados.

## 5. Verificación de integración

- [x] 5.1 Con Ollama local arrancado con `gemma4:e2b`, ejecutar `npm run check` (sin avisos de disponibilidad), `npm test`, `npm run lint` y probar un turno manual en la app con traducción y estilización activas comprobando que la salida estilizada aparece y que el glosario se cumple.

## Workflow follow-up

- Archivar el cambio tras revisar los artefactos y completar el plan.
- Validar con `openspec validate add-ollama-llm-provider --strict`.
