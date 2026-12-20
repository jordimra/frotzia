/**
 * Resolución efectiva de ajustes por usuario (add-runtime-settings-dialog, D2/D5): el override
 * se mezcla campo a campo sobre los defaults del despliegue y la clave de entorno solo se aplica
 * si el usuario no ha sobrescrito ni el proveedor ni la URL.
 */
import { describe, expect, it } from "vitest";
import type { LlmConfig } from "../src/config.js";
import {
  applySettingsPatch,
  effectiveApiKey,
  effectiveProvider,
  effectiveSettings,
  resolveLlm,
  type SettingsDefaults,
} from "../src/settings/index.js";

const LLM: LlmConfig = {
  provider: "openai",
  baseUrl: "https://llm.example/v1",
  model: "model-x",
  apiKey: "env-key",
  timeoutMs: 15_000,
};

const THRESHOLDS = {
  gameLangMinTextChars: 400,
  gameLangConfidence: 0.8,
  inputTranslationConfidence: 0.7,
};
const QUOTAS = { requestsPerMinute: 20, dailyTokenBudget: 1_000_000 };

const defaults: SettingsDefaults = { llm: LLM, thresholds: THRESHOLDS, quotas: QUOTAS };
const noLlm: SettingsDefaults = { llm: null, thresholds: THRESHOLDS, quotas: QUOTAS };

describe("effectiveSettings", () => {
  it("usuario sin overrides aplica los valores por defecto del despliegue", () => {
    const eff = effectiveSettings(defaults, null);
    expect(eff.llm).toEqual(LLM);
    expect(eff.thresholds).toEqual(THRESHOLDS);
    expect(eff.quotas).toEqual(QUOTAS);
  });

  it("override de modelo mantiene la clave del entorno (openai)", () => {
    const eff = effectiveSettings(defaults, { llm: { model: "otro-modelo" } });
    expect(eff.llm).toEqual({ ...LLM, model: "otro-modelo" });
  });

  it("override de URL sin clave con openai es válido: LLM activo sin credenciales", () => {
    const eff = effectiveSettings(defaults, { llm: { baseUrl: "https://propio.example/v1" } });
    // D5 conservado: sin override de conexión no hay clave, pero openai sin clave ya no se rechaza.
    expect(eff.llm).toEqual({
      provider: "openai",
      baseUrl: "https://propio.example/v1",
      model: "model-x",
      timeoutMs: 15_000,
    });
    expect("apiKey" in (eff.llm ?? {})).toBe(false);
  });

  it("override de URL con clave del usuario la usa", () => {
    const eff = effectiveSettings(defaults, {
      llm: { baseUrl: "https://propio.example/v1", apiKey: "user-key" },
    });
    expect(eff.llm).toMatchObject({ baseUrl: "https://propio.example/v1", apiKey: "user-key" });
  });

  it("ollama no necesita clave", () => {
    const eff = effectiveSettings(defaults, {
      llm: { provider: "ollama", baseUrl: "http://127.0.0.1:11434", model: "gemma4:e2b" },
    });
    expect(eff.llm).toEqual({
      provider: "ollama",
      baseUrl: "http://127.0.0.1:11434",
      model: "gemma4:e2b",
      timeoutMs: 15_000,
    });
    expect("apiKey" in (eff.llm ?? {})).toBe(false);
  });

  it("grupo LLM incompleto resuelve a null", () => {
    // Servidor sin LLM y override parcial: sin URL no hay configuración efectiva.
    expect(effectiveSettings(noLlm, { llm: { model: "x" } }).llm).toBeNull();
    // Servidor con LLM y override que elimina la URL efectiva no es posible por patch, pero un
    // override de proveedor openai sin URL ni modelo tampoco resuelve.
    expect(resolveLlm(null, { provider: "openai", apiKey: "k" })).toBeNull();
  });

  it("openai sin clave con URL y modelo es configuración válida sin credenciales", () => {
    // Relay local que no pide clave (allow-keyless-openai-provider): configuración completa.
    const eff = effectiveSettings(noLlm, {
      llm: { baseUrl: "http://relay.local/v1", model: "relay-modelo" },
    });
    expect(eff.llm).toEqual({
      provider: "openai",
      baseUrl: "http://relay.local/v1",
      model: "relay-modelo",
      timeoutMs: 15_000,
    });
    expect("apiKey" in (eff.llm ?? {})).toBe(false);
  });

  it("openai sin URL o sin modelo sigue sin configuración efectiva", () => {
    expect(resolveLlm(null, { provider: "openai", model: "m" })).toBeNull();
    expect(resolveLlm(null, { provider: "openai", baseUrl: "https://x/v1" })).toBeNull();
  });

  it("usuario con LLM propio en servidor sin LLM resuelve su configuración completa", () => {
    const eff = effectiveSettings(noLlm, {
      llm: {
        baseUrl: "https://llm.example/v1",
        model: "model-x",
        apiKey: "user-key",
        timeoutMs: 5000,
      },
    });
    expect(eff.llm).toEqual({
      provider: "openai",
      baseUrl: "https://llm.example/v1",
      model: "model-x",
      apiKey: "user-key",
      timeoutMs: 5000,
    });
  });

  it("override de proveedor o URL bloquea la clave del entorno (D5)", () => {
    // Cambiar solo el proveedor a openai (siendo ya openai) no da derecho a la clave de entorno.
    expect(effectiveApiKey(LLM, { provider: "openai" })).toBeUndefined();
    expect(effectiveApiKey(LLM, { baseUrl: "https://otro.example/v1" })).toBeUndefined();
    // Sin sobrescribir conexión, la clave del despliegue sigue siendo efectiva.
    expect(effectiveApiKey(LLM, { model: "m" })).toBe("env-key");
    expect(effectiveApiKey(LLM, { timeoutMs: 1000 })).toBe("env-key");
  });

  it("effectiveProvider: override, despliegue y default openai", () => {
    expect(effectiveProvider(LLM, undefined)).toBe("openai");
    expect(effectiveProvider(LLM, { provider: "ollama" })).toBe("ollama");
    expect(effectiveProvider(null, undefined)).toBe("openai");
    expect(effectiveProvider(null, { provider: "ollama" })).toBe("ollama");
  });

  it("umbrales y cuotas: override campo a campo y vuelta al default", () => {
    const eff = effectiveSettings(defaults, {
      thresholds: { inputTranslationConfidence: 0.95 },
      quotas: { requestsPerMinute: 100 },
    });
    expect(eff.thresholds).toEqual({
      gameLangMinTextChars: 400,
      gameLangConfidence: 0.8,
      inputTranslationConfidence: 0.95,
    });
    expect(eff.quotas).toEqual({ requestsPerMinute: 100, dailyTokenBudget: 1_000_000 });
  });

  it("override de timeout sobre un usuario sin LLM no crea configuración efectiva", () => {
    const eff = effectiveSettings(noLlm, { llm: { timeoutMs: 5000 } });
    expect(eff.llm).toBeNull();
  });

  it("gamesDir: sin override es la raíz y con override es la subcarpeta (add-configurable-games-folder)", () => {
    expect(effectiveSettings(defaults, null).gamesDir).toBe("");
    expect(effectiveSettings(defaults, { gamesDir: "clasics" }).gamesDir).toBe("clasics");
    // El override de la carpeta no afecta a los demás grupos.
    expect(effectiveSettings(defaults, { gamesDir: "clasics" }).llm).toEqual(LLM);
  });
});

describe("applySettingsPatch", () => {
  it("fija campos nuevos y conserva los existentes", () => {
    const current = {
      llm: { model: "a", timeoutMs: 1000 },
      thresholds: { gameLangConfidence: 0.9 },
    };
    const next = applySettingsPatch(current, { llm: { model: "b", apiKey: "k" } });
    expect(next).toEqual({
      llm: { model: "b", apiKey: "k", timeoutMs: 1000 },
      thresholds: { gameLangConfidence: 0.9 },
    });
  });

  it("null elimina el override del campo", () => {
    const current = { llm: { model: "a", baseUrl: "https://x" } };
    expect(applySettingsPatch(current, { llm: { model: null } })).toEqual({
      llm: { baseUrl: "https://x" },
    });
  });

  it("eliminar todos los campos devuelve null (vuelve a los defaults)", () => {
    const current = { llm: { model: "a" }, quotas: { requestsPerMinute: 5 } };
    expect(
      applySettingsPatch(current, { llm: { model: null }, quotas: { requestsPerMinute: null } }),
    ).toBeNull();
  });

  it("campo ausente es sin cambios; grupo inexistente con valores se crea", () => {
    expect(applySettingsPatch(null, { llm: { model: "a" } })).toEqual({ llm: { model: "a" } });
    expect(applySettingsPatch({ llm: { model: "a" } }, {})).toEqual({ llm: { model: "a" } });
  });

  it("gamesDir: se fija, se conserva y `null` lo elimina (vuelve a la raíz)", () => {
    expect(applySettingsPatch(null, { gamesDir: "clasics" })).toEqual({ gamesDir: "clasics" });
    expect(applySettingsPatch({ gamesDir: "clasics" }, { gamesDir: "otras" })).toEqual({
      gamesDir: "otras",
    });
    expect(
      applySettingsPatch({ gamesDir: "clasics", llm: { model: "a" } }, { gamesDir: null }),
    ).toEqual({
      llm: { model: "a" },
    });
    // Eliminar el último override devuelve a los defaults del despliegue.
    expect(applySettingsPatch({ gamesDir: "clasics" }, { gamesDir: null })).toBeNull();
    // Ausente: sin cambios.
    expect(applySettingsPatch({ gamesDir: "clasics" }, {})).toEqual({ gamesDir: "clasics" });
  });
});
