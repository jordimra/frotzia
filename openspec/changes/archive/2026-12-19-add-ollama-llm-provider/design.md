# Design

## Context

Ver `proposal.md` — Why. La capa LLM actual (`server/src/llm/`) define `LlmProvider` con dos operaciones (`translate`, `styleTurn`), adaptador único OpenAI-compatible (`openai-compatible.ts`), `ProviderError` con códigos `timeout | http_error | network | invalid_response`, cuota por usuario (`quota.ts`) y proveedor desactivado/falso. `server/src/config.ts` valida el grupo `LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY` como todo-o-nada y `server/src/index.ts` construye el adaptador una vez por usuario con `onUsage`. `check.ts` y `startup-notices.ts` solo informan de "LLM activo/no configurado".

Restricciones: el dominio no debe conocer el proveedor; los esquemas de respuesta (`TranslationResultSchema`, `StyleResultSchema`) y el contrato de fallback RAW permanecen intactos; el servidor se despliega también con `docker compose`, donde Ollama puede estar en el host o en otra máquina de la LAN.

## Goals / Non-Goals

**Goals:**

- Un segundo `LlmProvider` nativo para Ollama que respete los mismos contratos de dominio y de errores que el adaptador OpenAI-compatible.
- Configuración que distinga proveedor y que no exija clave con Ollama.
- Aviso temprano (arranque y `npm run check`) si Ollama no responde o falta el modelo, sin bloquear el arranque.

**Non-Goals:**

- Gestión del ciclo de vida de Ollama (descargar modelos, arrancar el daemon).
- Streaming de tokens hacia el cliente en la traducción (solo la estilización ya soporta `onToken`).
- Cambios en la API HTTP, el cliente, MongoDB o el proveedor OpenAI-compatible.

## Decisions

### 1. API nativa `/api/chat` en lugar de `/v1/chat/completions`

Ollama expone un endpoint compatible con OpenAI, pero su soporte de `response_format: json_schema` + streaming + `usage` difiere entre versiones y no siempre devuelve tokens. La API nativa garantiza `format: <JSON Schema>` (structured outputs), streaming NDJSON línea a línea y `prompt_eval_count`/`eval_count` en el objeto final. Alternativa descartada: apuntar `LLM_BASE_URL` a `/v1` con clave ficticia; menos código, pero depende de la versión de Ollama y no da contabilidad fiable.

### 2. `server/src/llm/ollama-provider.ts` como módulo independiente

Se extrae a un nuevo archivo que reutiliza `ProviderError`, los tipos de `provider.ts` y, si es pequeño, un helper interno de validación con Zod. No se generaliza el adaptador OpenAI: comparten interfaz pero difieren en transporte (SSE vs NDJSON), payload (`format` vs `response_format`) y extracción de uso. Un `createOllamaProvider(opts)` con `fetchImpl` inyectable (igual que `createOpenAiCompatibleProvider`) permite tests unitarios sin red.

### 3. Normalización de URL

Regla: si `LLM_BASE_URL` termina en `/api/chat`, se usa tal cual; en otro caso se elimina la barra final y se añade `/api/chat`. Una sola función pura `ollamaChatUrl(baseUrl)` testeada aparte. Así sirve tanto `http://127.0.0.1:11434` como la URL completa.

### 4. Configuración: `LLM_PROVIDER` y clave condicional

- `LLM_PROVIDER`: enum `openai | ollama`, por defecto `openai`. Se añade a `LlmConfig` como `provider`.
- Regla de grupo en `config.ts`: con `ollama`, obligatorias `LLM_BASE_URL` y `LLM_MODEL`; `LLM_API_KEY` opcional (si está definida se ignora y no se envía cabecera). Con `openai`, siguen siendo obligatorias las tres. Si `LLM_PROVIDER` está definido sin URL/modelo, se reportan las que falten. Los hints de error mencionan la variable concreta.
- `LlmConfig.apiKey` pasa a `string | undefined` (con `exactOptionalPropertyTypes`, el campo se omite cuando no hay clave).

### 5. Transporte y errores

- `POST {url}` con `{ model, messages: [system, user], format: schema, stream: bool, options: { temperature: 0 } }` y `AbortSignal.timeout(timeoutMs)`.
- Sin streaming: `res.json()` → `message.content` → `JSON.parse` → Zod. Streaming: leer `res.body` con `TextDecoder`, separar por `\n`, ignorar líneas vacías, parsear cada JSON, emitir `message.content` no vacío a `onToken` y acumular; terminar en `done: true`; si falta `done` o el JSON de contenido no valida → `ProviderError("invalid_response")`.
- `done` final: `usage = (prompt_eval_count ?? 0) + (eval_count ?? 0)`; llamar `onUsage(usage)` en éxito. Si no hay cifras, 0.
- Mapeo de errores idéntico al adaptador actual: `TimeoutError`/`AbortError` → `timeout`; fallo de `fetch` → `network`; `!res.ok` → `http_error`; JSON/esquema inválido → `invalid_response`. Los mensajes nunca incluyen la API key (no aplica) ni el cuerpo completo de la respuesta.

### 6. Selección en `index.ts`

`llmFor(userId)` elige `createOllamaProvider` o `createOpenAiCompatibleProvider` según `llm.provider`, manteniendo `onUsage` → `quota.recordTokens`. No hay cambios en `quota.guard` / `guardStyle`.

### 7. Comprobación de disponibilidad (aviso, no bloqueo)

Función `probeOllama(baseUrl, model)` en `server/src/llm/ollama-probe.ts` (o en el mismo módulo): `GET {baseUrlRaíz}/api/tags` con timeout corto (p. ej. 2 s) y comprobación de que algún `models[].name` empieza por el modelo o coincide (`gemma4:e2b` o `gemma4:e2b:latest`). Devuelve un resultado discriminado (`ok | model_missing | unreachable`). Se invoca:

- en `checkDependencies` (solo cuando `config.llm?.provider === "ollama"`): añade a `warnings`, no a `issues` (respetando el requisito "sin impedir el arranque" y código 0 de `check`);
- en el arranque de `index.ts` mediante `startupNotices` ampliado o una llamada asíncrona antes de `listen`, registrando el aviso.

Alternativa considerada: `POST /api/show`; más lento y no distingue servidor caído de modelo ausente con una sola petición.

### 8. Documentación

`.env.example` con bloque comentado de Ollama (`LLM_PROVIDER=ollama`, `LLM_BASE_URL=http://127.0.0.1:11434`, `LLM_MODEL=gemma4:e2b`, `LLM_API_KEY=` vacía) y nota de que en docker compose `127.0.0.1` es el contenedor del servidor; para el host usar `host.docker.internal` o la IP LAN (`http://192.168.1.10:11434`). `README.md`: sección breve de configuración del LLM.

## Risks / Trade-offs

- [Versiones antiguas de Ollama sin `format` con JSON Schema] → Se documenta una versión mínima reciente de Ollama y, ante respuesta no JSON, el sistema ya cae a fallback RAW sin romper el turno.
- [Modelo pequeño (`gemma4:e2b`) con salida estructurada imperfecta o lenta] → El timeout configurable (`LLM_TIMEOUT_MS`) y la validación Zod convierten esos fallos en fallback RAW; la estilización ya tolera fallos por turno.
- [`exactOptionalPropertyTypes` y pasar de `apiKey: string` a opcional toca código existente] → Mantener una rama específica para `openai` donde `apiKey` es requerida por tipos (narrowing en `index.ts`) para no ensanchar el adaptador OpenAI.
- [Doble `//api/chat` si el usuario escribe la URL con barra final] → `ollamaChatUrl` normaliza y tiene tests de borde.
- [Aviso de disponibilidad en arranque retrasa el inicio si Ollama no responde] → Timeout corto (≤2 s) y ejecución solo con `provider === "ollama"`.

## Migration Plan

Sin migración de datos. Rollback: dejar `LLM_PROVIDER` sin definir (vuelve a `openai`) o vaciar `LLM_BASE_URL`/`LLM_MODEL` (LLM inactivo). El código del adaptador OpenAI no cambia de comportamiento.
