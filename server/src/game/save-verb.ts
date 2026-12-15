/**
 * Verbo de guardar del juego por idioma del parser. Se usa cuando el juego no tiene
 * un saveVerb corregido manualmente.
 */
const DEFAULT_SAVE_VERBS: Readonly<Record<string, string>> = {
  en: "save",
  es: "guardar",
  fr: "sauvegarder",
  de: "speichern",
  it: "salva",
  pt: "salvar",
};

const FALLBACK_SAVE_VERB = "save";

export function defaultSaveVerb(gameLanguageCode: string | null): string {
  if (gameLanguageCode === null) return FALLBACK_SAVE_VERB;
  return DEFAULT_SAVE_VERBS[gameLanguageCode] ?? FALLBACK_SAVE_VERB;
}

/** Corrección manual (si existe) tiene prioridad sobre la tabla por defecto. */
export function resolveSaveVerb(gameLanguageCode: string | null, override: string | null): string {
  const trimmed = override?.trim();
  if (trimmed) return trimmed;
  return defaultSaveVerb(gameLanguageCode);
}
