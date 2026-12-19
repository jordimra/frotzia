import { createHash } from "node:crypto";
import { LlmLimitError } from "../llm/quota.js";
import { LlmUnavailableError } from "../llm/disabled-provider.js";
import type { GlossaryMapping, LlmProvider, StyleResult } from "../llm/provider.js";
import { containsTerm, normalize, validateStyled } from "./fact-validator.js";
import type { LruCache } from "./lru.js";
import { StyledTextExtractor } from "./stream-extractor.js";

export type FallbackReason =
  "validation_failed" | "provider_unavailable" | "limit_reached" | "llm_disabled";

export interface StylerOptions {
  readonly provider: Pick<LlmProvider, "styleTurn">;
  readonly timeoutMs: number;
  /**
   * Salida estilizada provisional (streaming): recibe la prosa del campo `text` extraída de los
   * deltas estructurados del proveedor, no el JSON crudo. No es la salida final: esa se valida
   * al terminar.
   */
  readonly onToken?: (token: string) => void;
  /** Resultados ya validados, por (gameLanguage, uiLanguage, salida cruda). */
  readonly cache: LruCache<string, StyleResult>;
}

export interface StylingRequest {
  readonly raw: string;
  readonly glossary: readonly GlossaryMapping[];
  readonly gameLanguage: string;
  readonly uiLanguage: string;
}

export interface StylingOutcome {
  /** Salida estilizada validada, o null si se entrega la cruda (RAW). */
  readonly styled: string | null;
  readonly fallbackReason: FallbackReason | null;
  /** Términos nuevos admitidos al glosario (solo si la estilización es válida). */
  readonly admitted: readonly GlossaryMapping[];
}

/**
 * Estiliza la salida cruda de un turno (9.3). Nunca lanza: cualquier problema se convierte en
 * fallback con motivo, y el llamador entrega la salida cruda con aviso.
 */
export async function styleRawOutput(
  req: StylingRequest,
  opts: StylerOptions,
): Promise<StylingOutcome> {
  const key = createHash("sha256")
    .update(`${req.gameLanguage}\u0000${req.uiLanguage}\u0000${req.raw}`)
    .digest("hex");

  let result = opts.cache.get(key);
  if (!result) {
    // El proveedor streamea deltas del documento JSON estructurado: al consumidor solo llega la
    // prosa del campo `text` (fix-styling-stream-and-validator, D2/D3).
    const extractor = opts.onToken ? new StyledTextExtractor(opts.onToken) : undefined;
    try {
      result = await withTimeout(
        opts.provider.styleTurn(
          req.raw,
          { uiLanguage: req.uiLanguage, gameLanguage: req.gameLanguage, glossary: req.glossary },
          extractor ? (delta: string) => extractor.push(delta) : undefined,
        ),
        opts.timeoutMs,
      );
    } catch (err) {
      if (err instanceof LlmUnavailableError) return raw("llm_disabled");
      if (err instanceof LlmLimitError) return raw("limit_reached");
      return raw("provider_unavailable");
    }
  }

  const admitted = admitMappings(req.raw, result.mappings, req.glossary);
  const check = validateStyled(req.raw, result.text, [...req.glossary, ...admitted], {
    rawLang: req.gameLanguage,
    styledLang: req.uiLanguage,
  });
  if (!check.ok) return raw("validation_failed");

  opts.cache.set(key, result);
  return { styled: result.text, fallbackReason: null, admitted };
}

function raw(reason: FallbackReason): StylingOutcome {
  return { styled: null, fallbackReason: reason, admitted: [] };
}

/**
 * Admite solo términos cuyo origen aparece en la salida cruda y que el glosario no tiene ya.
 * Las entradas existentes nunca se sobrescriben.
 */
export function admitMappings(
  rawOutput: string,
  proposed: readonly GlossaryMapping[],
  glossary: readonly GlossaryMapping[],
): GlossaryMapping[] {
  const normRaw = normalize(rawOutput);
  const known = new Set(glossary.map((g) => normalize(g.source)));
  const admitted: GlossaryMapping[] = [];
  for (const m of proposed) {
    const key = normalize(m.source);
    if (known.has(key)) continue;
    if (!containsTerm(normRaw, key)) continue;
    known.add(key);
    admitted.push(m);
  }
  return admitted;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout de estilización")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
