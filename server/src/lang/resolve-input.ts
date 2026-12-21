import type { TranslateContext, TranslationResult, LlmProvider } from "../llm/provider.js";
import { TranslationResultSchema } from "../llm/provider.js";
import { sanitizeCommand, type SanitizeError } from "./input.js";
import { looksConversational } from "./conversational.js";
import { LlmLimitError, type LlmLimitReason } from "../llm/quota.js";
import { LlmUnavailableError } from "../llm/disabled-provider.js";

export interface GameLanguageState {
  /** Código ISO del idioma del juego, o null si aún no se conoce. */
  readonly code: string | null;
}

export interface ResolveInputOptions {
  readonly rawInput: string;
  /** "auto" o código ISO 639-1 */
  readonly playerLanguage: string;
  readonly gameLanguage: GameLanguageState;
  readonly recentOutput: string;
  readonly maxInputChars: number;
  readonly confidenceThreshold: number;
  readonly translator: Pick<LlmProvider, "translate">;
  /** Normalización conversacional de la vía mismo-idioma (add-input-normalization, D2). */
  readonly normalizationEnabled: boolean;
}

export type ResolveInputResult =
  | {
      readonly kind: "send";
      readonly command: string;
      /** La entrada del jugador saneada: lo que se registra como entrada del turno (D1). */
      readonly sanitizedInput: string;
      /** La normalización conversacional no pudo completarse y se envió la entrada cruda (D6). */
      readonly normalizedFallback?: boolean;
    }
  | {
      readonly kind: "clarify";
      readonly alternatives: readonly { readonly command: string; readonly display: string }[];
    }
  | {
      readonly kind: "rejected";
      readonly error: SanitizeError | "translation_invalid" | "translation_failed" | "llm_limited";
      readonly limit?: LlmLimitReason;
      /**
       * Error original de la llamada al proveedor (solo `translation_failed`): alimenta el log de
       * la ruta con contexto; nunca viaja en la respuesta HTTP.
       */
      readonly err?: unknown;
    };

/** Resultado de una llamada al proveedor: traducción validada o causa tipificada del fallo (D6). */
type TranslateOutcome =
  | { readonly ok: true; readonly translation: TranslationResult }
  | { readonly ok: false; readonly reason: "unavailable" | "invalid" }
  | { readonly ok: false; readonly reason: "failed"; readonly err: unknown }
  | { readonly ok: false; readonly reason: "limited"; readonly limit: LlmLimitReason };

/**
 * Decide qué se envía a dfrotz. No ejecuta el juego ni persiste nada.
 * - Sin idioma de juego conocido: se envía sin traducir.
 * - playerLanguage igual al del juego: se envía tal cual; con la normalización activada y la
 *   entrada pareciendo prosa conversacional o multientención, se normaliza con el LLM y cualquier
 *   fallo de la llamada se resuelve enviando la entrada cruda sin cortar el turno (D4/D6).
 * - Si no: traducción estructurada. Ambigua o de baja confianza: desambiguación, nada se envía.
 *   En modo auto con el idioma detectado igual al del juego se respeta la entrada original, salvo
 *   prosa normalizada (D5).
 */
export async function resolveInput(opts: ResolveInputOptions): Promise<ResolveInputResult> {
  const sanitized = sanitizeCommand(opts.rawInput, opts.maxInputChars);
  if (!sanitized.ok) return { kind: "rejected", error: sanitized.error };

  const gameCode = opts.gameLanguage.code;
  if (gameCode === null) {
    return { kind: "send", command: sanitized.command, sanitizedInput: sanitized.command };
  }
  if (opts.playerLanguage === gameCode) {
    if (!opts.normalizationEnabled || !looksConversational(sanitized.command, gameCode)) {
      return { kind: "send", command: sanitized.command, sanitizedInput: sanitized.command };
    }
    // Normalización conversacional mismo-idioma (D4): la entrada cruda es interpretable por el
    // parser, así que sin LLM configurado el fallback es silencioso y el resto se notifica (D6).
    const outcome = await translateOnce(opts, sanitized.command, gameCode);
    if (!outcome.ok) {
      if (outcome.reason === "unavailable") {
        return { kind: "send", command: sanitized.command, sanitizedInput: sanitized.command };
      }
      return {
        kind: "send",
        command: sanitized.command,
        sanitizedInput: sanitized.command,
        normalizedFallback: true,
      };
    }
    const clarified = clarifyIfAmbiguous(opts, outcome.translation, sanitized.command);
    if (clarified) return clarified;
    const finalCommand = sanitizeCommand(outcome.translation.command, opts.maxInputChars);
    if (!finalCommand.ok) {
      return {
        kind: "send",
        command: sanitized.command,
        sanitizedInput: sanitized.command,
        normalizedFallback: true,
      };
    }
    return { kind: "send", command: finalCommand.command, sanitizedInput: sanitized.command };
  }

  const outcome = await translateOnce(opts, sanitized.command, gameCode);
  if (!outcome.ok) {
    // Sin LLM configurado la entrada se envía tal cual (runtime-config): no hay traducción posible.
    if (outcome.reason === "unavailable") {
      return { kind: "send", command: sanitized.command, sanitizedInput: sanitized.command };
    }
    if (outcome.reason === "limited") {
      return { kind: "rejected", error: "llm_limited", limit: outcome.limit };
    }
    if (outcome.reason === "failed") {
      return { kind: "rejected", error: "translation_failed", err: outcome.err };
    }
    return { kind: "rejected", error: "translation_invalid" };
  }
  const translation = outcome.translation;

  const clarified = clarifyIfAmbiguous(opts, translation, sanitized.command);
  if (clarified) return clarified;

  // En modo auto, si el idioma detectado es el del juego se respeta la entrada original para no
  // alterar abreviaturas ni sintaxis del parser; la excepción es la prosa normalizada (D5).
  const normalized = opts.normalizationEnabled && looksConversational(sanitized.command, gameCode);
  const useOriginal =
    opts.playerLanguage === "auto" && translation.sourceLanguage === gameCode && !normalized;
  const commandSource = useOriginal ? sanitized.command : translation.command;
  const finalCommand = sanitizeCommand(commandSource, opts.maxInputChars);
  if (!finalCommand.ok) return { kind: "rejected", error: "translation_invalid" };
  return { kind: "send", command: finalCommand.command, sanitizedInput: sanitized.command };
}

/** Llama al proveedor y valida el esquema; traduce los fallos a una causa tipificada (D6). */
async function translateOnce(
  opts: ResolveInputOptions,
  input: string,
  gameCode: string,
): Promise<TranslateOutcome> {
  try {
    const ctx: TranslateContext = {
      gameLanguage: gameCode,
      playerLanguage: opts.playerLanguage,
      recentOutput: opts.recentOutput,
    };
    const raw = await opts.translator.translate(input, ctx);
    const parsed = TranslationResultSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "invalid" };
    return { ok: true, translation: parsed.data };
  } catch (err) {
    if (err instanceof LlmUnavailableError) return { ok: false, reason: "unavailable" };
    if (err instanceof LlmLimitError) return { ok: false, reason: "limited", limit: err.reason };
    return { ok: false, reason: "failed", err };
  }
}

/**
 * Desambiguación compartida por las dos vías (fix-redundant-ambiguity-options, D2/D3;
 * add-input-normalization, D7): si el resultado es ambiguo o de baja confianza, filtra las
 * candidatas —se descartan las duplicadas entre sí y las iguales a la entrada (ecos)— y devuelve
 * `clarify` con dos o más distintas; con menos, null y se continúa al camino de envío del
 * comando principal.
 */
function clarifyIfAmbiguous(
  opts: ResolveInputOptions,
  translation: TranslationResult,
  sanitizedInput: string,
): ResolveInputResult | null {
  if (!translation.ambiguous && translation.confidence >= opts.confidenceThreshold) return null;
  const inputKey = commandKey(sanitizedInput);
  const seen = new Set<string>();
  const distinct: { command: string; display: string }[] = [];
  for (const a of translation.alternatives) {
    const key = commandKey(a.command);
    if (key === inputKey || seen.has(key)) continue;
    seen.add(key);
    // Un display vacío se rellena con el command (display-alternatives-in-player-language, D2).
    distinct.push({
      command: a.command,
      display: a.display.trim() === "" ? a.command : a.display,
    });
  }
  // Colapso (D3): con menos de dos candidatas distintas no hay elección que ofrecer.
  if (distinct.length >= 2) return { kind: "clarify", alternatives: distinct };
  return null;
}

/** Clave de comparación de comandos: dfrotz no distingue mayúsculas ni espacios interiores. */
function commandKey(command: string): string {
  return command.trim().toLowerCase().replace(/\s+/g, " ");
}
