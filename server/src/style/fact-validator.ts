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

const NUMBER_WORDS: Readonly<Record<string, readonly string[]>> = {
  en: [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
    "twenty",
  ],
  es: [
    "cero",
    "uno",
    "dos",
    "tres",
    "cuatro",
    "cinco",
    "seis",
    "siete",
    "ocho",
    "nueve",
    "diez",
    "once",
    "doce",
    "trece",
    "catorce",
    "quince",
    "dieciseis",
    "diecisiete",
    "dieciocho",
    "diecinueve",
    "veinte",
  ],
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
  const words = NUMBER_WORDS[lang];
  if (!words) return [];
  const norm = normalize(text);
  return words
    .map((w, n) => (containsTerm(norm, w) ? String(n) : null))
    .filter((v): v is string => v !== null);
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

  const expectedDigits = digitNumbers(raw);
  const foundDigits = digitNumbers(styled);
  const expectedNums = [...expectedDigits, ...wordNumbers(raw, opts.rawLang)].sort();
  const foundNums = [...foundDigits, ...wordNumbers(styled, opts.styledLang)].sort();
  if (!sortedEqual(expectedNums, foundNums)) {
    violations.push({ kind: "number_mismatch", expected: expectedNums, found: foundNums });
  }

  const expectedDirs = directionConcepts(raw, opts.rawLang);
  const foundDirs = directionConcepts(styled, opts.styledLang);
  if (!sortedEqual(expectedDirs, foundDirs)) {
    violations.push({ kind: "direction_mismatch", expected: expectedDirs, found: foundDirs });
  }

  return { ok: violations.length === 0, violations };
}
