import { describe, expect, it, vi } from "vitest";
import { LlmLimitError, LlmQuota, type LlmLimits, type UsageStore } from "../src/llm/quota.js";
import { createFakeProvider } from "../src/llm/fake-provider.js";
import type { StyleContext, StyleResult, TranslationResult } from "../src/llm/provider.js";
import { resolveInput } from "../src/lang/resolve-input.js";

const tr: TranslationResult = {
  command: "open mailbox",
  sourceLanguage: "es",
  confidence: 0.95,
  ambiguous: false,
  alternatives: [],
};

const DEFAULT_LIMITS: LlmLimits = { requestsPerMinute: 2, dailyTokenBudget: 1000 };

function memoryUsage(initialTokens = 0): UsageStore & { tokens: number; requests: number } {
  const store = { tokens: initialTokens, requests: 0 };
  return Object.assign(store, {
    async get() {
      return { requests: store.requests, tokens: store.tokens };
    },
    async add(_u: string, _d: string, requests: number, tokens: number) {
      store.requests += requests;
      store.tokens += tokens;
    },
  });
}

function clock(start: Date) {
  let t = start.getTime();
  return { now: () => new Date(t), advance: (ms: number) => (t += ms) };
}

describe("LlmQuota (8.5, límites por llamada)", () => {
  it("rechaza con rate_limited al agotar las peticiones por minuto (429)", async () => {
    const c = clock(new Date("2026-03-01T10:00:00Z"));
    const quota = new LlmQuota({ usage: memoryUsage(), now: c.now });
    await quota.acquire("u1", DEFAULT_LIMITS);
    await quota.acquire("u1", DEFAULT_LIMITS);
    await expect(quota.acquire("u1", DEFAULT_LIMITS)).rejects.toMatchObject({
      reason: "rate_limited",
    });
    // Otro usuario tiene su propio bucket.
    await expect(quota.acquire("u2", DEFAULT_LIMITS)).resolves.toBeDefined();
  });

  it("recupera capacidad con el paso del tiempo", async () => {
    const c = clock(new Date("2026-03-01T10:00:00Z"));
    const quota = new LlmQuota({ usage: memoryUsage(), now: c.now });
    await quota.acquire("u1", DEFAULT_LIMITS);
    await quota.acquire("u1", DEFAULT_LIMITS);
    await expect(quota.acquire("u1", DEFAULT_LIMITS)).rejects.toBeInstanceOf(LlmLimitError);
    c.advance(30_000);
    await expect(quota.acquire("u1", DEFAULT_LIMITS)).resolves.toBeDefined();
  });

  it("los límites efectivos se aplican por llamada: usuario con override más amplio no se ve afectado", async () => {
    const c = clock(new Date("2026-03-01T10:00:00Z"));
    const quota = new LlmQuota({ usage: memoryUsage(), now: c.now });
    const estricto: LlmLimits = { requestsPerMinute: 1, dailyTokenBudget: 1000 };
    const amplio: LlmLimits = { requestsPerMinute: 60, dailyTokenBudget: 1_000_000 };
    await quota.acquire("u1", estricto);
    await expect(quota.acquire("u1", estricto)).rejects.toMatchObject({ reason: "rate_limited" });
    // El límite lo fija cada llamada (configuración efectiva del usuario), no el constructor.
    await expect(quota.acquire("u2", amplio)).resolves.toBeDefined();
    c.advance(60_000);
    await expect(quota.acquire("u1", estricto)).resolves.toBeDefined();
  });

  it("presupuesto diario agotado: budget_exhausted y el proveedor no se llama", async () => {
    const quota = new LlmQuota({ usage: memoryUsage(100) });
    const translate = vi.fn(async () => tr);
    const guarded = quota.guard(
      "u1",
      { translate },
      { requestsPerMinute: 60, dailyTokenBudget: 100 },
    );
    await expect(
      guarded.translate("abre el buzón", {
        gameLanguage: "en",
        playerLanguage: "es",
        recentOutput: "",
      }),
    ).rejects.toMatchObject({ reason: "budget_exhausted" });
    expect(translate).not.toHaveBeenCalled();
  });

  it("guard registra la petición consumida, también si el proveedor falla", async () => {
    const usage = memoryUsage();
    const quota = new LlmQuota({ usage });
    const guarded = quota.guard(
      "u1",
      {
        translate: async () => {
          throw new Error("timeout");
        },
      },
      DEFAULT_LIMITS,
    );
    await expect(
      guarded.translate("x", { gameLanguage: "en", playerLanguage: "es", recentOutput: "" }),
    ).rejects.toThrow("timeout");
    expect(usage.requests).toBe(1);
  });

  it("guardStyle reenvía onToken al proveedor envuelto (fix-styling-stream-and-validator)", async () => {
    const usage = memoryUsage();
    const quota = new LlmQuota({ usage });
    const inner = {
      styleTurn: async (
        _raw: string,
        _ctx: StyleContext,
        onToken?: (t: string) => void,
      ): Promise<StyleResult> => {
        onToken?.("Hola");
        onToken?.(" mundo");
        return { text: "Hola mundo", mappings: [] };
      },
    };
    const guarded = quota.guardStyle("u1", inner, DEFAULT_LIMITS);
    const tokens: string[] = [];
    const result = await guarded.styleTurn(
      "You are outside a building.",
      { gameLanguage: "en", uiLanguage: "es", glossary: [] },
      (t) => tokens.push(t),
    );
    expect(tokens).toEqual(["Hola", " mundo"]);
    expect(result.text).toBe("Hola mundo");
    expect(usage.requests).toBe(1); // la cuota sigue contando la petición.
  });

  it("resolveInput con el límite agotado: traducción rechazada con llm_limited, envío directo intacto", async () => {
    const quota = new LlmQuota({ usage: memoryUsage(10) });
    const translate = vi.fn(async () => tr);
    const base = {
      playerLanguage: "es",
      gameLanguage: { code: "en" },
      recentOutput: "",
      maxInputChars: 300,
      confidenceThreshold: 0.7,
    };
    const limited = await resolveInput({
      ...base,
      rawInput: "abre el buzón",
      translator: quota.guard("u1", { translate }, { requestsPerMinute: 60, dailyTokenBudget: 10 }),
    });
    expect(limited).toEqual({ kind: "rejected", error: "llm_limited", limit: "budget_exhausted" });
    expect(translate).not.toHaveBeenCalled();

    // Con el idioma del juego no hace falta LLM: se envía igual.
    const direct = await resolveInput({
      ...base,
      playerLanguage: "en",
      rawInput: "open mailbox",
      translator: quota.guard("u1", { translate }, DEFAULT_LIMITS),
    });
    expect(direct).toEqual({
      kind: "send",
      command: "open mailbox",
      sanitizedInput: "open mailbox",
    });
    expect(translate).not.toHaveBeenCalled();
  });

  it("resolveInput con cupo disponible traduce y envía", async () => {
    const quota = new LlmQuota({ usage: memoryUsage() });
    const res = await resolveInput({
      rawInput: "abre el buzón",
      playerLanguage: "es",
      gameLanguage: { code: "en" },
      recentOutput: "",
      maxInputChars: 300,
      confidenceThreshold: 0.7,
      translator: quota.guard("u1", createFakeProvider({ translate: () => tr }), DEFAULT_LIMITS),
    });
    expect(res).toEqual({ kind: "send", command: "open mailbox", sanitizedInput: "abre el buzón" });
  });
});
