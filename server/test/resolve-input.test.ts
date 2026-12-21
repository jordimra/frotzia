import { describe, expect, it } from "vitest";
import { createFakeProvider } from "../src/llm/fake-provider.js";
import type { TranslationResult } from "../src/llm/provider.js";
import { LlmUnavailableError } from "../src/llm/disabled-provider.js";
import { LlmLimitError } from "../src/llm/quota.js";
import { resolveInput, type ResolveInputOptions } from "../src/lang/resolve-input.js";

const tr = (over: Partial<TranslationResult> = {}): TranslationResult => ({
  command: "open mailbox",
  sourceLanguage: "es",
  confidence: 0.95,
  ambiguous: false,
  alternatives: [],
  ...over,
});

function opts(
  over: Partial<ResolveInputOptions> & {
    translate?: TranslationResult | Error | unknown;
    calls?: { n: number };
  },
): ResolveInputOptions {
  const { translate, calls, ...rest } = over;
  const provider = createFakeProvider({
    translate: () => {
      if (calls) calls.n += 1;
      if (translate instanceof Error) throw translate;
      return translate as TranslationResult;
    },
  });
  return {
    rawInput: "abre el buzón",
    playerLanguage: "es",
    gameLanguage: { code: "en" },
    recentOutput: "",
    maxInputChars: 300,
    confidenceThreshold: 0.7,
    normalizationEnabled: true,
    translator: provider,
    ...rest,
  };
}

describe("resolveInput", () => {
  it("envía tal cual cuando playerLanguage coincide con gameLanguage", async () => {
    const res = await resolveInput(opts({ rawInput: "x lamp", playerLanguage: "en" }));
    expect(res).toEqual({ kind: "send", command: "x lamp", sanitizedInput: "x lamp" });
  });

  it("traduce cuando los idiomas difieren", async () => {
    const res = await resolveInput(opts({ translate: tr() }));
    expect(res).toEqual({ kind: "send", command: "open mailbox", sanitizedInput: "abre el buzón" });
  });

  it("en modo auto y mismo idioma detectado respeta la entrada original", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "e",
        playerLanguage: "auto",
        gameLanguage: { code: "es" },
        translate: tr({ sourceLanguage: "es", command: "east" }),
      }),
    );
    expect(res).toEqual({ kind: "send", command: "e", sanitizedInput: "e" });
  });

  it("pide desambiguación si la traducción es ambigua y no envía nada", async () => {
    const alternatives = [
      { command: "open box", display: "abrir la caja" },
      { command: "open latch", display: "abrir el pestillo" },
    ];
    const res = await resolveInput(opts({ translate: tr({ ambiguous: true, alternatives }) }));
    expect(res).toEqual({ kind: "clarify", alternatives });
  });

  it("pide desambiguación si la confianza es baja", async () => {
    const alternatives = [
      { command: "open box", display: "abrir la caja" },
      { command: "open latch", display: "abrir el pestillo" },
    ];
    const res = await resolveInput(opts({ translate: tr({ confidence: 0.4, alternatives }) }));
    expect(res).toEqual({ kind: "clarify", alternatives });
  });

  it("rellena un display vacío con el command", async () => {
    const res = await resolveInput(
      opts({
        translate: tr({
          ambiguous: true,
          alternatives: [
            { command: "open box", display: "  " },
            { command: "open latch", display: "abrir el pestillo" },
          ],
        }),
      }),
    );
    expect(res).toEqual({
      kind: "clarify",
      alternatives: [
        { command: "open box", display: "open box" },
        { command: "open latch", display: "abrir el pestillo" },
      ],
    });
  });

  it("conserva una candidata igual al comando principal y descarta duplicados y ecos de la entrada", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "mirar arroyo",
        translate: tr({
          ambiguous: true,
          command: "look at stream",
          alternatives: [
            { command: "mirar arroyo", display: "mirar arroyo" },
            { command: "look at stream", display: "mirar el arroyo" },
            { command: "LOOK   AT   STREAM", display: "mirar el arroyo" },
            { command: "examine stream", display: "examinar arroyo" },
            { command: "examine  stream ", display: "examinar arroyo (forma abreviada)" },
            { command: "look at creek", display: "mirar arroyo (creek)" },
          ],
        }),
      }),
    );
    expect(res).toEqual({
      kind: "clarify",
      alternatives: [
        { command: "look at stream", display: "mirar el arroyo" },
        { command: "examine stream", display: "examinar arroyo" },
        { command: "look at creek", display: "mirar arroyo (creek)" },
      ],
    });
  });

  it("colapsa al comando principal cuando no queda ninguna candidata distinta", async () => {
    const res = await resolveInput(
      opts({
        translate: tr({
          ambiguous: true,
          alternatives: [
            { command: "open mailbox", display: "abrir el buzón" },
            { command: "OPEN MAILBOX", display: "abrir el buzón" },
          ],
        }),
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "open mailbox",
      sanitizedInput: "abre el buzón",
    });
  });

  it("colapsa al comando principal cuando solo queda una candidata distinta", async () => {
    const res = await resolveInput(
      opts({
        translate: tr({
          ambiguous: true,
          alternatives: [{ command: "open box", display: "abrir la caja" }],
        }),
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "open mailbox",
      sanitizedInput: "abre el buzón",
    });
  });

  it("ambiguous con candidatas vacías envía el comando principal", async () => {
    const res = await resolveInput(
      opts({ translate: tr({ ambiguous: true, confidence: 0.2, alternatives: [] }) }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "open mailbox",
      sanitizedInput: "abre el buzón",
    });
  });

  it("envía sin traducir cuando el idioma del juego es desconocido", async () => {
    const res = await resolveInput(opts({ gameLanguage: { code: null }, rawInput: "look" }));
    expect(res).toEqual({ kind: "send", command: "look", sanitizedInput: "look" });
  });

  it("rechaza una respuesta del LLM que no cumple el esquema", async () => {
    const res = await resolveInput(opts({ translate: { command: "x" } }));
    expect(res).toEqual({ kind: "rejected", error: "translation_invalid" });
  });

  it("rechaza con error reintentable si el proveedor falla", async () => {
    const res = await resolveInput(opts({ translate: new Error("timeout") }));
    // El error original viaja en el resultado para el log de la ruta (add-structured-logging).
    expect(res).toEqual({ kind: "rejected", error: "translation_failed", err: expect.any(Error) });
  });

  it("rechaza entradas vacías antes de llamar al LLM", async () => {
    const res = await resolveInput(opts({ rawInput: "   ", translate: tr() }));
    expect(res).toEqual({ kind: "rejected", error: "empty" });
  });

  it("normaliza la prosa conversacional mismo-idioma con el LLM", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "vamos a intentar avanzar hacia el norte, a ver qué ocurre",
        playerLanguage: "es",
        gameLanguage: { code: "es" },
        translate: tr({ command: "go north", sourceLanguage: "es" }),
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "go north",
      sanitizedInput: "vamos a intentar avanzar hacia el norte, a ver qué ocurre",
    });
  });

  it("no llama al LLM para un comando corto mismo-idioma con normalización activada", async () => {
    const calls = { n: 0 };
    const res = await resolveInput(
      opts({ rawInput: "x lamp", playerLanguage: "en", gameLanguage: { code: "en" }, calls }),
    );
    expect(res).toEqual({ kind: "send", command: "x lamp", sanitizedInput: "x lamp" });
    expect(calls.n).toBe(0);
  });

  it("envía la prosa directa sin LLM con la normalización desactivada", async () => {
    const calls = { n: 0 };
    const res = await resolveInput(
      opts({
        rawInput: "vamos a avanzar al norte, a ver qué ocurre",
        playerLanguage: "es",
        gameLanguage: { code: "es" },
        normalizationEnabled: false,
        calls,
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "vamos a avanzar al norte, a ver qué ocurre",
      sanitizedInput: "vamos a avanzar al norte, a ver qué ocurre",
    });
    expect(calls.n).toBe(0);
  });

  it("usa el comando normalizado en auto cuando la entrada parece conversacional", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "let's try to go north and see what happens",
        playerLanguage: "auto",
        gameLanguage: { code: "en" },
        translate: tr({ command: "north", sourceLanguage: "en" }),
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "north",
      sanitizedInput: "let's try to go north and see what happens",
    });
  });

  it("hace fallback silencioso a la entrada cruda sin LLM configurado", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "let's try to go north",
        playerLanguage: "en",
        gameLanguage: { code: "en" },
        translate: new LlmUnavailableError(),
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "let's try to go north",
      sanitizedInput: "let's try to go north",
    });
  });

  it("hace fallback con aviso cuando el límite se agota normalizando", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "let's try to go north",
        playerLanguage: "en",
        gameLanguage: { code: "en" },
        translate: new LlmLimitError("budget_exhausted"),
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "let's try to go north",
      sanitizedInput: "let's try to go north",
      normalizedFallback: true,
    });
  });

  it("hace fallback con aviso si la normalización no cumple el esquema", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "let's try to go north",
        playerLanguage: "en",
        gameLanguage: { code: "en" },
        translate: { command: "x" },
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "let's try to go north",
      sanitizedInput: "let's try to go north",
      normalizedFallback: true,
    });
  });

  it("hace fallback con aviso si el proveedor falla normalizando", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "let's try to go north",
        playerLanguage: "en",
        gameLanguage: { code: "en" },
        translate: new Error("timeout"),
      }),
    );
    expect(res).toEqual({
      kind: "send",
      command: "let's try to go north",
      sanitizedInput: "let's try to go north",
      normalizedFallback: true,
    });
  });

  it("pide elección con una candidata por intención en la multientención mismo-idioma", async () => {
    const alternatives = [
      { command: "north", display: "go north" },
      { command: "take lamp", display: "take the lamp" },
    ];
    const res = await resolveInput(
      opts({
        rawInput: "go north and take the lamp",
        playerLanguage: "en",
        gameLanguage: { code: "en" },
        translate: tr({ command: "north", sourceLanguage: "en", ambiguous: true, alternatives }),
      }),
    );
    expect(res).toEqual({ kind: "clarify", alternatives });
  });
});
