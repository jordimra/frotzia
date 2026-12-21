import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  api,
  ApiError,
  type LlmTestOutcome,
  type MySettings,
  type SettingsPatchPayload,
} from "../api.js";
import { UI_LANGUAGES, type Dict } from "../i18n.js";
import { ModalShell } from "./ModalShell.js";

interface Props {
  readonly dict: Dict;
  /** Guardado correcto: cierra el diálogo y refresca la sesión con los ajustes devueltos. */
  readonly onSaved: (settings: MySettings) => void;
  /** Cancelar o cerrar: no modifica ningún ajuste. */
  readonly onCancel: () => void;
}

/** Estado del formulario: los numéricos se manejan como texto para permitir campos en edición. */
interface FormState {
  readonly uiLanguage: string;
  readonly provider: "openai" | "ollama";
  readonly baseUrl: string;
  readonly model: string;
  /** Vacío siempre: el servidor nunca devuelve la clave. Un valor escrito es una clave nueva. */
  readonly apiKey: string;
  readonly timeoutMs: string;
  readonly gameLangMinTextChars: string;
  readonly gameLangConfidence: string;
  readonly inputTranslationConfidence: string;
  readonly requestsPerMinute: string;
  readonly dailyTokenBudget: string;
}

function formFrom(settings: MySettings): FormState {
  return {
    uiLanguage: settings.uiLanguage,
    provider: settings.llm.provider,
    baseUrl: settings.llm.baseUrl ?? "",
    model: settings.llm.model ?? "",
    apiKey: "",
    timeoutMs: String(settings.llm.timeoutMs),
    gameLangMinTextChars: String(settings.thresholds.gameLangMinTextChars),
    gameLangConfidence: String(settings.thresholds.gameLangConfidence),
    inputTranslationConfidence: String(settings.thresholds.inputTranslationConfidence),
    requestsPerMinute: String(settings.quotas.requestsPerMinute),
    dailyTokenBudget: String(settings.quotas.dailyTokenBudget),
  };
}

/** Payload mutable del builder de parches (SettingsPatchPayload es readonly). */
interface MutablePatch {
  uiLanguage?: string;
  llm?: {
    provider?: "openai" | "ollama";
    baseUrl?: string;
    model?: string;
    apiKey?: string;
    timeoutMs?: number;
  };
  thresholds?: {
    gameLangMinTextChars?: number;
    gameLangConfidence?: number;
    inputTranslationConfidence?: number;
  };
  quotas?: {
    requestsPerMinute?: number;
    dailyTokenBudget?: number;
  };
}

/**
 * Payload con únicamente los campos modificados (dirty tracking contra los valores iniciales, D6):
 * mandar todos los campos convertiría cada valor en override y el usuario dejaría de recibir los
 * cambios futuros de los defaults del despliegue.
 */
function buildPatch(initial: FormState, form: FormState): SettingsPatchPayload {
  const patch: MutablePatch = {};
  if (form.uiLanguage !== initial.uiLanguage) patch.uiLanguage = form.uiLanguage;

  const llm: NonNullable<MutablePatch["llm"]> = {};
  if (form.provider !== initial.provider) llm.provider = form.provider;
  if (form.baseUrl !== initial.baseUrl) llm.baseUrl = form.baseUrl;
  if (form.model !== initial.model) llm.model = form.model;
  if (form.apiKey !== "") llm.apiKey = form.apiKey;
  if (form.timeoutMs !== initial.timeoutMs) llm.timeoutMs = Number(form.timeoutMs);
  if (Object.keys(llm).length > 0) patch.llm = llm;

  const thresholds: NonNullable<MutablePatch["thresholds"]> = {};
  if (form.gameLangMinTextChars !== initial.gameLangMinTextChars) {
    thresholds.gameLangMinTextChars = Number(form.gameLangMinTextChars);
  }
  if (form.gameLangConfidence !== initial.gameLangConfidence) {
    thresholds.gameLangConfidence = Number(form.gameLangConfidence);
  }
  if (form.inputTranslationConfidence !== initial.inputTranslationConfidence) {
    thresholds.inputTranslationConfidence = Number(form.inputTranslationConfidence);
  }
  if (Object.keys(thresholds).length > 0) patch.thresholds = thresholds;

  const quotas: NonNullable<MutablePatch["quotas"]> = {};
  if (form.requestsPerMinute !== initial.requestsPerMinute) {
    quotas.requestsPerMinute = Number(form.requestsPerMinute);
  }
  if (form.dailyTokenBudget !== initial.dailyTokenBudget) {
    quotas.dailyTokenBudget = Number(form.dailyTokenBudget);
  }
  if (Object.keys(quotas).length > 0) patch.quotas = quotas;

  return patch;
}

/** Mensaje de error del diálogo: el 400 del servidor tiene texto propio; el resto, genérico. */
function errorText(dict: Dict, err: unknown): string {
  if (err instanceof ApiError && err.code === "invalid_settings") return dict.errorInvalidSettings;
  return dict.errorGeneric;
}

/** Mensaje del resultado de la prueba de conexión según el motivo tipificado (sin secretos). */
function testOutcomeText(dict: Dict, outcome: LlmTestOutcome): string {
  if (outcome.ok) return dict.settingsTestOk;
  switch (outcome.reason) {
    case "not_configured":
      return dict.settingsTestNotConfigured;
    case "unreachable":
      return dict.settingsTestUnreachable;
    case "timeout":
      return dict.settingsTestTimeout;
    case "http_error":
      return dict.settingsTestHttpError.replace("{status}", String(outcome.status));
    case "invalid_response":
      return dict.settingsTestInvalidResponse;
  }
}

type TestState =
  | { readonly kind: "idle" }
  | { readonly kind: "testing" }
  | { readonly kind: "done"; readonly outcome: LlmTestOutcome };

/**
 * Diálogo modal de ajustes runtime (add-runtime-settings-dialog, D8): secciones Interfaz, LLM y
 * Avanzados (plegable, oculta de primeras). Se inicializa con los valores efectivos de
 * `GET /me/settings`, guarda solo los campos sucios en un único `PATCH` y muestra los errores del
 * servidor sin cerrarse ni perder lo escrito (clave incluida). Las filas comparten una columna de
 * etiqueta fija (`w-64`) para alinear todos los controles (fix-new-game-options-and-dialog-alignment).
 */
export function SettingsDialog({ dict, onSaved, onCancel }: Props) {
  const [settings, setSettings] = useState<MySettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: "idle" });

  // Altura clavada de la zona de secciones: al desplegar «Avanzado» el modal no crece, el
  // contenido se desplaza dentro de la altura que tenía la zona en colapsado.
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [sectionsHeight, setSectionsHeight] = useState<number | null>(null);
  const sectionsRef = useRef<HTMLDivElement | null>(null);

  // Con la sección plegada se mide la altura real de la zona (offsetHeight respeta el tope
  // viewport si lo hubiera) para clavarla al desplegarla. Se vuelve a medir cuando cambia el
  // formulario cargado: en el montaje la zona aún no está renderizada.
  useLayoutEffect(() => {
    if (!advancedOpen && sectionsRef.current !== null) {
      setSectionsHeight(sectionsRef.current.offsetHeight);
    }
  }, [advancedOpen, settings]);

  useEffect(() => {
    let cancelled = false;
    api
      .getMySettings()
      .then((s) => {
        if (cancelled) return;
        setSettings(s);
        setForm(formFrom(s));
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(errorText(dict, err));
      });
    return () => {
      cancelled = true;
    };
  }, [dict]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]): void {
    setForm((f) => (f === null ? f : { ...f, [key]: value }));
  }

  async function save(): Promise<void> {
    if (settings === null || form === null) return;
    setSaving(true);
    setError(null);
    try {
      const patch = buildPatch(formFrom(settings), form);
      const next = Object.keys(patch).length > 0 ? await api.updateMySettings(patch) : settings;
      onSaved(next);
    } catch (err) {
      // El diálogo permanece abierto y no se pierde lo escrito (clave incluida).
      setError(errorText(dict, err));
    } finally {
      setSaving(false);
    }
  }

  async function testConnection(): Promise<void> {
    if (form === null) return;
    setTest({ kind: "testing" });
    setError(null);
    try {
      const outcome = await api.testLlmConnection({
        provider: form.provider,
        ...(form.baseUrl !== "" ? { baseUrl: form.baseUrl } : {}),
        ...(form.model !== "" ? { model: form.model } : {}),
        ...(form.apiKey !== "" ? { apiKey: form.apiKey } : {}),
        ...(form.timeoutMs !== "" ? { timeoutMs: Number(form.timeoutMs) } : {}),
      });
      setTest({ kind: "done", outcome });
    } catch (err) {
      // Error de validación (400) o de red: se muestra como error sin cerrar el diálogo.
      // unreachable/timeout/invalid_response llegan como { ok: false } con 200, no por esta vía.
      setTest({ kind: "idle" });
      setError(errorText(dict, err));
    }
  }

  const testing = test.kind === "testing";

  // Panel compacto: el ancho se reduce a la mitad del panel compartido (max-w-md = 28rem) y la
  // altura se ajusta al contenido, de modo que la sección «Avanzado» colapsada cabe sin zona
  // vacía (el formulario conserva su scroll interno si el contenido excede el viewport).
  return (
    <ModalShell titleId="settings-title" title={dict.settings} onEscape={onCancel} compact>
      {loadError !== null && (
        <p role="alert" className="m-0 shrink-0 text-sm text-red-700">
          {loadError}
        </p>
      )}
      {form !== null && settings !== null && (
        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {/* Zona de secciones: en colapsado su altura es la natural (con tope viewport de
              seguridad); al desplegar «Avanzado» se clava la altura medida en colapsado y el
              contenido se desplaza dentro, sin crecer el modal. */}
          <div
            ref={sectionsRef}
            className="flex max-h-[50dvh] min-h-0 flex-1 flex-col gap-4 overflow-y-auto"
            style={
              advancedOpen && sectionsHeight !== null ? { maxHeight: sectionsHeight } : undefined
            }
          >
            <section className="flex flex-col gap-2">
              <h3 className="m-0 text-sm font-medium text-zinc-800">
                {dict.settingsSectionInterface}
              </h3>
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <span className="w-64 shrink-0">{dict.uiLanguage}</span>
                <select
                  className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                  value={form.uiLanguage}
                  onChange={(e) => set("uiLanguage", e.target.value)}
                >
                  {UI_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="m-0 text-sm font-medium text-zinc-800">{dict.settingsSectionLlm}</h3>
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <span className="w-64 shrink-0">{dict.settingsLlmProvider}</span>
                <select
                  className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                  value={form.provider}
                  onChange={(e) => set("provider", e.target.value as "openai" | "ollama")}
                >
                  <option value="openai">openai</option>
                  <option value="ollama">ollama</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <span className="w-64 shrink-0">{dict.settingsLlmBaseUrl}</span>
                <input
                  className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                  type="url"
                  value={form.baseUrl}
                  onChange={(e) => set("baseUrl", e.target.value)}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <span className="w-64 shrink-0">{dict.settingsLlmModel}</span>
                <input
                  className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                  type="text"
                  value={form.model}
                  onChange={(e) => set("model", e.target.value)}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <span className="w-64 shrink-0">{dict.settingsLlmApiKey}</span>
                <input
                  className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                  type="password"
                  value={form.apiKey}
                  placeholder={
                    settings.llm.hasApiKey
                      ? dict.settingsLlmApiKeyStored
                      : dict.settingsLlmApiKeyEmpty
                  }
                  onChange={(e) => set("apiKey", e.target.value)}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <span className="w-64 shrink-0">{dict.settingsLlmTimeout}</span>
                <input
                  className="w-28 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                  type="number"
                  min={1}
                  value={form.timeoutMs}
                  onChange={(e) => set("timeoutMs", e.target.value)}
                />
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void testConnection()}
                  className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                >
                  {dict.settingsTestConnection}
                </button>
                {test.kind !== "idle" && (
                  <span role="status" className="text-sm text-zinc-600">
                    {test.kind === "testing"
                      ? dict.settingsTestTesting
                      : testOutcomeText(dict, test.outcome)}
                  </span>
                )}
              </div>
            </section>

            <details className="rounded-md border border-zinc-200 p-2">
              {/* El estado se sigue por el click del summary (ratón y teclado activan el mismo
                  click): `onToggle` no se dispara en jsdom y se quiere una única fuente. */}
              <summary
                className="cursor-pointer text-sm font-medium text-zinc-800"
                onClick={() => setAdvancedOpen((v) => !v)}
              >
                {dict.settingsSectionAdvanced}
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                <label className="flex items-center gap-2 text-sm text-zinc-700">
                  <span className="w-64 shrink-0">{dict.settingsGameLangMinText}</span>
                  <input
                    className="w-28 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                    type="number"
                    min={1}
                    value={form.gameLangMinTextChars}
                    onChange={(e) => set("gameLangMinTextChars", e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-zinc-700">
                  <span className="w-64 shrink-0">{dict.settingsGameLangConfidence}</span>
                  <input
                    className="w-28 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={form.gameLangConfidence}
                    onChange={(e) => set("gameLangConfidence", e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-zinc-700">
                  <span className="w-64 shrink-0">{dict.settingsInputConfidence}</span>
                  <input
                    className="w-28 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={form.inputTranslationConfidence}
                    onChange={(e) => set("inputTranslationConfidence", e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-zinc-700">
                  <span className="w-64 shrink-0">{dict.settingsRequestsPerMinute}</span>
                  <input
                    className="w-28 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                    type="number"
                    min={1}
                    value={form.requestsPerMinute}
                    onChange={(e) => set("requestsPerMinute", e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-zinc-700">
                  <span className="w-64 shrink-0">{dict.settingsDailyTokenBudget}</span>
                  <input
                    className="w-28 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                    type="number"
                    min={1}
                    value={form.dailyTokenBudget}
                    onChange={(e) => set("dailyTokenBudget", e.target.value)}
                  />
                </label>
              </div>
            </details>

            {error !== null && (
              <p role="alert" className="m-0 text-sm text-red-700">
                {error}
              </p>
            )}
          </div>

          <div className="flex shrink-0 justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
            >
              {dict.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              aria-busy={saving}
              className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
            >
              {dict.settingsSave}
            </button>
          </div>
        </form>
      )}
      {settings === null && loadError === null && (
        <p role="status" className="m-0 text-sm text-zinc-500">
          …
        </p>
      )}
    </ModalShell>
  );
}
