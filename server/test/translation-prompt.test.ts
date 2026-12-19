import { describe, expect, it } from "vitest";
import { translationSystemPrompt, translationUserPrompt } from "../src/llm/translation-prompt.js";

const ctx = (over: Partial<Parameters<typeof translationSystemPrompt>[0]> = {}) => ({
  gameLanguage: "en",
  playerLanguage: "es",
  recentOutput: "",
  ...over,
});

describe("translationSystemPrompt", () => {
  it("usa el idioma del jugador para el display de las candidatas", () => {
    const prompt = translationSystemPrompt(ctx());
    expect(prompt).toContain("idioma del parser del juego (en)");
    expect(prompt).toContain("display en el idioma del jugador (es)");
  });

  it("en modo auto usa el idioma detectado de la entrada para el display", () => {
    const prompt = translationSystemPrompt(ctx({ playerLanguage: "auto" }));
    expect(prompt).toContain("display en el idioma del jugador (el detectado en la entrada)");
  });

  it("exige interpretaciones genuinamente distintas y prohíbe ecos o paráfrasis de la entrada", () => {
    const prompt = translationSystemPrompt(ctx());
    expect(prompt).toContain("interpretaciones genuinamente distintas");
    expect(prompt).toContain(
      "Los sinónimos o paráfrasis de la misma intención no son desambiguación",
    );
    expect(prompt).toContain("nunca la entrada del jugador ni una paráfrasis de ella");
  });
});

describe("translationUserPrompt", () => {
  it("incluye la entrada y el contexto reciente del juego", () => {
    expect(translationUserPrompt("mirar arroyo", "A small stream flows out of the building.")).toBe(
      "Entrada: mirar arroyo\nContexto reciente del juego:\nA small stream flows out of the building.",
    );
  });
});
