import {
  ProviderError,
  StyleResultSchema,
  TranslationResultSchema,
  type LlmProvider,
  type StyleResult,
  type TranslationResult,
} from "./provider.js";
import { styleSystemPrompt, styleUserPrompt } from "./style-prompt.js";
import { translationSystemPrompt, translationUserPrompt } from "./translation-prompt.js";

/**
 * Núcleo compartido de los adaptadores de `LlmProvider`: esquemas JSON de las dos llamadas,
 * llamada HTTP con timeout y traducción de errores, parseo del contenido estructurado y
 * wrappers `translate`/`styleTurn`. Cada adaptador aporta solo lo propio del proveedor (URL y
 * cuerpo de la petición, lector de stream y extracción de contenido/tokens).
 */

/** Esquema JSON de la traducción de entrada (json_schema de OpenAI / format de Ollama). */
export const TRANSLATION_SCHEMA = {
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

/** Esquema JSON de la estilización de un turno. */
export const STYLE_SCHEMA = {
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

/** Parámetros de la llamada HTTP al proveedor. */
export interface HttpCallParams {
  readonly fetchImpl: typeof fetch;
  readonly url: string;
  /** `| undefined` explícito: los adaptadores pasan la opción tal cual (exactOptionalPropertyTypes). */
  readonly apiKey?: string | undefined;
  readonly timeoutMs: number;
  /** Cuerpo JSON de la petición, ya construido por el adaptador. */
  readonly body: object;
}

/**
 * POST al proveedor con timeout y traducción de errores: `TimeoutError`/`AbortError` →
 * `timeout`, otras excepciones → `network`, `!res.ok` → `http_error` (con status). Devuelve la
 * respuesta cuando la llamada es correcta.
 */
export async function httpCall(params: HttpCallParams): Promise<Response> {
  const { fetchImpl, url, apiKey, timeoutMs, body } = params;
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        // Sin clave no se envía cabecera Authorization (relay local sin autenticación).
        ...(apiKey !== undefined ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new ProviderError("timeout", `el proveedor no respondió en ${timeoutMs} ms`);
    }
    throw new ProviderError("network", "fallo de red al contactar con el proveedor");
  }
  if (!res.ok) {
    throw new ProviderError("http_error", `el proveedor respondió HTTP ${res.status}`, res.status);
  }
  return res;
}

/** Parámetros del parseo del contenido estructurado de la respuesta. */
export interface StructuredParseParams {
  readonly streaming: boolean;
  /** Lector de stream propio del proveedor (SSE `data:`/`[DONE]` o NDJSON `done:true`). */
  readonly readStream: (
    res: Response,
    onDelta: (text: string) => void,
  ) => Promise<{ content: string; totalTokens: number }>;
  readonly extractContent: (body: unknown) => string | null;
  readonly extractUsage: (body: unknown) => number;
  /** `| undefined` explícito: los adaptadores pasan las opciones tal cual (exactOptionalPropertyTypes). */
  readonly onUsage?: ((totalTokens: number) => void) | undefined;
  readonly onDelta?: ((text: string) => void) | undefined;
}

/**
 * Parsea la respuesta del proveedor: en streaming consume el stream (interrupción →
 * `invalid_response`), informa los tokens y parsea el texto acumulado; en caso contrario parsea
 * el cuerpo JSON, extrae el contenido (ausente → `invalid_response`), informa los tokens y lo
 * parsea. El contenido devuelto es el JSON estructurado crudo (lo valida el wrapper).
 */
export async function parseStructured(
  res: Response,
  params: StructuredParseParams,
): Promise<unknown> {
  const { streaming, readStream, extractContent, extractUsage, onUsage, onDelta } = params;
  if (streaming) {
    // El contrato del adaptador garantiza onDelta definido cuando streaming es true.
    const streamed = await readStream(res, onDelta!).catch(() => {
      throw new ProviderError("invalid_response", "flujo del proveedor interrumpido");
    });
    if (onUsage) onUsage(streamed.totalTokens);
    return parseContent(streamed.content);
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
  if (onUsage) onUsage(extractUsage(body));
  return parseContent(content);
}

function parseContent(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    throw new ProviderError("invalid_response", "el contenido estructurado no es JSON");
  }
}

/** Firma de la llamada al proveedor que envuelve `defineProvider`. */
export type ProviderCall = (
  name: string,
  schema: object,
  system: string,
  user: string,
  onDelta?: (text: string) => void,
) => Promise<unknown>;

/**
 * Construye el `LlmProvider` a partir de la `call` del adaptador: aplica los prompts existentes
 * y valida el resultado estructurado contra los esquemas Zod (`invalid_response` si queda fuera).
 */
export function defineProvider(deps: { readonly call: ProviderCall }): LlmProvider {
  const { call } = deps;
  return {
    async translate(input, ctx): Promise<TranslationResult> {
      const raw = await call(
        "translation",
        TRANSLATION_SCHEMA,
        translationSystemPrompt(ctx),
        translationUserPrompt(input, ctx.recentOutput),
      );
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
