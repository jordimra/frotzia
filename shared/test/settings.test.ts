import { describe, it } from "vitest";
import {
  llmTestCandidateSchema,
  llmTestOutcomeSchema,
  settingsPatchSchema,
  settingsViewSchema,
  type LlmTestCandidate,
  type LlmTestOutcome,
  type SettingsPatchPayload,
  type SettingsView,
} from "../src/index.js";
import { expectAccepts, expectParity, expectRejects } from "./helpers.js";

describe("settingsViewSchema", () => {
  const valid: SettingsView = {
    uiLanguage: "es",
    llm: {
      provider: "openai",
      baseUrl: "https://api.example.com/v1",
      model: "gpt-4o-mini",
      timeoutMs: 15000,
      hasApiKey: true,
    },
    thresholds: {
      gameLangMinTextChars: 200,
      gameLangConfidence: 0.8,
      inputTranslationConfidence: 0.7,
    },
    quotas: { requestsPerMinute: 60, dailyTokenBudget: 100000 },
  };

  it("acepta la vista real y rechaza campos requeridos ausentes", () => {
    expectParity(settingsViewSchema, valid, ["uiLanguage", "llm", "thresholds", "quotas"]);
    expectRejects(
      settingsViewSchema,
      { ...valid, llm: { provider: "openai", baseUrl: null, model: null, timeoutMs: 15000 } },
      "hasApiKey ausente en llm",
    );
    expectRejects(
      settingsViewSchema,
      { ...valid, thresholds: { gameLangMinTextChars: 200, gameLangConfidence: 0.8 } },
      "inputTranslationConfidence ausente en thresholds",
    );
    expectRejects(
      settingsViewSchema,
      { ...valid, quotas: { requestsPerMinute: 60 } },
      "dailyTokenBudget ausente en quotas",
    );
  });

  it("rechaza proveedores fuera del enum y tipos erróneos", () => {
    expectRejects(
      settingsViewSchema,
      { ...valid, llm: { ...valid.llm, provider: "gemini" } },
      "proveedor desconocido",
    );
    expectRejects(
      settingsViewSchema,
      { ...valid, llm: { ...valid.llm, timeoutMs: "15000" } },
      "timeoutMs string",
    );
    expectRejects(
      settingsViewSchema,
      { ...valid, thresholds: { ...valid.thresholds, gameLangConfidence: "0.8" } },
      "confianza string",
    );
  });

  it("acepta URL y modelo nulos (sin LLM configurado)", () => {
    expectAccepts(
      settingsViewSchema,
      { ...valid, llm: { ...valid.llm, baseUrl: null, model: null, hasApiKey: false } },
      "sin URL ni modelo",
    );
  });
});

describe("settingsPatchSchema", () => {
  it("acepta el parche vacío y los grupos parciales, y rechaza tipos erróneos", () => {
    expectAccepts(settingsPatchSchema, {}, "parche vacío");
    const valid: SettingsPatchPayload = {
      uiLanguage: "en",
      llm: { provider: "ollama", baseUrl: null, model: "llama3", apiKey: null, timeoutMs: 5000 },
      thresholds: { gameLangMinTextChars: null },
      quotas: { dailyTokenBudget: null },
    };
    expectAccepts(settingsPatchSchema, valid, "grupos completos");
    expectRejects(settingsPatchSchema, { llm: { provider: 5 } }, "provider numérico");
    expectRejects(settingsPatchSchema, { llm: { timeoutMs: "x" } }, "timeoutMs string");
  });

  it("la forma del payload no fija rangos (los aplica el Zod de ruta)", () => {
    // El schema compartido describe la forma; validación de rango queda en server/src (design D2).
    expectAccepts(settingsPatchSchema, { thresholds: { gameLangConfidence: 2 } }, "rango libre");
    expectAccepts(settingsPatchSchema, { llm: { baseUrl: "no-es-url" } }, "URL sin validar");
  });
});

describe("llmTestCandidateSchema", () => {
  it("acepta candidatos vacíos o parciales y rechaza tipos erróneos", () => {
    expectAccepts(llmTestCandidateSchema, {}, "candidato vacío");
    const valid: LlmTestCandidate = {
      provider: "openai",
      baseUrl: "https://api.example.com/v1",
      model: "gpt-4o-mini",
      apiKey: "sk-test",
      timeoutMs: 5000,
    };
    expectAccepts(llmTestCandidateSchema, valid, "candidato completo");
    expectRejects(llmTestCandidateSchema, { provider: "gemini" }, "proveedor desconocido");
    expectRejects(llmTestCandidateSchema, { timeoutMs: "5000" }, "timeoutMs string");
  });
});

describe("llmTestOutcomeSchema", () => {
  it("acepta éxito y los fallos tipificados", () => {
    const ok: LlmTestOutcome = { ok: true };
    const notConfigured: LlmTestOutcome = { ok: false, reason: "not_configured" };
    const unreachable: LlmTestOutcome = { ok: false, reason: "unreachable" };
    const timeout: LlmTestOutcome = { ok: false, reason: "timeout" };
    const httpError: LlmTestOutcome = { ok: false, reason: "http_error", status: 503 };
    const invalid: LlmTestOutcome = { ok: false, reason: "invalid_response" };
    for (const [label, value] of [
      ["éxito", ok],
      ["not_configured", notConfigured],
      ["unreachable", unreachable],
      ["timeout", timeout],
      ["http_error con status", httpError],
      ["invalid_response", invalid],
    ] as const) {
      expectAccepts(llmTestOutcomeSchema, value, label);
    }
  });

  it("rechaza motivos desconocidos y status ausente en http_error", () => {
    expectRejects(llmTestOutcomeSchema, { ok: false, reason: "mystery" }, "motivo desconocido");
    expectRejects(
      llmTestOutcomeSchema,
      { ok: false, reason: "http_error" },
      "http_error sin status",
    );
    expectRejects(llmTestOutcomeSchema, {}, "cuerpo vacío");
    expectRejects(llmTestOutcomeSchema, { ok: "yes" }, "ok no booleano");
  });

  it("tolera claves ajenas (Zod las descarta; el contrato describe la forma, no la validez en runtime)", () => {
    expectAccepts(llmTestOutcomeSchema, { ok: true, status: 200 }, "status en el éxito");
  });
});
