import type { LlmProvider, StyleResult, TranslationResult } from "./provider.js";

/** Lo lanza el proveedor desactivado. Es el único error que lo identifica: sin E/S, sin timeout. */
export class LlmUnavailableError extends Error {
  constructor() {
    super("LLM no configurado");
    this.name = "LlmUnavailableError";
  }
}

/**
 * Proveedor usado cuando no hay LLM configurado (runtime-config, LLM opcional). No hace ninguna
 * petición de red: traducción y estilización fallan de inmediato con LlmUnavailableError y el
 * orquestador entrega la entrada sin traducir y la salida en crudo con aviso.
 */
export class DisabledLlmProvider implements LlmProvider {
  async translate(): Promise<TranslationResult> {
    throw new LlmUnavailableError();
  }

  async styleTurn(): Promise<StyleResult> {
    throw new LlmUnavailableError();
  }
}
