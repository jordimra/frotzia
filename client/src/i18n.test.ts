import { describe, expect, it } from "vitest";
import { dictFor, UI_LANGUAGES } from "./i18n.js";
import { messageFor } from "./components/Conversation.js";
import { ApiError } from "./api.js";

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

describe("messageFor: códigos de error del servidor", () => {
  const dict = dictFor("es");

  it("intro_not_reached tiene su propio mensaje", () => {
    expect(messageFor(dict, new ApiError(422, "intro_not_reached"))).toBe(
      dict.errorIntroNotReached,
    );
  });

  it("save_unavailable tiene su propio mensaje", () => {
    expect(messageFor(dict, new ApiError(422, "save_unavailable"))).toBe(dict.errorSaveUnavailable);
  });

  it("session_ended tiene su propio mensaje", () => {
    expect(messageFor(dict, new ApiError(410, "session_ended"))).toBe(dict.errorSessionEnded);
  });

  it("game_unavailable tiene su propio mensaje", () => {
    expect(messageFor(dict, new ApiError(409, "game_unavailable"))).toBe(dict.errorGameUnavailable);
  });

  it("un 409 sigue mostrando el aviso de operación en curso", () => {
    expect(messageFor(dict, new ApiError(409, "busy"))).toBe(dict.busy);
  });

  it("un error desconocido cae en el mensaje genérico", () => {
    expect(messageFor(dict, new ApiError(500, "internal"))).toBe(dict.errorGeneric);
  });

  it("cada idioma tiene su propio texto para los códigos nuevos", () => {
    for (const lang of UI_LANGUAGES) {
      const d = dictFor(lang);
      expect(d.errorIntroNotReached).not.toBe("");
      expect(d.errorSaveUnavailable).not.toBe("");
      expect(d.errorSessionEnded).not.toBe("");
      expect(d.noSaveConfirm).not.toBe("");
      expect(d.noSaveNotice).not.toBe("");
      expect(d.lockedGame).not.toBe("");
      expect(d.elapsedSeconds).not.toBe("");
    }
  });
});
