import type { AppConfig, LlmConfig, LlmProviderKind } from "../config.js";

/**
 * Resolución de la configuración efectiva de un usuario (add-runtime-settings-dialog, D2/D5).
 * Funciones puras: el override del usuario se mezcla campo a campo sobre los valores por
 * defecto del despliegue (variables de entorno). Campo ausente = sin override.
 */

/** Timeout por defecto cuando el despliegue no define LLM_TIMEOUT_MS. */
export const DEFAULT_LLM_TIMEOUT_MS = 15_000;

/** Overrides de conexión LLM guardados por el usuario (sin null: la ausencia es "sin override"). */
export interface LlmSettingsOverride {
  readonly provider?: LlmProviderKind;
  readonly baseUrl?: string;
  readonly model?: string;
  /** Secreto: nunca se expone en respuestas ni logs (user-runtime-settings). */
  readonly apiKey?: string;
  readonly timeoutMs?: number;
}

export interface ThresholdsOverride {
  readonly gameLangMinTextChars?: number;
  readonly gameLangConfidence?: number;
  readonly inputTranslationConfidence?: number;
}

export interface QuotasOverride {
  readonly requestsPerMinute?: number;
  readonly dailyTokenBudget?: number;
}

/** Documento de ajustes de un usuario: grupos opcionales de overrides más la carpeta de juegos. */
export interface SettingsOverride {
  readonly llm?: LlmSettingsOverride;
  readonly thresholds?: ThresholdsOverride;
  readonly quotas?: QuotasOverride;
  /**
   * Subcarpeta relativa de la raíz de juegos (add-configurable-games-folder, D2). Ausente o
   * cadena vacía: la raíz entera.
   */
  readonly gamesDir?: string;
}

/** Valores por defecto del despliegue sobre los que se resuelve cada campo. */
export interface SettingsDefaults {
  readonly llm: LlmConfig | null;
  readonly thresholds: AppConfig["thresholds"];
  readonly quotas: { readonly requestsPerMinute: number; readonly dailyTokenBudget: number };
}

export interface EffectiveSettings {
  /** Configuración LLM completa o null (sin LLM efectivo para el usuario). */
  readonly llm: LlmConfig | null;
  /** Subcarpeta de juegos efectiva; cadena vacía = raíz de juegos entera (D2). */
  readonly gamesDir: string;
  readonly thresholds: {
    readonly gameLangMinTextChars: number;
    readonly gameLangConfidence: number;
    readonly inputTranslationConfidence: number;
  };
  readonly quotas: { readonly requestsPerMinute: number; readonly dailyTokenBudget: number };
}

/** Proveedor efectivo: override del usuario, valor de despliegue o `openai` por defecto. */
export function effectiveProvider(
  defaults: LlmConfig | null,
  override: LlmSettingsOverride | undefined,
): LlmProviderKind {
  return override?.provider ?? defaults?.provider ?? "openai";
}

/**
 * Clave de API efectiva (regla D5): la clave del usuario manda; la clave del despliegue solo se
 * aplica si el usuario NO ha sobrescrito ni el proveedor ni la URL (si no, la clave del
 * despliegue viajaría hacia un endpoint elegido por el usuario). Ollama nunca la necesita.
 */
export function effectiveApiKey(
  defaults: LlmConfig | null,
  override: LlmSettingsOverride | undefined,
): string | undefined {
  if (effectiveProvider(defaults, override) !== "openai") return undefined;
  const overridesConnection = override?.provider !== undefined || override?.baseUrl !== undefined;
  return override?.apiKey ?? (overridesConnection ? undefined : defaults?.apiKey);
}

/**
 * Configuración LLM efectiva completa o null. Un grupo incompleto (falta URL o modelo) equivale a
 * "sin LLM": el usuario recibe el comportamiento de LLM inactivo. `openai` sin clave es válido
 * (relays locales que no requieren autenticación): las llamadas se realizan sin credenciales
 * (allow-keyless-openai-provider, D1).
 */
export function resolveLlm(
  defaults: LlmConfig | null,
  override: LlmSettingsOverride | undefined,
): LlmConfig | null {
  const provider = effectiveProvider(defaults, override);
  const baseUrl = override?.baseUrl ?? defaults?.baseUrl;
  const model = override?.model ?? defaults?.model;
  const timeoutMs = override?.timeoutMs ?? defaults?.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS;
  const apiKey = effectiveApiKey(defaults, override);
  if (baseUrl === undefined || model === undefined) return null;
  return {
    provider,
    baseUrl,
    model,
    ...(apiKey !== undefined ? { apiKey } : {}),
    timeoutMs,
  };
}

/** Ajustes efectivos de un usuario: override campo a campo sobre los defaults del despliegue. */
export function effectiveSettings(
  defaults: SettingsDefaults,
  override: SettingsOverride | null | undefined,
): EffectiveSettings {
  return {
    llm: resolveLlm(defaults.llm, override?.llm),
    // El default de la carpeta de juegos es la raíz entera: no es un valor del despliegue.
    gamesDir: override?.gamesDir ?? "",
    thresholds: {
      gameLangMinTextChars:
        override?.thresholds?.gameLangMinTextChars ?? defaults.thresholds.gameLangMinTextChars,
      gameLangConfidence:
        override?.thresholds?.gameLangConfidence ?? defaults.thresholds.gameLangConfidence,
      inputTranslationConfidence:
        override?.thresholds?.inputTranslationConfidence ??
        defaults.thresholds.inputTranslationConfidence,
    },
    quotas: {
      requestsPerMinute: override?.quotas?.requestsPerMinute ?? defaults.quotas.requestsPerMinute,
      dailyTokenBudget: override?.quotas?.dailyTokenBudget ?? defaults.quotas.dailyTokenBudget,
    },
  };
}
