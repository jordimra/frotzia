import { describe, expect, it } from "vitest";
import { languageFromAcceptLanguage, isSupportedLanguage } from "../src/auth/languages.js";

describe("languageFromAcceptLanguage", () => {
  it("usa el subtag primario de la etiqueta preferida", () => {
    expect(languageFromAcceptLanguage("es-ES,es;q=0.9")).toBe("es");
  });

  it("respeta el peso q aunque la etiqueta vaya después", () => {
    expect(languageFromAcceptLanguage("fr;q=0.2,de;q=0.8")).toBe("de");
  });

  it("salta etiquetas no soportadas hasta encontrar una soportada", () => {
    expect(languageFromAcceptLanguage("ja-JP,it;q=0.5")).toBe("it");
  });

  it("devuelve en si no hay cabecera, es desconocida o vacía", () => {
    expect(languageFromAcceptLanguage(undefined)).toBe("en");
    expect(languageFromAcceptLanguage("")).toBe("en");
    expect(languageFromAcceptLanguage("xx-YY,*;q=0.1")).toBe("en");
  });

  it("ignora etiquetas con q=0", () => {
    expect(languageFromAcceptLanguage("de;q=0,en;q=0.5")).toBe("en");
  });
});

describe("isSupportedLanguage", () => {
  it("acepta solo códigos soportados en minúsculas", () => {
    expect(isSupportedLanguage("es")).toBe(true);
    expect(isSupportedLanguage("es-ES")).toBe(false);
    expect(isSupportedLanguage("ES")).toBe(false);
    expect(isSupportedLanguage(42)).toBe(false);
  });
});
