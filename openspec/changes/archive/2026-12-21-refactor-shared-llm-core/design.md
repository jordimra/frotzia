# Design

## Context

Ver proposal.md — Why. Coexisten dos adaptadores de `LlmProvider` (`createOpenAiCompatibleProvider`, `createOllamaProvider`) creados por `create-provider.ts` a partir de los ajustes efectivos del usuario. `provider.ts` define la interfaz `LlmProvider`, `TranslationResultSchema`, `StyleResultSchema`, `StyleResult` y `TranslationResult`. `ProviderError` (códigos `timeout`, `network`, `http_error`, `invalid_response`) vive hoy en `openai-compatible.ts`. Los prompts compartidos (`translation-prompt.ts`, `style-prompt.ts`) ya los importan ambos adaptadores. Los tests inyectan `fetchImpl` en ambos proveedores.

## Goals / Non-Goals

**Goals:**

- Una única fuente de verdad para: esquemas JSON, semántica de errores de la llamada al proveedor, parseo del contenido estructurado y wrappers `translate`/`styleTurn`.
- Dirección de dependencia correcta: los adaptadores dependen del núcleo, no entre ellos.

**Non-Goals:**

- No añadir proveedores nuevos, ni cambiar payloads, cuotas ni caché (`quota.ts`, `create-provider.ts` quedan intactos).
- No unificar los lectores de stream: el protocolo SSE (`data:` + `[DONE]`) y el NDJSON (`done:true`) son genuinamente distintos; cada adaptador conserva el suyo.

## Decisions

1. **Módulo nuevo `llm/provider-core.ts`** (no ampliar `provider.ts`): `provider.ts` queda como contrato puro de interfaz/esquemas Zod; el núcleo guarda la implementación. Alternativa considerada: volcar todo en `provider.ts` — rechazada para no mezclar contrato e implementación. Contenido:
   - `TRANSLATION_SCHEMA` y `STYLE_SCHEMA` (copia única; hoy idénticas en ambos ficheros).
   - `httpCall({ fetchImpl, url, apiKey, timeoutMs, body })`: fetch con `AbortSignal.timeout` y traducción de errores (`TimeoutError`/`AbortError` → `ProviderError("timeout")`; otras excepciones → `"network"`; `!res.ok` → `"http_error"` con status). Devuelve el `Response`.
   - `parseStructured(res, { streaming, readStream, extractContent, extractUsage, onUsage })`: centraliza `"respuesta del proveedor no es JSON"`, `"respuesta sin contenido"`, `"el contenido estructurado no es JSON"`, `"flujo del proveedor interrumpido"` y la llamada a `onUsage` (hoy repetidas con los mismos mensajes en los dos adaptadores).
   - `defineProvider({ call })`: wrappers `translate`/`styleTurn` con los prompts existentes y validación `TranslationResultSchema`/`StyleResultSchema` (`"traducción fuera de esquema"` / `"estilización fuera de esquema"`).
2. **`ProviderError` se move a `provider.ts`** y todos los imports (adaptadores y tests) se actualizan. Alternativa considerada: re-export shim desde `openai-compatible.ts` — rechazada como indirección innecesaria en un monorepo interno sin consumidores externos.
3. **Parámetros del adaptador**: cada proveedor aporta `buildBody(streaming)` (objeto JSON de la petición), `readStream`, `extractContent` y `extractUsage`. OpenAI conserva `name` dentro de `json_schema` y `maxTokens` (prueba de conexión); Ollama conserva `format` + `options.temperature` y la construcción de URL `ollamaChatUrl`.
4. **Mensajes idénticos por diseño**: hoy ambos adaptadores emiten las mismas cadenas; el núcleo las centraliza y elimina la posibilidad de divergencia. No se redacta ningún mensaje en este cambio.

## Risks / Trade-offs

- [El refactor toca rutas de error cubiertas por tests con `fetchImpl` inyectado] → Mitigación: ejecutar `openai-compatible.test.ts`, `ollama-provider.test.ts`, `openai-stream.test.ts` y `llm-provider.test.ts` antes y después; no cambiar aserciones.
- [Un núcleo sobreparametrizado se vuelve un «mini-framework» menos legible que la duplicación] → Mitigación: cuatro funciones con firmas planas, sin objetos de opciones anidados de más de un nivel.
- [`maxTokens` solo aplica a OpenAI] → Se mantiene como campo opcional del cuerpo que construye el adaptador, nunca del núcleo.

## Migration Plan

Paso único desplegable (refactor interno): `npm test`, `npm run lint`, `npm run build`. Rollback: revert del commit. Sin impacto en datos ni en API.
