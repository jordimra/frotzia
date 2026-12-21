import { type LlmProvider } from "./provider.js";
import { defineProvider, httpCall, parseStructured } from "./provider-core.js";

export interface OpenAiCompatibleOptions {
  readonly baseUrl: string;
  /** Opcional: relays OpenAI-compatible locales que no requieren autenticación. */
  readonly apiKey?: string;
  readonly model: string;
  readonly timeoutMs: number;
  /** Recibe los tokens consumidos por cada llamada correcta (para llmUsage). */
  readonly onUsage?: (totalTokens: number) => void;
  readonly fetchImpl?: typeof fetch;
  /** Tope de tokens de la respuesta (llamada mínima de prueba de conexión). */
  readonly maxTokens?: number;
}

/**
 * Adaptador de LlmProvider para cualquier API compatible con OpenAI Chat Completions
 * con salida estructurada (json_schema). Cualquier respuesta fuera de esquema es
 * ProviderError("invalid_response").
 */
export function createOpenAiCompatibleProvider(opts: OpenAiCompatibleOptions): LlmProvider {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = `${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  async function call(
    name: string,
    schema: object,
    system: string,
    user: string,
    onDelta?: (text: string) => void,
  ): Promise<unknown> {
    const streaming = onDelta !== undefined;
    const res = await httpCall({
      fetchImpl,
      url,
      apiKey: opts.apiKey,
      timeoutMs: opts.timeoutMs,
      body: {
        model: opts.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_schema", json_schema: { name, strict: true, schema } },
        temperature: 0,
        ...(opts.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
        ...(streaming ? { stream: true, stream_options: { include_usage: true } } : {}),
      },
    });
    return parseStructured(res, {
      streaming,
      readStream: readDeltas,
      extractContent,
      extractUsage: extractTotalTokens,
      onUsage: opts.onUsage,
      onDelta,
    });
  }

  return defineProvider({ call });
}

function extractContent(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const choices = (body as { choices?: unknown }).choices;
  if (!Array.isArray(choices)) return null;
  const message = (choices[0] as { message?: { content?: unknown } } | undefined)?.message;
  return typeof message?.content === "string" ? message.content : null;
}

function extractTotalTokens(body: unknown): number {
  const usage = (body as { usage?: { total_tokens?: unknown } }).usage;
  return typeof usage?.total_tokens === "number" ? usage.total_tokens : 0;
}

/**
 * Lee un flujo SSE de chat/completions: emite cada delta de contenido y acumula el texto y el
 * total de tokens (chunk final con usage, si el proveedor lo envía).
 */
async function readDeltas(
  res: Response,
  onDelta: (text: string) => void,
): Promise<{ content: string; totalTokens: number }> {
  if (!res.body) throw new Error("respuesta sin cuerpo");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let totalTokens = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") return { content, totalTokens };
      const chunk = JSON.parse(payload) as {
        choices?: Array<{ delta?: { content?: unknown } }>;
        usage?: { total_tokens?: unknown };
      };
      const delta = chunk.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta.length > 0) {
        content += delta;
        onDelta(delta);
      }
      if (typeof chunk.usage?.total_tokens === "number") totalTokens = chunk.usage.total_tokens;
    }
  }
  return { content, totalTokens };
}
