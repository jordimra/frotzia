import { describe, expect, it } from "vitest";
import {
  setManualGameLanguage,
  UNKNOWN_GAME_LANGUAGE,
  updateGameLanguage,
  type Detection,
  type GameLanguage,
} from "../src/game/game-language.js";
import { defaultSaveVerb, resolveSaveVerb } from "../src/game/save-verb.js";

const thresholds = { minTextChars: 100, confidence: 0.8 };
const text = "x".repeat(120);
const detectTo = (d: Detection | null) => () => d;

describe("updateGameLanguage", () => {
  it("confirma el idioma con confianza alta y fuente auto", () => {
    const next = updateGameLanguage(
      UNKNOWN_GAME_LANGUAGE,
      text,
      thresholds,
      detectTo({ code: "es", confidence: 0.95 }),
    );
    expect(next).toEqual({ code: "es", confidence: 0.95, source: "auto", status: "confirmed" });
  });

  it("deja pendiente un idioma con confianza baja", () => {
    const next = updateGameLanguage(
      UNKNOWN_GAME_LANGUAGE,
      text,
      thresholds,
      detectTo({ code: "it", confidence: 0.5 }),
    );
    expect(next.status).toBe("pending");
    expect(next.code).toBe("it");
    expect(next.source).toBe("auto");
  });

  it("no modifica nada con texto insuficiente", () => {
    const next = updateGameLanguage(
      UNKNOWN_GAME_LANGUAGE,
      "corto",
      thresholds,
      detectTo({ code: "es", confidence: 1 }),
    );
    expect(next).toBe(UNKNOWN_GAME_LANGUAGE);
  });

  it("reevalúa un idioma pending y lo confirma cuando mejora la confianza", () => {
    const pending: GameLanguage = {
      code: "it",
      confidence: 0.5,
      source: "auto",
      status: "pending",
    };
    const next = updateGameLanguage(
      pending,
      text,
      thresholds,
      detectTo({ code: "fr", confidence: 0.9 }),
    );
    expect(next).toEqual({ code: "fr", confidence: 0.9, source: "auto", status: "confirmed" });
  });

  it("nunca sobrescribe una corrección manual", () => {
    const manual = setManualGameLanguage("de");
    const next = updateGameLanguage(
      manual,
      text,
      thresholds,
      detectTo({ code: "es", confidence: 1 }),
    );
    expect(next).toBe(manual);
    expect(next).toEqual({ code: "de", confidence: 1, source: "manual", status: "confirmed" });
  });

  it("usa tinyld por defecto y detecta español", () => {
    const sample =
      "Estás en una habitación oscura. Hay una lámpara aquí y una puerta al norte. Ves un mapa en la pared.";
    const next = updateGameLanguage(UNKNOWN_GAME_LANGUAGE, sample, {
      minTextChars: 20,
      confidence: 0.8,
    });
    expect(next.code).toBe("es");
  });
});

describe("setManualGameLanguage", () => {
  it("fija source manual con confianza 1", () => {
    expect(setManualGameLanguage("it")).toEqual({
      code: "it",
      confidence: 1,
      source: "manual",
      status: "confirmed",
    });
  });

  it("rechaza códigos que no son ISO 639-1", () => {
    expect(() => setManualGameLanguage("xx-yy")).toThrow(RangeError);
    expect(() => setManualGameLanguage("zzz")).toThrow(RangeError);
  });
});

describe("saveVerb", () => {
  it.each([
    ["en", "save"],
    ["es", "guardar"],
    ["fr", "sauvegarder"],
    ["de", "speichern"],
    ["it", "salva"],
    ["pt", "salvar"],
    ["ja", "save"],
    [null, "save"],
  ])("por defecto para %s es %s", (code, verb) => {
    expect(defaultSaveVerb(code)).toBe(verb);
  });

  it("la corrección manual tiene prioridad sobre el valor por defecto", () => {
    expect(resolveSaveVerb("es", "salvar")).toBe("salvar");
    expect(resolveSaveVerb("es", null)).toBe("guardar");
    expect(resolveSaveVerb("es", "   ")).toBe("guardar");
  });
});
