import type { LlmConfig } from "../config.js";
import { createOllamaProvider } from "./ollama-provider.js";
import { createOpenAiCompatibleProvider } from "./openai-compatible.js";
import type { LlmProvider } from "./provider.js";

export interface CreateProviderOptions {
  readonly onUsage?: (totalTokens: number) => void;
  readonly fetchImpl?: typeof fetch;
  /** Tope de tokens de la respuesta (solo openai-compatible; prueba de conexión mínima). */
  readonly maxTokens?: number;
}

/** Construye el adaptador LlmProvider según `LLM_PROVIDER` (openai por defecto u ollama). */
export function createProviderFor(llm: LlmConfig, opts: CreateProviderOptions = {}): LlmProvider {
  const common = {
    baseUrl: llm.baseUrl,
    model: llm.model,
    timeoutMs: llm.timeoutMs,
    ...(opts.onUsage ? { onUsage: opts.onUsage } : {}),
    ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
  };
  if (llm.provider === "ollama") {
    return createOllamaProvider({
      ...common,
      ...(llm.apiKey !== undefined ? { apiKey: llm.apiKey } : {}),
    });
  }
  return createOpenAiCompatibleProvider({
    ...common,
    // Sin clave el proveedor llama sin credenciales (relay local sin autenticación).
    ...(llm.apiKey !== undefined ? { apiKey: llm.apiKey } : {}),
    ...(opts.maxTokens !== undefined ? { maxTokens: opts.maxTokens } : {}),
  });
}
