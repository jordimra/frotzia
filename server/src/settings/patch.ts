import type { LlmProviderKind } from "../config.js";
import type {
  LlmSettingsOverride,
  QuotasOverride,
  SettingsOverride,
  ThresholdsOverride,
} from "./resolve.js";

/**
 * Semántica de guardado de los ajustes (add-runtime-settings-dialog, D4/D6): por campo,
 * `valor` = guardar override, `null` = eliminar el override (vuelve al valor por defecto),
 * ausente = sin cambios.
 */

export interface SettingsPatch {
  readonly llm?:
    | {
        readonly provider?: LlmProviderKind | null | undefined;
        readonly baseUrl?: string | null | undefined;
        readonly model?: string | null | undefined;
        readonly apiKey?: string | null | undefined;
        readonly timeoutMs?: number | null | undefined;
      }
    | undefined;
  readonly thresholds?:
    | {
        readonly gameLangMinTextChars?: number | null | undefined;
        readonly gameLangConfidence?: number | null | undefined;
        readonly inputTranslationConfidence?: number | null | undefined;
      }
    | undefined;
  readonly quotas?:
    | {
        readonly requestsPerMinute?: number | null | undefined;
        readonly dailyTokenBudget?: number | null | undefined;
      }
    | undefined;
  /** Carpeta de juegos: subcarpeta relativa la fija, `null` la elimina (raíz), ausente no cambia. */
  readonly gamesDir?: string | null | undefined;
}

type Changes<T> = Partial<Record<keyof T, T[keyof T] | null>>;

/** Aplica un grupo de cambios: `null` borra el campo, el resto lo fija; grupo vacío se descarta. */
function applyGroup<T extends object>(
  current: T | undefined,
  changes: Changes<T> | undefined,
): T | undefined {
  if (changes === undefined) return current;
  const next: Record<string, unknown> = { ...(current as Record<string, unknown> | undefined) };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete next[key];
    else if (value !== undefined) next[key] = value;
  }
  return Object.keys(next).length > 0 ? (next as T) : undefined;
}

/**
 * Aplica el patch sobre los ajustes guardados. Devuelve el resultado o `null` si no queda
 * ningún override (el usuario vuelve a comportarse con los valores por defecto del despliegue).
 */
export function applySettingsPatch(
  current: SettingsOverride | null | undefined,
  patch: SettingsPatch,
): SettingsOverride | null {
  const llm = applyGroup<LlmSettingsOverride>(
    current?.llm,
    patch.llm as Changes<LlmSettingsOverride>,
  );
  const thresholds = applyGroup<ThresholdsOverride>(
    current?.thresholds,
    patch.thresholds as Changes<ThresholdsOverride>,
  );
  const quotas = applyGroup<QuotasOverride>(
    current?.quotas,
    patch.quotas as Changes<QuotasOverride>,
  );
  // Campo de raíz (como uiLanguage en el usuario): `null` borra el override, cadena lo fija.
  let gamesDir = current?.gamesDir;
  if (patch.gamesDir === null) gamesDir = undefined;
  else if (patch.gamesDir !== undefined) gamesDir = patch.gamesDir;
  if (
    llm === undefined &&
    thresholds === undefined &&
    quotas === undefined &&
    gamesDir === undefined
  ) {
    return null;
  }
  return {
    ...(llm !== undefined ? { llm } : {}),
    ...(thresholds !== undefined ? { thresholds } : {}),
    ...(quotas !== undefined ? { quotas } : {}),
    ...(gamesDir !== undefined ? { gamesDir } : {}),
  };
}
