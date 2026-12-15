import { describe, expect, it } from "vitest";
import { createFakeProvider } from "../src/llm/fake-provider.js";
import { StyleResultSchema, TranslationResultSchema } from "../src/llm/provider.js";

describe("proveedor LLM falso", () => {
  it("sus respuestas de traducción cumplen TranslationResultSchema", async () => {
    const provider = createFakeProvider({
      translate: () => ({
        command: "open mailbox",
        sourceLanguage: "es",
        confidence: 0.9,
        ambiguous: false,
        alternatives: [],
      }),
    });
    const out = await provider.translate("abre el buzón", {
      gameLanguage: "en",
      playerLanguage: "es",
      recentOutput: "",
    });
    expect(TranslationResultSchema.safeParse(out).success).toBe(true);
  });

  it("sus respuestas de estilización cumplen StyleResultSchema", async () => {
    const provider = createFakeProvider({
      styleTurn: () => ({
        text: "Ves un buzón.",
        mappings: [{ source: "mailbox", target: "buzón", category: "object", forms: [] }],
      }),
    });
    const out = await provider.styleTurn("You see a mailbox.", {
      uiLanguage: "es",
      gameLanguage: "en",
      glossary: [],
    });
    expect(StyleResultSchema.safeParse(out).success).toBe(true);
  });

  it("rechaza traducciones con campos fuera de esquema", () => {
    expect(
      TranslationResultSchema.safeParse({
        command: "x",
        sourceLanguage: "spanish",
        confidence: 2,
        ambiguous: "no",
      }).success,
    ).toBe(false);
  });
});
