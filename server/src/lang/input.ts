/**
 * Saneamiento de la entrada del jugador (y de los comandos devueltos por el LLM).
 * Garantiza exactamente una línea sin caracteres de control.
 */
export type SanitizeError = "empty" | "too_long";

export type SanitizeResult =
  | { readonly ok: true; readonly command: string }
  | { readonly ok: false; readonly error: SanitizeError };

export function sanitizeCommand(raw: string, maxChars: number): SanitizeResult {
  const oneLine = raw
    .replace(/\r\n|\r|\n|\t/g, " ")
    .replace(/\p{Cc}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (oneLine.length === 0) return { ok: false, error: "empty" };
  if (oneLine.length > maxChars) return { ok: false, error: "too_long" };
  return { ok: true, command: oneLine };
}
