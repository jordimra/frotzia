# Tasks

## 1. Núcleo compartido

- [x] 1.1 Crear `server/src/llm/provider-core.ts` con `TRANSLATION_SCHEMA`, `STYLE_SCHEMA`, `httpCall`, `parseStructured` y `defineProvider` según design.md (Decisiones 1 y 3). Verificación: `npm run build --workspace server` compila sin errores.
- [x] 1.2 Mover `ProviderError` a `server/src/llm/provider.ts` y actualizar todos los imports (adaptadores y tests que lo referencien). Verificación: `grep` no queda ninguna importación de `ProviderError` desde `openai-compatible.js`; el build del servidor pasa.

## 2. Migración de adaptadores

- [x] 2.1 Migrar `createOpenAiCompatibleProvider` al núcleo: cuerpo con `response_format.json_schema` + `stream_options`, lector `readDeltas` (SSE), `extractContent`/`extractTotalTokens` y `maxTokens` opcional. Verificación: `openai-compatible.test.ts`, `openai-stream.test.ts` y `llm-provider.test.ts` pasan sin cambiar aserciones.
- [x] 2.2 Migrar `createOllamaProvider` al núcleo: cuerpo con `format` + `options.temperature`, `ollamaChatUrl`, lector `readNdjson` y `extractMessageContent`/`totalTokensOf`. Verificación: `ollama-provider.test.ts` pasa sin cambiar aserciones.
- [x] 2.3 Comprobar que códigos y mensajes de error son idénticos a los actuales (`timeout`, `network`, `http_error`, `invalid_response`, «fuera de esquema», «flujo del proveedor interrumpido»). Verificación: los tests específicos de cada código pasan y el diff no contiene cambios de mensajes.

## 3. Verificación integral

- [x] 3.1 Ejecutar `npx vitest run --root server`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate refactor-shared-llm-core --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
