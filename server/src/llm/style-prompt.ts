/**
 * Prompt de estilización compartido por los proveedores LLM
 * (fix-styling-prompt-completeness, D1).
 *
 * El prompt de sistema incluye las tres instrucciones explícitas verificadas contra un modelo
 * real: reescritura completa de la salida (sin resumir, omitir ni acortar), idioma de destino
 * identificado por su nombre (D2) y mappings limitados a los términos del glosario (lista vacía
 * si el glosario lo está).
 */
import type { GlossaryMapping } from "./provider.js";

/** Nombres de los idiomas de la interfaz (D2); los códigos desconocidos se usan tal cual. */
const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  en: "inglés",
  es: "español",
  de: "alemán",
  fr: "francés",
  it: "italiano",
  pt: "portugués",
};

export interface StylePromptContext {
  readonly uiLanguage: string;
  readonly gameLanguage: string;
}

/**
 * Prompt de sistema de `styleTurn`. Con idiomas distintos pide traducción; con el mismo idioma,
 * solo reescritura cosmética (D3).
 */
export function styleSystemPrompt(ctx: StylePromptContext): string {
  const name = LANGUAGE_NAMES[ctx.uiLanguage];
  const inPhrase = name !== undefined ? `en ${name}` : `en el idioma ${ctx.uiLanguage}`;
  const toPhrase =
    name !== undefined
      ? `traduciéndola al ${name} (código de idioma: ${ctx.uiLanguage})`
      : `traduciéndola al idioma ${ctx.uiLanguage}`;
  const first =
    ctx.uiLanguage === ctx.gameLanguage
      ? `Reescribe COMPLETA la salida del juego ${inPhrase} con estilo cosmético.`
      : `Reescribe COMPLETA la salida del juego ${toPhrase} con estilo cosmético.`;
  return (
    `${first} ` +
    `El campo text debe contener la salida reescrita entera ${inPhrase}: ` +
    `todas las frases, números y direcciones, sin resumir, omitir ni acortar. ` +
    `Prohibido añadir o quitar hechos, objetos, personajes, lugares, estados, números o direcciones. ` +
    `Conserva los números y las direcciones exactos. ` +
    `Devuelve mappings solo con los términos del glosario usados; ` +
    `si el glosario está vacío, devuelve mappings como lista vacía.`
  );
}

/** Prompt de usuario de `styleTurn`: salida cruda y glosario (D4, formato invariable). */
export function styleUserPrompt(raw: string, glossary: readonly GlossaryMapping[]): string {
  const terms = glossary.map((g) => `${g.source} -> ${g.target}`).join("\n");
  return `Salida cruda:\n${raw}\nGlosario:\n${terms}`;
}
