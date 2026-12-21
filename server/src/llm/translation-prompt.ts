/**
 * Prompt de traducción compartido por los proveedores LLM
 * (fix-redundant-ambiguity-options, D1; add-input-normalization, D4).
 *
 * El prompt de sistema exige distinción genuina: `ambiguous` solo con dos o más interpretaciones
 * genuinamente distintas (los sinónimos o paráfrasis de la misma intención no cuentan) y
 * `alternatives` sin ecos de la entrada ni paráfrasis de ella. El `display` de cada candidata va
 * en el idioma del jugador; en modo `auto`, en el idioma detectado de la entrada.
 *
 * Además instruye normalizar la prosa conversacional al comando simple del parser —conservando
 * abreviaturas y sintaxis cuando la entrada ya sea un comando válido— y a marcar multientención
 * con una alternativa por intención, nunca elegir en silencio.
 */
import type { TranslateContext } from "./provider.js";

/** Prompt de sistema de `translate`: idioma del juego, criterio de ambigüedad y formato de candidatas. */
export function translationSystemPrompt(ctx: TranslateContext): string {
  const displayLanguage =
    ctx.playerLanguage === "auto" ? "el detectado en la entrada" : ctx.playerLanguage;
  return (
    `Traduce el comando del jugador al idioma del parser del juego (${ctx.gameLanguage}). ` +
    `Si la entrada es prosa conversacional, en vez de traducirla literalmente devuelve en command el ` +
    `comando simple del parser que exprese la intención; si la entrada ya es un comando válido del ` +
    `parser, conserva sus abreviaturas y sintaxis. ` +
    `Devuelve command en ese idioma, el sourceLanguage ISO 639-1 de la entrada y una confidence de 0 a 1. ` +
    `Marca ambiguous solo si hay dos o más interpretaciones genuinamente distintas: distinto objeto o acción ` +
    `del parser según el contexto reciente del juego. Los sinónimos o paráfrasis de la misma intención no ` +
    `son desambiguación: si existe un único comando razonable, ambiguous es false. ` +
    `Si la entrada contiene varias intenciones de juego distintas —varias acciones u objetos— marca ` +
    `ambiguous con una alternativa por intención; nunca elijas una intención en silencio. ` +
    `alternatives incluye solo comandos del juego semánticamente distintos entre sí y de command, nunca la ` +
    `entrada del jugador ni una paráfrasis de ella, con los nombres que el contexto del juego sugiere para ` +
    `el parser. Cada alternativa es un par { command, display }: command en el idioma del juego y ` +
    `display en el idioma del jugador (${displayLanguage}).`
  );
}

/** Prompt de usuario de `translate`: entrada del jugador y contexto reciente del juego. */
export function translationUserPrompt(input: string, recentOutput: string): string {
  return `Entrada: ${input}\nContexto reciente del juego:\n${recentOutput}`;
}
