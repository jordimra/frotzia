import { describe, expect, it } from "vitest";
import { createFakeProvider } from "../src/llm/fake-provider.js";
import type { TranslationResult } from "../src/llm/provider.js";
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
  over: Partial<ResolveInputOptions> & { translate?: TranslationResult | Error | unknown },
): ResolveInputOptions {
  const { translate, ...rest } = over;
  const provider = createFakeProvider({
    translate: () => {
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
    translator: provider,
    ...rest,
  };
}

describe("resolveInput", () => {
  it("envía tal cual cuando playerLanguage coincide con gameLanguage", async () => {
    const res = await resolveInput(opts({ rawInput: "x lamp", playerLanguage: "en" }));
    expect(res).toEqual({ kind: "send", command: "x lamp", notices: [] });
  });

  it("traduce cuando los idiomas difieren", async () => {
    const res = await resolveInput(opts({ translate: tr() }));
    expect(res).toEqual({ kind: "send", command: "open mailbox", notices: [] });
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
    expect(res).toEqual({ kind: "send", command: "e", notices: [] });
  });

  it("pide desambiguación si la traducción es ambigua y no envía nada", async () => {
    const alternatives = [
      { command: "open mailbox", display: "abrir el buzón" },
      { command: "open box", display: "abrir la caja" },
    ];
    const res = await resolveInput(opts({ translate: tr({ ambiguous: true, alternatives }) }));
    expect(res).toEqual({ kind: "clarify", alternatives });
  });

  it("pide desambiguación si la confianza es baja", async () => {
    const alternatives = [{ command: "x", display: "x" }];
    const res = await resolveInput(opts({ translate: tr({ confidence: 0.4, alternatives }) }));
    expect(res).toEqual({ kind: "clarify", alternatives });
  });

  it("rellena un display vacío con el command", async () => {
    const res = await resolveInput(
      opts({
        translate: tr({
          ambiguous: true,
          alternatives: [{ command: "open mailbox", display: "  " }],
        }),
      }),
    );
    expect(res).toEqual({
      kind: "clarify",
      alternatives: [{ command: "open mailbox", display: "open mailbox" }],
    });
  });

  it("envía sin traducir y avisa si el idioma del juego es desconocido", async () => {
    const res = await resolveInput(opts({ gameLanguage: { code: null }, rawInput: "look" }));
    expect(res).toEqual({ kind: "send", command: "look", notices: ["game_language_unknown"] });
  });

  it("rechaza una respuesta del LLM que no cumple el esquema", async () => {
    const res = await resolveInput(opts({ translate: { command: "x" } }));
    expect(res).toEqual({ kind: "rejected", error: "translation_invalid" });
  });

  it("rechaza con error reintentable si el proveedor falla", async () => {
    const res = await resolveInput(opts({ translate: new Error("timeout") }));
    expect(res).toEqual({ kind: "rejected", error: "translation_failed" });
  });

  it("rechaza entradas vacías antes de llamar al LLM", async () => {
    const res = await resolveInput(opts({ rawInput: "   ", translate: tr() }));
    expect(res).toEqual({ kind: "rejected", error: "empty" });
  });
});
