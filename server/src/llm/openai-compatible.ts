import {
  StyleResultSchema,
  TranslationResultSchema,
  type LlmProvider,
  type StyleResult,
  type TranslationResult,
} from "./provider.js";
import { styleSystemPrompt, styleUserPrompt } from "./style-prompt.js";

export type ProviderErrorCode = "timeout" | "http_error" | "network" | "invalid_response";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  /** Status HTTP cuando `code` es `"http_error"` (diagnóstico en la prueba de conexión). */
  readonly status?: number;
  constructor(code: ProviderErrorCode, message: string, status?: number) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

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

const TRANSLATION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["command", "sourceLanguage", "confidence", "ambiguous", "alternatives"],
  properties: {
    command: { type: "string" },
    sourceLanguage: { type: "string" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    ambiguous: { type: "boolean" },
    alternatives: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["command", "display"],
        properties: {
          command: { type: "string" },
          display: { type: "string" },
        },
      },
    },
  },
};

const STYLE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["text", "mappings"],
  properties: {
    text: { type: "string" },
    mappings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["source", "target", "category", "forms"],
        properties: {
          source: { type: "string" },
          target: { type: "string" },
          category: { type: "string", enum: ["object", "character", "location", "state"] },
          forms: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
};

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
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          // Sin clave no se envía cabecera Authorization (relay local sin autenticación).
          ...(opts.apiKey !== undefined ? { authorization: `Bearer ${opts.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: opts.model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          response_format: { type: "json_schema", json_schema: { name, strict: true, schema } },
          temperature: 0,
          ...(opts.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
          ...(streaming ? { stream: true, stream_options: { include_usage: true } } : {}),
        }),
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new ProviderError("timeout", `el proveedor no respondió en ${opts.timeoutMs} ms`);
      }
      throw new ProviderError("network", "fallo de red al contactar con el proveedor");
    }
    if (!res.ok) {
      throw new ProviderError(
        "http_error",
        `el proveedor respondió HTTP ${res.status}`,
        res.status,
      );
    }
    if (streaming) {
      const streamed = await readDeltas(res, onDelta).catch(() => {
        throw new ProviderError("invalid_response", "flujo del proveedor interrumpido");
      });
      if (opts.onUsage) opts.onUsage(streamed.totalTokens);
      try {
        return JSON.parse(streamed.content) as unknown;
      } catch {
        throw new ProviderError("invalid_response", "el contenido estructurado no es JSON");
      }
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new ProviderError("invalid_response", "respuesta del proveedor no es JSON");
    }
    const content = extractContent(body);
    if (content === null) {
      throw new ProviderError("invalid_response", "respuesta sin contenido");
    }
    if (opts.onUsage) {
      opts.onUsage(extractTotalTokens(body));
    }
    try {
      return JSON.parse(content) as unknown;
    } catch {
      throw new ProviderError("invalid_response", "el contenido estructurado no es JSON");
    }
  }

  return {
    async translate(input, ctx): Promise<TranslationResult> {
      const displayLanguage =
        ctx.playerLanguage === "auto" ? "el detectado en la entrada" : ctx.playerLanguage;
      const system =
        `Traduce el comando del jugador al idioma del parser del juego (${ctx.gameLanguage}). ` +
        `Devuelve command en ese idioma, el sourceLanguage ISO 639-1 de la entrada y una confidence de 0 a 1. ` +
        `Marca ambiguous solo si hay dos o más interpretaciones genuinamente distintas: distinto objeto o acción ` +
        `del parser según el contexto reciente del juego. Los sinónimos o paráfrasis de la misma intención no ` +
        `son desambiguación: si existe un único comando razonable, ambiguous es false. ` +
        `alternatives incluye solo comandos del juego semánticamente distintos entre sí y de command, nunca la ` +
        `entrada del jugador ni una paráfrasis de ella, con los nombres que el contexto del juego sugiere para ` +
        `el parser. Cada alternativa es un par { command, display }: command en el idioma del juego y ` +
        `display en el idioma del jugador (${displayLanguage}).`;
      const user = `Entrada: ${input}\nContexto reciente del juego:\n${ctx.recentOutput}`;
      const raw = await call("translation", TRANSLATION_SCHEMA, system, user);
      const parsed = TranslationResultSchema.safeParse(raw);
      if (!parsed.success)
        throw new ProviderError("invalid_response", "traducción fuera de esquema");
      return parsed.data;
    },

    async styleTurn(raw, ctx, onToken): Promise<StyleResult> {
      const body = await call(
        "styled_turn",
        STYLE_SCHEMA,
        styleSystemPrompt(ctx),
        styleUserPrompt(raw, ctx.glossary),
        onToken,
      );

      const parsed = StyleResultSchema.safeParse(body);
      if (!parsed.success)
        throw new ProviderError("invalid_response", "estilización fuera de esquema");
      return parsed.data;
    },
  };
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
