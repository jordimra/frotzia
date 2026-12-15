import type { LlmProvider, StyleResult, TranslationResult } from "./provider.js";

/** Proveedor determinista para tests. Cada llamada usa el manejador indicado. */
export function createFakeProvider(handlers: {
  translate?: (input: string) => TranslationResult | Promise<TranslationResult>;
  styleTurn?: (raw: string) => StyleResult | Promise<StyleResult>;
}): LlmProvider {
  return {
    async translate(input) {
      if (!handlers.translate) throw new Error("translate no configurado en el fake");
      return handlers.translate(input);
    },
    async styleTurn(raw) {
      if (!handlers.styleTurn) throw new Error("styleTurn no configurado en el fake");
      return handlers.styleTurn(raw);
    },
  };
}
