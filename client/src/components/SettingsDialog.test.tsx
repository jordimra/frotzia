/**
 * Diálogo de ajustes runtime (add-runtime-settings-dialog, 4.3): apertura inicializada con los
 * valores efectivos, avanzada oculta de primeras, guardado solo de campos sucios, cancelación sin
 * cambios, error del servidor sin cerrar ni perder valores y resultado de la prueba de conexión.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsDialog } from "./SettingsDialog.js";
import { dictFor } from "../i18n.js";
import { api, ApiError, type MySettings } from "../api.js";

vi.mock("../api.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api.js")>();
  return {
    ...actual,
    api: {
      getMySettings: vi.fn(),
      updateMySettings: vi.fn(),
      testLlmConnection: vi.fn(),
    },
  };
});

const dict = dictFor("en");

const SETTINGS: MySettings = {
  uiLanguage: "es",
  gamesDir: "",
  llm: {
    provider: "openai",
    baseUrl: "https://llm.example/v1",
    model: "model-x",
    timeoutMs: 15000,
    hasApiKey: true,
  },
  thresholds: {
    gameLangMinTextChars: 400,
    gameLangConfidence: 0.8,
    inputTranslationConfidence: 0.7,
  },
  quotas: { requestsPerMinute: 60, dailyTokenBudget: 1000000 },
};

afterEach(() => {
  cleanup();
  vi.mocked(api.getMySettings).mockReset();
  vi.mocked(api.updateMySettings).mockReset();
  vi.mocked(api.testLlmConnection).mockReset();
});

/** Renderiza el diálogo y espera a que cargue la configuración inicial. */
async function openDialog() {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(<SettingsDialog dict={dict} onSaved={onSaved} onCancel={onCancel} />);
  await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
  return { onSaved, onCancel };
}

describe("SettingsDialog", () => {
  it("abre con un formulario inicializado con los valores efectivos", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    const { onSaved } = await openDialog();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(dict.settings)).toBeTruthy();
    // Selectores e inputs con los valores efectivos de GET /me/settings.
    expect(within(dialog).getAllByRole("combobox")[0]).toHaveProperty("value", "es");
    expect(within(dialog).getByRole("combobox", { name: dict.settingsLlmProvider })).toHaveProperty(
      "value",
      "openai",
    );
    expect(within(dialog).getByLabelText(dict.settingsLlmBaseUrl)).toHaveProperty(
      "value",
      "https://llm.example/v1",
    );
    expect(within(dialog).getByLabelText(dict.settingsLlmModel)).toHaveProperty("value", "model-x");
    // La clave nunca se muestra: solo el placeholder según hasApiKey.
    expect(within(dialog).getByLabelText(dict.settingsLlmApiKey)).toHaveProperty(
      "placeholder",
      dict.settingsLlmApiKeyStored,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("sin clave guardada el placeholder lo indica", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue({
      ...SETTINGS,
      llm: { ...SETTINGS.llm, hasApiKey: false },
    });
    await openDialog();
    expect(screen.getByLabelText(dict.settingsLlmApiKey)).toHaveProperty(
      "placeholder",
      dict.settingsLlmApiKeyEmpty,
    );
  });

  it("la sección Avanzados está oculta de primeras y se despliega al pulsar", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    await openDialog();
    const details = screen.getByText(dict.settingsSectionAdvanced).closest("details");
    expect(details).toBeTruthy();
    // Oculta de primeras: sin atributo open; los campos avanzados cuelgan de ella.
    expect(details).not.toHaveProperty("open", true);
    const input = screen.getByLabelText(dict.settingsInputConfidence);
    expect(details?.contains(input)).toBe(true);
    fireEvent.click(screen.getByText(dict.settingsSectionAdvanced));
    expect(details).toHaveProperty("open", true);
  });

  it("guardar envía un único PATCH solo con los campos sucios", async () => {
    const next = { ...SETTINGS, llm: { ...SETTINGS.llm, model: "new-model" } };
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    vi.mocked(api.updateMySettings).mockResolvedValue(next);
    const { onSaved } = await openDialog();

    fireEvent.change(screen.getByLabelText(dict.settingsLlmModel), {
      target: { value: "new-model" },
    });
    // Cambio también en la interfaz: el patch debe llevar ambos grupos.
    fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "de" } });
    fireEvent.click(screen.getByRole("button", { name: dict.settingsSave }));

    await waitFor(() => expect(api.updateMySettings).toHaveBeenCalledTimes(1));
    expect(api.updateMySettings).toHaveBeenCalledWith({
      uiLanguage: "de",
      llm: { model: "new-model" },
    });
    // Guardado correcto: cierra el diálogo refrescando con lo devuelto.
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(next));
  });

  it("guardar sin cambios no envía PATCH y cierra con los valores actuales", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    const { onSaved } = await openDialog();
    fireEvent.click(screen.getByRole("button", { name: dict.settingsSave }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(SETTINGS));
    expect(api.updateMySettings).not.toHaveBeenCalled();
  });

  it("cancelar no modifica ningún ajuste", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    const { onCancel } = await openDialog();
    fireEvent.change(screen.getByLabelText(dict.settingsLlmModel), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: dict.cancel }));
    expect(onCancel).toHaveBeenCalled();
    expect(api.updateMySettings).not.toHaveBeenCalled();
  });

  it("un error 400 mantiene el diálogo abierto, muestra el mensaje y conserva lo escrito", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    vi.mocked(api.updateMySettings).mockRejectedValue(new ApiError(400, "invalid_settings"));
    const { onSaved } = await openDialog();

    fireEvent.change(screen.getByLabelText(dict.settingsLlmModel), {
      target: { value: "modelo-nuevo" },
    });
    fireEvent.change(screen.getByLabelText(dict.settingsGamesDir), {
      target: { value: "../otra" },
    });
    fireEvent.click(screen.getByRole("button", { name: dict.settingsSave }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(dict.errorInvalidSettings),
    );
    // El diálogo sigue abierto y no se pierde lo escrito (clave y carpeta incluidas).
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText(dict.settingsLlmModel)).toHaveProperty("value", "modelo-nuevo");
    expect(screen.getByLabelText(dict.settingsGamesDir)).toHaveProperty("value", "../otra");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("el campo de carpeta de juegos muestra la subcarpeta efectiva", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue({ ...SETTINGS, gamesDir: "clasics" });
    await openDialog();
    expect(screen.getByLabelText(dict.settingsGamesDir)).toHaveProperty("value", "clasics");
  });

  it("sin override el campo de carpeta se muestra vacío (raíz) con su ayuda", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    await openDialog();
    expect(screen.getByLabelText(dict.settingsGamesDir)).toHaveProperty("value", "");
    expect(screen.getByText(dict.settingsGamesDirHelp)).toBeTruthy();
  });

  it("gamesDir solo se manda si cambió: el nuevo valor lo fija en el patch", async () => {
    const next = { ...SETTINGS, gamesDir: "otras" };
    vi.mocked(api.getMySettings).mockResolvedValue({ ...SETTINGS, gamesDir: "clasics" });
    vi.mocked(api.updateMySettings).mockResolvedValue(next);
    const { onSaved } = await openDialog();

    fireEvent.change(screen.getByLabelText(dict.settingsGamesDir), {
      target: { value: "otras" },
    });
    fireEvent.click(screen.getByRole("button", { name: dict.settingsSave }));

    await waitFor(() => expect(api.updateMySettings).toHaveBeenCalledTimes(1));
    expect(api.updateMySettings).toHaveBeenCalledWith({ gamesDir: "otras" });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(next));
  });

  it("vaciar la carpeta de juegos manda null (vuelve a la raíz)", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue({ ...SETTINGS, gamesDir: "clasics" });
    vi.mocked(api.updateMySettings).mockResolvedValue({ ...SETTINGS, gamesDir: "" });
    await openDialog();

    fireEvent.change(screen.getByLabelText(dict.settingsGamesDir), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: dict.settingsSave }));

    await waitFor(() => expect(api.updateMySettings).toHaveBeenCalledWith({ gamesDir: null }));
  });

  it("la prueba de conexión envía los candidatos del formulario y muestra el resultado", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    vi.mocked(api.testLlmConnection).mockResolvedValue({ ok: false, reason: "timeout" });
    await openDialog();

    fireEvent.click(screen.getByRole("button", { name: dict.settingsTestConnection }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(dict.settingsTestTimeout),
    );
    // Candidatos del formulario (valores sin guardar) fusionados en el servidor.
    expect(api.testLlmConnection).toHaveBeenCalledWith({
      provider: "openai",
      baseUrl: "https://llm.example/v1",
      model: "model-x",
      timeoutMs: 15000,
    });
  });

  it("la prueba de conexión correcta muestra el resultado ok", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    vi.mocked(api.testLlmConnection).mockResolvedValue({ ok: true });
    await openDialog();
    fireEvent.click(screen.getByRole("button", { name: dict.settingsTestConnection }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(dict.settingsTestOk));
  });

  it("not_configured muestra su mensaje específico", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    vi.mocked(api.testLlmConnection).mockResolvedValue({ ok: false, reason: "not_configured" });
    await openDialog();
    fireEvent.click(screen.getByRole("button", { name: dict.settingsTestConnection }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(dict.settingsTestNotConfigured),
    );
  });

  it("http_error muestra su mensaje con el status", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    vi.mocked(api.testLlmConnection).mockResolvedValue({
      ok: false,
      reason: "http_error",
      status: 404,
    });
    await openDialog();
    fireEvent.click(screen.getByRole("button", { name: dict.settingsTestConnection }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        dict.settingsTestHttpError.replace("{status}", "404"),
      ),
    );
  });

  it("un error de red en la prueba se muestra como error sin cerrar el diálogo", async () => {
    vi.mocked(api.getMySettings).mockResolvedValue(SETTINGS);
    vi.mocked(api.testLlmConnection).mockRejectedValue(new Error("network"));
    await openDialog();
    fireEvent.click(screen.getByRole("button", { name: dict.settingsTestConnection }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(dict.errorGeneric));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
