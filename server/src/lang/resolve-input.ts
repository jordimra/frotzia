import type { TranslateContext, TranslationResult, LlmProvider } from "../llm/provider.js";
import { TranslationResultSchema } from "../llm/provider.js";
import { sanitizeCommand, type SanitizeError } from "./input.js";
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
}

export type ResolveInputResult =
  | {
      readonly kind: "send";
      readonly command: string;
      readonly notices: readonly "game_language_unknown"[];
    }
  | {
      readonly kind: "clarify";
      readonly alternatives: readonly { readonly command: string; readonly display: string }[];
    }
  | {
      readonly kind: "rejected";
      readonly error: SanitizeError | "translation_invalid" | "translation_failed" | "llm_limited";
      readonly limit?: LlmLimitReason;
    };

/**
 * Decide qué se envía a dfrotz. No ejecuta el juego ni persiste nada.
 * - Sin idioma de juego conocido: se envía sin traducir, con aviso.
 * - playerLanguage igual al del juego: se envía tal cual.
 * - Si no: traducción estructurada. Ambigua o de baja confianza: desambiguación, nada se envía.
 */
export async function resolveInput(opts: ResolveInputOptions): Promise<ResolveInputResult> {
  const sanitized = sanitizeCommand(opts.rawInput, opts.maxInputChars);
  if (!sanitized.ok) return { kind: "rejected", error: sanitized.error };

  const gameCode = opts.gameLanguage.code;
  if (gameCode === null) {
    return { kind: "send", command: sanitized.command, notices: ["game_language_unknown"] };
  }
  if (opts.playerLanguage === gameCode) {
    return { kind: "send", command: sanitized.command, notices: [] };
  }

  let translation: TranslationResult;
  try {
    const ctx: TranslateContext = {
      gameLanguage: gameCode,
      playerLanguage: opts.playerLanguage,
      recentOutput: opts.recentOutput,
    };
    const raw = await opts.translator.translate(sanitized.command, ctx);
    const parsed = TranslationResultSchema.safeParse(raw);
    if (!parsed.success) return { kind: "rejected", error: "translation_invalid" };
    translation = parsed.data;
  } catch (err) {
    // Sin LLM configurado la entrada se envía tal cual (runtime-config): no hay traducción posible.
    if (err instanceof LlmUnavailableError) {
      return { kind: "send", command: sanitized.command, notices: [] };
    }
    if (err instanceof LlmLimitError) {
      return { kind: "rejected", error: "llm_limited", limit: err.reason };
    }
    return { kind: "rejected", error: "translation_failed" };
  }

  if (translation.ambiguous || translation.confidence < opts.confidenceThreshold) {
    // Un display vacío se rellena con el comando (design D2 del cambio).
    const alternatives = translation.alternatives.map((a) => ({
      command: a.command,
      display: a.display.trim() === "" ? a.command : a.display,
    }));
    return { kind: "clarify", alternatives };
  }

  // En modo auto, si el idioma detectado es el del juego se respeta la entrada original
  // para no alterar abreviaturas ni sintaxis del parser.
  const useOriginal = opts.playerLanguage === "auto" && translation.sourceLanguage === gameCode;
  const commandSource = useOriginal ? sanitized.command : translation.command;
  const finalCommand = sanitizeCommand(commandSource, opts.maxInputChars);
  if (!finalCommand.ok) return { kind: "rejected", error: "translation_invalid" };
  return { kind: "send", command: finalCommand.command, notices: [] };
}
