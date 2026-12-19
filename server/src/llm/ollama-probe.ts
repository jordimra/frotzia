export type OllamaProbeResult = "ok" | "model_missing" | "unreachable";

export interface OllamaProbeOptions {
  /** Raíz del servidor o URL de /api/chat (como en LLM_BASE_URL). */
  readonly baseUrl: string;
  readonly model: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

/** Raíz del servidor Ollama a partir de LLM_BASE_URL (quita /api/chat si está). */
export function ollamaRootUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "").replace(/\/api\/chat$/, "");
}

/**
 * Consulta GET /api/tags para saber si el servidor responde y si el modelo está descargado.
 * Compara el nombre tal cual y con el sufijo `:latest`. Nunca lanza.
 */
export async function probeOllama(opts: OllamaProbeOptions): Promise<OllamaProbeResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(`${ollamaRootUrl(opts.baseUrl)}/api/tags`, {
      signal: AbortSignal.timeout(opts.timeoutMs ?? 2000),
    });
  } catch {
    return "unreachable";
  }
  if (!res.ok) return "unreachable";

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return "unreachable";
  }
  const models = (body as { models?: unknown }).models;
  if (!Array.isArray(models)) return "model_missing";

  const names = models
    .map((m) => (m as { name?: unknown }).name)
    .filter((n): n is string => typeof n === "string");
  const bare = opts.model.endsWith(":latest") ? opts.model.slice(0, -":latest".length) : opts.model;
  const candidates = new Set([bare, `${bare}:latest`]);
  return names.some((n) => candidates.has(n)) ? "ok" : "model_missing";
}
