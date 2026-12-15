import { describe, expect, it } from "vitest";
import { dictFor, UI_LANGUAGES } from "./i18n.js";

describe("i18n", () => {
  it("todos los idiomas soportados tienen exactamente las mismas claves que el inglés", () => {
    const keys = Object.keys(dictFor("en")).sort();
    for (const lang of UI_LANGUAGES) {
      expect(Object.keys(dictFor(lang)).sort()).toEqual(keys);
      for (const key of keys) {
        expect(dictFor(lang)[key as keyof ReturnType<typeof dictFor>]).not.toBe("");
      }
    }
  });

  it("un idioma no soportado cae al inglés", () => {
    expect(dictFor("xx").login).toBe(dictFor("en").login);
  });
});
