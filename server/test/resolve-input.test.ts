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

  it("descarta candidatas duplicadas, iguales al comando principal o a la entrada", async () => {
    const res = await resolveInput(
      opts({
        rawInput: "mirar arroyo",
        translate: tr({
          ambiguous: true,
          command: "look at stream",
          alternatives: [
            { command: "mirar arroyo", display: "mirar arroyo" },
            { command: "look at stream", display: "mirar arroyo" },
            { command: "LOOK   AT   STREAM", display: "mirar arroyo" },
            { command: "examine stream", display: "examinar arroyo" },
            { command: "examine  stream ", display: "mirar arroyo (forma abreviada)" },
            { command: "look at creek", display: "mirar arroyo (creek)" },
          ],
        }),
      }),
    );
    expect(res).toEqual({
      kind: "clarify",
      alternatives: [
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
    expect(res).toEqual({ kind: "send", command: "open mailbox", notices: [] });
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
    expect(res).toEqual({ kind: "send", command: "open mailbox", notices: [] });
  });

  it("ambiguous con candidatas vacías envía el comando principal", async () => {
    const res = await resolveInput(
      opts({ translate: tr({ ambiguous: true, confidence: 0.2, alternatives: [] }) }),
    );
    expect(res).toEqual({ kind: "send", command: "open mailbox", notices: [] });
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
