import { z } from "zod";

/** Esquemas de respuesta del proveedor LLM. Cualquier desviación es un fallo del proveedor. */
export const TranslationResultSchema = z.object({
  command: z.string(),
  sourceLanguage: z.string().regex(/^[a-z]{2}$/),
  confidence: z.number().min(0).max(1),
  ambiguous: z.boolean(),
  /** Candidatas de desambiguación: comando en el idioma del juego y texto en el del jugador. */
  alternatives: z
    .array(
      z.object({
        command: z.string(),
        display: z.string(),
      }),
    )
    .default([]),
});
export type TranslationResult = z.infer<typeof TranslationResultSchema>;

export const GlossaryMappingSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  category: z.enum(["object", "character", "location", "state"]),
  forms: z.array(z.string()).default([]),
});
export const StyleResultSchema = z.object({
  text: z.string(),
  mappings: z.array(GlossaryMappingSchema).default([]),
});
export type StyleResult = z.infer<typeof StyleResultSchema>;
export type GlossaryMapping = z.infer<typeof GlossaryMappingSchema>;

export type ProviderErrorCode = "timeout" | "http_error" | "network" | "invalid_response";

/** Error al comunicar con el proveedor LLM (timeout, red, HTTP no OK o respuesta inválida). */
export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  /** Status HTTP cuando `code` es `"http_error"` (diagnóstico en la prueba de conexión). */
  readonly status?: number;
  constructor(code: ProviderErrorCode, message: string, status?: number) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

export interface TranslateContext {
  readonly gameLanguage: string;
  readonly playerLanguage: string;
  readonly recentOutput: string;
}

export interface StyleContext {
  readonly uiLanguage: string;
  readonly gameLanguage: string;
  readonly glossary: readonly GlossaryMapping[];
}

/** Interfaz única del proveedor LLM. Permite cambiar de proveedor sin tocar el dominio. */
export interface LlmProvider {
  translate(input: string, ctx: TranslateContext): Promise<TranslationResult>;
  styleTurn(
    raw: string,
    ctx: StyleContext,
    onToken?: (token: string) => void,
  ): Promise<StyleResult>;
}
