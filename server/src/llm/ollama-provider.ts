import { type LlmProvider } from "./provider.js";
import { defineProvider, httpCall, parseStructured } from "./provider-core.js";

export interface OllamaProviderOptions {
  readonly baseUrl: string;
  readonly model: string;
  /** Opcional: Ollama no la necesita; si existe se envía como Bearer. */
  readonly apiKey?: string;
  readonly timeoutMs: number;
  /** Recibe los tokens consumidos por cada llamada correcta (para llmUsage). */
  readonly onUsage?: (totalTokens: number) => void;
  readonly fetchImpl?: typeof fetch;
}

/** URL del endpoint nativo `/api/chat` a partir de la raíz del servidor o de la URL completa. */
export function ollamaChatUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  return trimmed.endsWith("/api/chat") ? trimmed : `${trimmed}/api/chat`;
}

/**
 * Adaptador de LlmProvider para la API nativa de Ollama (`/api/chat`): salida estructurada con
 * `format` (JSON Schema), streaming NDJSON y tokens en `prompt_eval_count` + `eval_count`.
 */
export function createOllamaProvider(opts: OllamaProviderOptions): LlmProvider {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = ollamaChatUrl(opts.baseUrl);

  async function call(
    _name: string,
    schema: object,
    system: string,
    user: string,
    onDelta?: (text: string) => void,
  ): Promise<unknown> {
    const streaming = onDelta !== undefined;
    const res = await httpCall({
      fetchImpl,
      url,
      // Comportamiento histórico del adaptador: una clave vacía no envía cabecera.
      apiKey: opts.apiKey || undefined,
      timeoutMs: opts.timeoutMs,
      body: {
        model: opts.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        format: schema,
        stream: streaming,
        options: { temperature: 0 },
      },
    });
    return parseStructured(res, {
      streaming,
      readStream: readNdjson,
      extractContent: extractMessageContent,
      extractUsage: totalTokensOf,
      onUsage: opts.onUsage,
      onDelta,
    });
  }

  return defineProvider({ call });
}

function extractMessageContent(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const message = (body as { message?: { content?: unknown } }).message;
  return typeof message?.content === "string" ? message.content : null;
}

function totalTokensOf(body: unknown): number {
  if (typeof body !== "object" || body === null) return 0;
  const o = body as { prompt_eval_count?: unknown; eval_count?: unknown };
  const prompt = typeof o.prompt_eval_count === "number" ? o.prompt_eval_count : 0;
  const evalCount = typeof o.eval_count === "number" ? o.eval_count : 0;
  return prompt + evalCount;
}

/**
 * Lee un flujo NDJSON de `/api/chat`: emite cada delta de `message.content`, acumula el texto y
 * exige el objeto final `done: true`; sin él el flujo se considera truncado.
 */
async function readNdjson(
  res: Response,
  onDelta: (text: string) => void,
): Promise<{ content: string; totalTokens: number }> {
  if (!res.body) throw new Error("respuesta sin cuerpo");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let totalTokens = 0;
  let sawDone = false;

  const handleLine = (rawLine: string): void => {
    const line = rawLine.trim();
    if (line.length === 0) return;
    const chunk = JSON.parse(line) as {
      message?: { content?: unknown };
      done?: unknown;
      prompt_eval_count?: unknown;
      eval_count?: unknown;
    };
    const delta = chunk.message?.content;
    if (typeof delta === "string" && delta.length > 0) {
      content += delta;
      onDelta(delta);
    }
    if (chunk.done === true) {
      sawDone = true;
      totalTokens = totalTokensOf(chunk);
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      handleLine(line);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim().length > 0) handleLine(buffer);
  if (!sawDone) throw new Error("flujo sin marcador done");
  return { content, totalTokens };
}
