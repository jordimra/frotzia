/**
 * Validador de hechos de la estilización. Función pura y determinista:
 * compara salida cruda, salida estilizada y glosario sin E/S ni estado.
 */
import type { GlossaryMapping } from "../llm/provider.js";

export type Violation =
  | { readonly kind: "missing_term"; readonly source: string }
  | { readonly kind: "added_term"; readonly target: string }
  | {
      readonly kind: "number_mismatch";
      readonly expected: readonly string[];
      readonly found: readonly string[];
    }
  | {
      readonly kind: "direction_mismatch";
      readonly expected: readonly string[];
      readonly found: readonly string[];
    };

export interface ValidationResult {
  readonly ok: boolean;
  readonly violations: readonly Violation[];
}

export interface ValidateOptions {
  /** Idioma de la salida cruda (gameLanguage): tablas para números y direcciones. */
  readonly rawLang: string;
  /** Idioma de la salida estilizada (uiLanguage): tablas para números y direcciones. */
  readonly styledLang: string;
}

/**
 * Números escritos en letra por idioma, como mapa palabra→valor en dígitos. El mapa (en lugar
 * de un array alineado por índice) evita que excluir una palabra ambigua desalinee el resto.
 *
 * Se excluyen las formas ambiguas con artículos («un»/«une» en francés, «um» en portugués,
 * «uno» en italiano): cuentan como número en cualquier texto y provocarían falsos positivos.
 * La misma razón lleva a la tabla de es usar «uno» y no «un». El precio es dejar fuera el
 * número 1 escrito en letra en esos idiomas (falso negativo tolerable).
 */
const NUMBER_WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  en: {
    zero: "0",
    one: "1",
    two: "2",
    three: "3",
    four: "4",
    five: "5",
    six: "6",
    seven: "7",
    eight: "8",
    nine: "9",
    ten: "10",
    eleven: "11",
    twelve: "12",
    thirteen: "13",
    fourteen: "14",
    fifteen: "15",
    sixteen: "16",
    seventeen: "17",
    eighteen: "18",
    nineteen: "19",
    twenty: "20",
  },
  es: {
    cero: "0",
    uno: "1",
    dos: "2",
    tres: "3",
    cuatro: "4",
    cinco: "5",
    seis: "6",
    siete: "7",
    ocho: "8",
    nueve: "9",
    diez: "10",
    once: "11",
    doce: "12",
    trece: "13",
    catorce: "14",
    quince: "15",
    dieciseis: "16",
    diecisiete: "17",
    dieciocho: "18",
    diecinueve: "19",
    veinte: "20",
  },
  de: {
    null: "0",
    eins: "1",
    zwei: "2",
    drei: "3",
    vier: "4",
    fünf: "5",
    sechs: "6",
    sieben: "7",
    acht: "8",
    neun: "9",
    zehn: "10",
    elf: "11",
    zwölf: "12",
    dreizehn: "13",
    vierzehn: "14",
    fünfzehn: "15",
    sechzehn: "16",
    siebzehn: "17",
    achtzehn: "18",
    neunzehn: "19",
    zwanzig: "20",
  },
  fr: {
    zéro: "0",
    deux: "2",
    trois: "3",
    quatre: "4",
    cinq: "5",
    six: "6",
    sept: "7",
    huit: "8",
    neuf: "9",
    dix: "10",
    onze: "11",
    douze: "12",
    treize: "13",
    quatorze: "14",
    quinze: "15",
    seize: "16",
    "dix-sept": "17",
    "dix-huit": "18",
    "dix-neuf": "19",
    vingt: "20",
  },
  it: {
    zero: "0",
    due: "2",
    tre: "3",
    quattro: "4",
    cinque: "5",
    sei: "6",
    sette: "7",
    otto: "8",
    nove: "9",
    dieci: "10",
    undici: "11",
    dodici: "12",
    tredici: "13",
    quattordici: "14",
    quindici: "15",
    sedici: "16",
    diciassette: "17",
    diciotto: "18",
    diciannove: "19",
    venti: "20",
  },
  pt: {
    zero: "0",
    dois: "2",
    três: "3",
    quatro: "4",
    cinco: "5",
    seis: "6",
    sete: "7",
    oito: "8",
    nove: "9",
    dez: "10",
    onze: "11",
    doze: "12",
    treze: "13",
    catorze: "14",
    quinze: "15",
    dezesseis: "16",
    dezessete: "17",
    dezoito: "18",
    dezenove: "19",
    vinte: "20",
  },
};

const DIRECTIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  en: {
    north: "N",
    south: "S",
    east: "E",
    west: "W",
    northeast: "NE",
    northwest: "NW",
    southeast: "SE",
    southwest: "SW",
    up: "UP",
    down: "DOWN",
  },
  es: {
    norte: "N",
    sur: "S",
    este: "E",
    oeste: "W",
    noreste: "NE",
    noroeste: "NW",
    sureste: "SE",
    suroeste: "SW",
    arriba: "UP",
    abajo: "DOWN",
    // Formas verbales flexionadas de movimiento (fix-styling-stream-and-validator, D4):
    // «baja por una zanja» traduce «down a gully» y conserva el concepto DOWN.
    sube: "UP",
    baja: "DOWN",
  },
  // En francés se excluye «est» (es el verbo «ser/estar», omnipresente en texto real); el este
  // solo se detecta en las compuestas «nord-est». Mismo criterio que en NUMBER_WORDS: mejor un
  // falso negativo que un falso positivo que mande la estilización a RAW.
  de: {
    norden: "N",
    süden: "S",
    osten: "E",
    westen: "W",
    nordosten: "NE",
    nordwesten: "NW",
    südosten: "SE",
    südwesten: "SW",
    oben: "UP",
    unten: "DOWN",
  },
  fr: {
    nord: "N",
    sud: "S",
    ouest: "W",
    "nord-est": "NE",
    "nord-ouest": "NW",
    "sud-est": "SE",
    "sud-ouest": "SW",
    haut: "UP",
    bas: "DOWN",
  },
  it: {
    nord: "N",
    sud: "S",
    est: "E",
    ovest: "W",
    "nord-est": "NE",
    "nord-ovest": "NW",
    "sud-est": "SE",
    "sud-ovest": "SW",
    alto: "UP",
    basso: "DOWN",
  },
  pt: {
    norte: "N",
    sul: "S",
    este: "E",
    oeste: "W",
    nordeste: "NE",
    noroeste: "NW",
    sudeste: "SE",
    sudoeste: "SW",
    cima: "UP",
    baixo: "DOWN",
  },
};

export function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function containsTerm(haystack: string, term: string): boolean {
  const needle = normalize(term).trim();
  if (needle.length === 0) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(haystack);
}

function digitNumbers(text: string): string[] {
  return (text.match(/\d+/g) ?? []).slice().sort();
}

function wordNumbers(text: string, lang: string): string[] {
  const table = NUMBER_WORDS[lang];
  if (!table) return [];
  const norm = normalize(text);
  return Object.entries(table)
    .filter(([word]) => containsTerm(norm, word))
    .map(([, value]) => value)
    .sort();
}

function sortedEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function directionConcepts(text: string, lang: string): string[] {
  const table = DIRECTIONS[lang];
  if (!table) return [];
  const norm = normalize(text);
  const found = new Set<string>();
  for (const [word, concept] of Object.entries(table)) {
    if (containsTerm(norm, word)) found.add(concept);
  }
  return [...found].sort();
}

export function validateStyled(
  raw: string,
  styled: string,
  glossary: readonly GlossaryMapping[],
  opts: ValidateOptions,
): ValidationResult {
  const violations: Violation[] = [];
  const normRaw = normalize(raw);
  const normStyled = normalize(styled);

  for (const entry of glossary) {
    const inRaw = containsTerm(normRaw, entry.source);
    const targets = [entry.target, ...entry.forms];
    const inStyled = targets.some((t) => containsTerm(normStyled, t));
    if (inRaw && !inStyled) violations.push({ kind: "missing_term", source: entry.source });
    if (!inRaw && inStyled) {
      const offending = targets.find((t) => containsTerm(normStyled, t)) ?? entry.target;
      violations.push({ kind: "added_term", target: offending });
    }
  }

  // Regla simétrica (extend-fact-validator-language-coverage): los números en letra solo se
  // comparan cuando ambos idiomas tienen tabla; si falta en algún lado solo se comparan los
  // dígitos. Evita el falso positivo de contar palabras-número de un solo lado (p. ej. nl→es
  // con «twee»→«dos»).
  const wordNumbersEnabled =
    NUMBER_WORDS[opts.rawLang] !== undefined && NUMBER_WORDS[opts.styledLang] !== undefined;
  const expectedNums = [
    ...digitNumbers(raw),
    ...(wordNumbersEnabled ? wordNumbers(raw, opts.rawLang) : []),
  ].sort();
  const foundNums = [
    ...digitNumbers(styled),
    ...(wordNumbersEnabled ? wordNumbers(styled, opts.styledLang) : []),
  ].sort();
  if (!sortedEqual(expectedNums, foundNums)) {
    violations.push({ kind: "number_mismatch", expected: expectedNums, found: foundNums });
  }

  // Las direcciones solo se comprueban cuando ambos idiomas tienen tabla; si falta, se omiten.
  if (DIRECTIONS[opts.rawLang] !== undefined && DIRECTIONS[opts.styledLang] !== undefined) {
    const expectedDirs = directionConcepts(raw, opts.rawLang);
    const foundDirs = directionConcepts(styled, opts.styledLang);
    if (!sortedEqual(expectedDirs, foundDirs)) {
      violations.push({ kind: "direction_mismatch", expected: expectedDirs, found: foundDirs });
    }
  }

  return { ok: violations.length === 0, violations };
}
