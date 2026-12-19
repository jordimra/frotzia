import { ProviderError } from "./openai-compatible.js";
import {
  StyleResultSchema,
  TranslationResultSchema,
  type LlmProvider,
  type StyleResult,
  type TranslationResult,
} from "./provider.js";
import { styleSystemPrompt, styleUserPrompt } from "./style-prompt.js";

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
          ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: opts.model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          format: schema,
          stream: streaming,
          options: { temperature: 0 },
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
      const streamed = await readNdjson(res, onDelta).catch(() => {
        throw new ProviderError("invalid_response", "flujo del proveedor interrumpido");
      });
      if (opts.onUsage) opts.onUsage(streamed.totalTokens);
      return parseContent(streamed.content);
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new ProviderError("invalid_response", "respuesta del proveedor no es JSON");
    }
    const content = extractMessageContent(body);
    if (content === null) {
      throw new ProviderError("invalid_response", "respuesta sin contenido");
    }
    if (opts.onUsage) opts.onUsage(totalTokensOf(body));
    return parseContent(content);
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
      const raw = await call(TRANSLATION_SCHEMA, system, user);
      const parsed = TranslationResultSchema.safeParse(raw);
      if (!parsed.success)
        throw new ProviderError("invalid_response", "traducción fuera de esquema");
      return parsed.data;
    },

    async styleTurn(raw, ctx, onToken): Promise<StyleResult> {
      const body = await call(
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

function parseContent(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    throw new ProviderError("invalid_response", "el contenido estructurado no es JSON");
  }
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
