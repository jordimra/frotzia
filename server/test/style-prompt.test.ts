import { describe, expect, it } from "vitest";
import { styleSystemPrompt, styleUserPrompt } from "../src/llm/style-prompt.js";

describe("styleSystemPrompt", () => {
  it("nombra el idioma de destino y pide traducción cuando los idiomas difieren", () => {
    const prompt = styleSystemPrompt({ uiLanguage: "es", gameLanguage: "en" });
    expect(prompt).toContain("traduciéndola al español (código de idioma: es)");
    expect(prompt).toContain("reescrita entera en español");
    expect(prompt).not.toContain("Reescribe COMPLETA la salida del juego en español");
  });

  it("pide solo reescritura cosmética cuando el idioma de la interfaz coincide con el del juego", () => {
    const prompt = styleSystemPrompt({ uiLanguage: "es", gameLanguage: "es" });
    expect(prompt).toContain("Reescribe COMPLETA la salida del juego en español");
    expect(prompt).not.toContain("traduciéndola");
  });

  it("usa el código tal cual para idiomas sin nombre conocido", () => {
    const prompt = styleSystemPrompt({ uiLanguage: "xx", gameLanguage: "en" });
    expect(prompt).toContain("traduciéndola al idioma xx");
    expect(prompt).toContain("entera en el idioma xx");
  });

  it("incluye el nombre para cada código de los idiomas de la interfaz", () => {
    const expected: ReadonlyArray<readonly [string, string]> = [
      ["en", "inglés"],
      ["es", "español"],
      ["de", "alemán"],
      ["fr", "francés"],
      ["it", "italiano"],
      ["pt", "portugués"],
    ];
    for (const [code, name] of expected) {
      expect(styleSystemPrompt({ uiLanguage: code, gameLanguage: "zz" })).toContain(
        `traduciéndola al ${name} (código de idioma: ${code})`,
      );
    }
  });

  it("exige la reescritura completa sin resumir ni omitir", () => {
    const prompt = styleSystemPrompt({ uiLanguage: "es", gameLanguage: "en" });
    expect(prompt).toContain(
      "todas las frases, números y direcciones, sin resumir, omitir ni acortar",
    );
    expect(prompt).toContain("Prohibido añadir o quitar hechos");
    expect(prompt).toContain("Conserva los números y las direcciones exactos");
  });

  it("acota mappings al glosario y pide lista vacía si el glosario está vacío", () => {
    const prompt = styleSystemPrompt({ uiLanguage: "es", gameLanguage: "en" });
    expect(prompt).toContain("Devuelve mappings solo con los términos del glosario usados");
    expect(prompt).toContain("si el glosario está vacío, devuelve mappings como lista vacía");
  });
});

describe("styleUserPrompt", () => {
  it("incluye la salida cruda y los términos del glosario", () => {
    const prompt = styleUserPrompt("You see a mailbox.", [
      { source: "mailbox", target: "buzón", category: "object", forms: ["mailbox"] },
    ]);
    expect(prompt).toBe("Salida cruda:\nYou see a mailbox.\nGlosario:\nmailbox -> buzón");
  });

  it("con glosario vacío deja la sección de glosario sin términos", () => {
    expect(styleUserPrompt("raw output", [])).toBe("Salida cruda:\nraw output\nGlosario:\n");
  });
});
