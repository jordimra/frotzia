import { detectAll, validateISO2 } from "tinyld";

export type GameLanguageSource = "auto" | "manual";
export type GameLanguageStatus = "confirmed" | "pending";

export interface GameLanguage {
  readonly code: string | null;
  readonly confidence: number;
  readonly source: GameLanguageSource;
  readonly status: GameLanguageStatus;
}

export const UNKNOWN_GAME_LANGUAGE: GameLanguage = {
  code: null,
  confidence: 0,
  source: "auto",
  status: "pending",
};

export interface DetectionThresholds {
  readonly minTextChars: number;
  readonly confidence: number;
}

export type Detection = { readonly code: string; readonly confidence: number };

/** Detección local (tinyld) sobre texto acumulado. Devuelve null si no hay idioma claro. */
export function detectFromText(text: string): Detection | null {
  const best = detectAll(text)[0];
  if (!best || best.accuracy <= 0) return null;
  return { code: best.lang, confidence: best.accuracy };
}

export function isValidIso639_1(code: string): boolean {
  return /^[a-z]{2}$/.test(code) && Boolean(validateISO2(code));
}

/**
 * Calcula el nuevo gameLanguage tras acumular salida.
 * - Un valor manual nunca se sobrescribe.
 * - Con texto insuficiente se conserva el estado actual.
 * - Confianza >= umbral: confirmed; si no, pending (provisional).
 */
export function updateGameLanguage(
  current: GameLanguage,
  accumulatedText: string,
  thresholds: DetectionThresholds,
  detect: (text: string) => Detection | null = detectFromText,
): GameLanguage {
  if (current.source === "manual") return current;
  if (accumulatedText.length < thresholds.minTextChars) return current;
  const det = detect(accumulatedText);
  if (det === null) return current;
  return {
    code: det.code,
    confidence: det.confidence,
    source: "auto",
    status: det.confidence >= thresholds.confidence ? "confirmed" : "pending",
  };
}

/** Corrección manual por administración. */
export function setManualGameLanguage(code: string): GameLanguage {
  if (!isValidIso639_1(code)) {
    throw new RangeError(`código de idioma no válido: ${code}`);
  }
  return { code, confidence: 1, source: "manual", status: "confirmed" };
}
