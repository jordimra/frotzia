/** Idiomas de interfaz soportados (ISO 639-1). Ampliar aquí y en la UI cuando haya traducciones. */
export const SUPPORTED_UI_LANGUAGES = ["en", "es", "de", "fr", "it", "pt"] as const;
export type UiLanguage = (typeof SUPPORTED_UI_LANGUAGES)[number];

export const DEFAULT_UI_LANGUAGE: UiLanguage = "en";

export function isSupportedLanguage(code: unknown): code is UiLanguage {
  return typeof code === "string" && (SUPPORTED_UI_LANGUAGES as readonly string[]).includes(code);
}

/**
 * Elige el idioma de interfaz a partir de Accept-Language: se recorren las etiquetas por peso
 * (q) y se usa la primera cuyo subtag primario esté soportado. Si ninguna lo está, `en`.
 */
export function languageFromAcceptLanguage(header: string | undefined): UiLanguage {
  if (!header) return DEFAULT_UI_LANGUAGE;
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const weight = q === undefined ? 1 : Number(q.slice(2));
      return { tag: tag.trim().toLowerCase(), weight: Number.isNaN(weight) ? 0 : weight };
    })
    .filter((t) => t.tag.length > 0 && t.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  for (const { tag } of ranked) {
    const primary = tag.split("-")[0] ?? "";
    if (isSupportedLanguage(primary)) return primary;
  }
  return DEFAULT_UI_LANGUAGE;
}
