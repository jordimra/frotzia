/**
 * Heurística determinista de entrada conversacional (add-input-normalization, D3).
 *
 * Decide si una entrada saneada parece prosa conversacional —y por tanto merece una llamada al
 * LLM para normalizarla a un comando del parser— o un comando directo que se envía sin LLM.
 * Señales (basta una): marcadores conversacionales y conjunciones entre cláusulas del idioma,
 * punto y coma o dos o más comas, o 60+ caracteres. La asimetría de errores fija los umbrales:
 * un falso positivo (comando largo enviado al LLM) cuesta cuota mínima porque el prompt conserva
 * la sintaxis del parser; un falso negativo (prosa enviada directa) deja el comportamiento
 * actual, que el parser no entiende.
 */

/** Longitud mínima (caracteres) a partir de la cual la entrada tiende a prosa. */
const LONG_INPUT_CHARS = 60;

/** Comas que delatan una entrada multiclauscla; un punto y coma basta por sí solo. */
const MULTI_CLAUSE_COMMAS = 2;

/**
 * Marcadores conversacionales por idioma (frases fuertes; se descartan los débiles como
 * «please», que aparecen en comandos cortos y solo gastarían cuota).
 */
const MARKERS: Readonly<Record<string, readonly string[]>> = {
  en: [
    "let's",
    "try to",
    "i want",
    "i'd like",
    "i think",
    "maybe",
    "see what",
    "could you",
    "i guess",
  ],
  es: [
    "vamos a",
    "a ver",
    "creo que",
    "quisiera",
    "me gustaría",
    "trata de",
    "tratar de",
    "podría",
    "ojalá",
    "no sé",
  ],
  de: [
    "lass uns",
    "ich möchte",
    "kannst du",
    "ich glaube",
    "versuch mal",
    "versuchen wir",
    "vielleicht",
  ],
  fr: [
    "essayons",
    "on va",
    "j'aimerais",
    "je voudrais",
    "je pense",
    "peut-être",
    "j'essaie",
    "pourrais-tu",
  ],
  it: ["prova a", "provo a", "vorrei", "credo", "forse", "potresti"],
  pt: ["tente", "tenta", "gostaria", "eu acho", "talvez", "podes"],
};

/** Normaliza texto para comparar: minúsculas, sin diacríticos ni apóstrofes. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[''']/g, "");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Conjunciones entre cláusulas: delatan multientención («avanza al norte y coge la lámpara»).
 * Se excluye la «e» española porque es la abreviatura de «este» en los parsers.
 */
const CONJUNCTIONS: Readonly<Record<string, readonly string[]>> = {
  en: ["and", "then"],
  es: ["y", "luego", "después"],
  fr: ["et", "puis", "ensuite"],
  de: ["und", "dann", "danach"],
  it: ["e", "poi", "dopo"],
  pt: ["e", "depois", "então"],
};

/** Patrones precompilados por idioma: marcadores y conjunciones, con límite de palabra. */
const SIGNAL_PATTERNS: ReadonlyMap<string, readonly RegExp[]> = new Map(
  Object.entries(MARKERS).map(([language, markers]) => [
    language,
    [...markers, ...(CONJUNCTIONS[language] ?? [])].map(
      (signal) => new RegExp(`\\b${escapeRegExp(fold(signal))}\\b`),
    ),
  ]),
);

/**
 * Devuelve true si la entrada parece prosa conversacional o multientención y merece
 * normalización por LLM. `language` es el código ISO del idioma efectivo del juego; si no tiene
 * señales definidas, solo aplican las estructurales.
 */
export function looksConversational(text: string, language: string): boolean {
  const patterns = SIGNAL_PATTERNS.get(language);
  if (patterns) {
    const folded = fold(text);
    if (patterns.some((pattern) => pattern.test(folded))) return true;
  }
  const commas = text.match(/,/g)?.length ?? 0;
  const semicolons = text.match(/;/g)?.length ?? 0;
  if (semicolons >= 1 || commas >= MULTI_CLAUSE_COMMAS) return true;
  return text.length >= LONG_INPUT_CHARS;
}
