import { describe, expect, it } from "vitest";
import type { GlossaryMapping } from "../src/llm/provider.js";
import { validateStyled } from "../src/style/fact-validator.js";

const glossary: GlossaryMapping[] = [
  { source: "lamp", target: "lámpara", category: "object", forms: ["lámparas"] },
  { source: "mailbox", target: "buzón", category: "object", forms: [] },
];
const esFromEn = { rawLang: "en", styledLang: "es" };
const esToEs = { rawLang: "es", styledLang: "es" };

describe("validateStyled", () => {
  it("supera una salida fiel: términos, número y dirección conservados", () => {
    const raw = "You see a lamp and 3 coins to the north.";
    const styled = "Ves una lámpara y 3 monedas al norte.";
    const res = validateStyled(raw, styled, glossary, esFromEn);
    expect(res).toEqual({ ok: true, violations: [] });
  });

  it("falla si falta la traducción de un término del glosario", () => {
    const res = validateStyled("A lamp here.", "Aquí hay algo.", glossary, esToEs);
    expect(res.ok).toBe(false);
    expect(res.violations).toContainEqual({ kind: "missing_term", source: "lamp" });
  });

  it("falla si aparece un término del glosario que no estaba en la salida cruda", () => {
    const res = validateStyled("Nothing here.", "Aquí hay un buzón.", glossary, esToEs);
    expect(res.violations).toContainEqual({ kind: "added_term", target: "buzón" });
  });

  it("falla si un número cambia", () => {
    const res = validateStyled("3 coins", "4 monedas", [], esToEs);
    expect(res.ok).toBe(false);
    expect(res.violations[0]?.kind).toBe("number_mismatch");
  });

  it("falla si se pierde un número escrito en palabras", () => {
    const res = validateStyled("Three coins.", "Monedas.", [], { rawLang: "en", styledLang: "en" });
    expect(res.violations.some((v) => v.kind === "number_mismatch")).toBe(true);
  });

  it("falla si cambia una dirección entre idiomas", () => {
    const res = validateStyled("Go north.", "Ve al sur.", [], esFromEn);
    expect(res.violations).toContainEqual({
      kind: "direction_mismatch",
      expected: ["N"],
      found: ["S"],
    });
  });

  it("supera una dirección conservada entre idiomas", () => {
    const res = validateStyled("Go north.", "Ve al norte.", [], esFromEn);
    expect(res).toEqual({ ok: true, violations: [] });
  });

  it("conserva una dirección traducida con forma flexionada (fix-styling-stream-and-validator)", () => {
    // Caso real de Advent: «down a gully» se traduce como «baja por una zanja».
    const res = validateStyled(
      "A small stream flows out of the building and down a gully.",
      "Un pequeño arroyo sale del edificio y baja por una zanja.",
      [],
      esFromEn,
    );
    expect(res).toEqual({ ok: true, violations: [] });
    const up = validateStyled("The path goes up.", "El camino sube.", [], esFromEn);
    expect(up).toEqual({ ok: true, violations: [] });
  });

  it("ignora diacríticos y mayúsculas al comparar términos", () => {
    const res = validateStyled(
      "LAMP",
      "lampara",
      [{ source: "lamp", target: "lámpara", category: "object", forms: [] }],
      esToEs,
    );
    expect(res.ok).toBe(true);
  });

  it("no toma artículos españoles por números", () => {
    const res = validateStyled(
      "A lamp.",
      "Una lámpara.",
      [{ source: "lamp", target: "lámpara", category: "object", forms: [] }],
      esToEs,
    );
    expect(res.ok).toBe(true);
  });

  it("es determinista: misma entrada, mismo resultado", () => {
    const a = validateStyled("3 coins", "4 monedas", [], esToEs);
    const b = validateStyled("3 coins", "4 monedas", [], esToEs);
    expect(a).toEqual(b);
  });
});

describe("números en español (tabla alineada con el índice)", () => {
  it('"tres" en la salida estilizada equivale a "three" en la cruda', () => {
    const r = validateStyled("three steps", "tres pasos", [], { rawLang: "en", styledLang: "es" });
    expect(r.ok).toBe(true);
  });
});

describe("cobertura de los seis idiomas de la interfaz (extend-fact-validator-language-coverage)", () => {
  it("números en letra se conservan entre en y de", () => {
    const r = validateStyled("two lamps", "zwei Lampen", [], {
      rawLang: "en",
      styledLang: "de",
    });
    expect(r.ok).toBe(true);
  });

  it("números en letra se conservan entre en y fr", () => {
    const r = validateStyled("two lamps", "deux lampes", [], {
      rawLang: "en",
      styledLang: "fr",
    });
    expect(r.ok).toBe(true);
  });

  it("números en letra se conservan entre en y it", () => {
    const r = validateStyled("two lamps", "due lampade", [], {
      rawLang: "en",
      styledLang: "it",
    });
    expect(r.ok).toBe(true);
  });

  it("números en letra se conservan entre en y pt", () => {
    const r = validateStyled("three lamps", "três lâmpadas", [], {
      rawLang: "en",
      styledLang: "pt",
    });
    expect(r.ok).toBe(true);
  });

  it("direcciones se detectan en alemán", () => {
    const r = validateStyled("Go north.", "Geh nach Norden.", [], {
      rawLang: "en",
      styledLang: "de",
    });
    expect(r.ok).toBe(true);
  });

  it("una dirección alterada hacia francés sigue fallando", () => {
    const r = validateStyled("Go north.", "Va au sud.", [], {
      rawLang: "en",
      styledLang: "fr",
    });
    expect(r.violations).toContainEqual({
      kind: "direction_mismatch",
      expected: ["N"],
      found: ["S"],
    });
  });
});

describe("regla simétrica: idiomas sin tabla (extend-fact-validator-language-coverage)", () => {
  const nlToEs = { rawLang: "nl", styledLang: "es" };

  it("números en letra de un idioma sin tabla no fallan: solo se comparan dígitos", () => {
    const r = validateStyled("twee lampen", "dos lámparas", [], nlToEs);
    expect(r.ok).toBe(true);
  });

  it("los dígitos se siguen comparando con un idioma sin tabla", () => {
    const r = validateStyled("2 lampen", "dos lámparas", [], nlToEs);
    expect(r.ok).toBe(false);
    expect(r.violations[0]?.kind).toBe("number_mismatch");
  });

  it("direcciones de un idioma sin tabla se omiten", () => {
    const r = validateStyled("naar het noorden", "hacia el norte", [], nlToEs);
    expect(r.ok).toBe(true);
  });

  it("la estilización en un idioma sin tabla tampoco cuenta números en letra", () => {
    const r = validateStyled("tres lámparas", "drie lampen", [], {
      rawLang: "es",
      styledLang: "nl",
    });
    expect(r.ok).toBe(true);
  });
});
