/**
 * Contratos de los ajustes runtime del usuario (add-runtime-settings-dialog) y de la prueba de
 * conexión LLM (distinguish-llm-test-failures). La clave de API nunca se expone: solo `hasApiKey`.
 */
import { z } from "zod";

/** Proveedor LLM disponible en el diálogo de ajustes. */
export const llmProviderKindSchema = z.enum(["openai", "ollama"]);

export type LlmProviderKind = z.infer<typeof llmProviderKindSchema>;

/** Vista de ajustes (GET/PATCH /me/settings): valores efectivos + `hasApiKey`. */
export const settingsViewSchema = z.object({
  uiLanguage: z.string(),
  llm: z.object({
    provider: llmProviderKindSchema,
    baseUrl: z.string().nullable(),
    model: z.string().nullable(),
    timeoutMs: z.number(),
    hasApiKey: z.boolean(),
  }),
  thresholds: z.object({
    gameLangMinTextChars: z.number(),
    gameLangConfidence: z.number(),
    inputTranslationConfidence: z.number(),
  }),
  quotas: z.object({
    requestsPerMinute: z.number(),
    dailyTokenBudget: z.number(),
  }),
});

export type SettingsView = z.infer<typeof settingsViewSchema>;

/**
 * Parche de ajustes: por campo, valor = guardar override, `null` = eliminar el override (vuelve al
 * valor del despliegue), ausente = sin cambios.
 */
export const settingsPatchSchema = z.object({
  uiLanguage: z.string().optional(),
  llm: z
    .object({
      provider: llmProviderKindSchema.nullable().optional(),
      baseUrl: z.string().nullable().optional(),
      model: z.string().nullable().optional(),
      apiKey: z.string().nullable().optional(),
      timeoutMs: z.number().nullable().optional(),
    })
    .optional(),
  thresholds: z
    .object({
      gameLangMinTextChars: z.number().nullable().optional(),
      gameLangConfidence: z.number().nullable().optional(),
      inputTranslationConfidence: z.number().nullable().optional(),
    })
    .optional(),
  quotas: z
    .object({
      requestsPerMinute: z.number().nullable().optional(),
      dailyTokenBudget: z.number().nullable().optional(),
    })
    .optional(),
});

export type SettingsPatchPayload = z.infer<typeof settingsPatchSchema>;

/** Candidatos de la prueba de conexión: valores sin guardar, todos opcionales. */
export const llmTestCandidateSchema = z.object({
  provider: llmProviderKindSchema.optional(),
  baseUrl: z.string().optional(),
  model: z.string().optional(),
  apiKey: z.string().optional(),
  timeoutMs: z.number().optional(),
});

export type LlmTestCandidate = z.infer<typeof llmTestCandidateSchema>;

export const llmTestReasonSchema = z.enum([
  "not_configured",
  "unreachable",
  "timeout",
  "http_error",
  "invalid_response",
]);

export type LlmTestReason = z.infer<typeof llmTestReasonSchema>;

/**
 * Resultado de la prueba de conexión: éxito o fallo tipificado (sin secretos). `status` solo
 * acompaña a `http_error` (distinguish-llm-test-failures, D3).
 */
export const llmTestOutcomeSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    reason: z.enum(["not_configured", "unreachable", "timeout", "invalid_response"]),
  }),
  z.object({ ok: z.literal(false), reason: z.literal("http_error"), status: z.number() }),
]);

export type LlmTestOutcome = z.infer<typeof llmTestOutcomeSchema>;
