import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLastNewGameOptions,
  getSessionLastSeen,
  getSessionStreaming,
  removeSessionStreaming,
  setLastNewGameOptions,
  setSessionLastSeen,
  setSessionStreaming,
} from "./session-prefs.js";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("session-prefs: preferencia de streaming por partida", () => {
  it("una partida sin preferencia devuelve false", () => {
    expect(getSessionStreaming("s1")).toBe(false);
  });

  it("guarda y recupera el valor de streaming", () => {
    setSessionStreaming("s1", true);
    expect(getSessionStreaming("s1")).toBe(true);
    setSessionStreaming("s1", false);
    expect(getSessionStreaming("s1")).toBe(false);
  });

  it("aisla las preferencias entre partidas distintas", () => {
    setSessionStreaming("a", true);
    setSessionStreaming("b", false);
    expect(getSessionStreaming("a")).toBe(true);
    expect(getSessionStreaming("b")).toBe(false);
  });

  it("borra solo la clave de la partida indicada", () => {
    setSessionStreaming("a", true);
    setSessionStreaming("b", true);
    removeSessionStreaming("a");
    expect(getSessionStreaming("a")).toBe(false);
    expect(getSessionStreaming("b")).toBe(true);
  });

  it("si el almacenamiento falla devuelve false y no lanza", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("storage blocked");
      },
      setItem: () => {
        throw new Error("storage blocked");
      },
      removeItem: () => {
        throw new Error("storage blocked");
      },
    });
    expect(getSessionStreaming("s1")).toBe(false);
    expect(() => setSessionStreaming("s1", true)).not.toThrow();
    expect(() => removeSessionStreaming("s1")).not.toThrow();
  });
});

describe("session-prefs: última visita por partida (redesign-main-layout)", () => {
  it("una partida sin registro devuelve 0", () => {
    expect(getSessionLastSeen("s1")).toBe(0);
  });

  it("guarda y recupera la última visita", () => {
    setSessionLastSeen("s1", 1_700_000_000_000);
    expect(getSessionLastSeen("s1")).toBe(1_700_000_000_000);
  });

  it("aisla los registros entre partidas distintas", () => {
    setSessionLastSeen("a", 100);
    setSessionLastSeen("b", 200);
    expect(getSessionLastSeen("a")).toBe(100);
    expect(getSessionLastSeen("b")).toBe(200);
  });

  it("un valor corrupto se lee como 0", () => {
    window.localStorage.setItem("frotzia:session:s1:lastSeen", "no-es-un-número");
    expect(getSessionLastSeen("s1")).toBe(0);
  });

  it("si el almacenamiento falla devuelve 0 y no lanza", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("storage blocked");
      },
      setItem: () => {
        throw new Error("storage blocked");
      },
    });
    expect(getSessionLastSeen("s1")).toBe(0);
    expect(() => setSessionLastSeen("s1", 1)).not.toThrow();
  });
});

describe("session-prefs: ajustes recordados del diálogo de nueva partida", () => {
  it("sin preferencia guardada devuelve null", () => {
    expect(getLastNewGameOptions()).toBeNull();
  });

  it("guarda y recupera los ajustes usados al crear", () => {
    setLastNewGameOptions({
      playerLanguage: "es",
      gameLanguage: "en",
      stylingEnabled: false,
      normalizationEnabled: false,
      streaming: true,
    });
    expect(getLastNewGameOptions()).toEqual({
      playerLanguage: "es",
      gameLanguage: "en",
      stylingEnabled: false,
      normalizationEnabled: false,
      streaming: true,
    });
  });

  it("los ajustes heredados sin idioma del juego ni normalización se leen con auto y activada", () => {
    window.localStorage.setItem(
      "frotzia:new-game-options",
      JSON.stringify({ playerLanguage: "es", stylingEnabled: false, streaming: true }),
    );
    expect(getLastNewGameOptions()).toEqual({
      playerLanguage: "es",
      gameLanguage: "auto",
      stylingEnabled: false,
      normalizationEnabled: true,
      streaming: true,
    });
  });

  it("devuelve null si el JSON guardado está corrupto o no tiene la forma esperada", () => {
    window.localStorage.setItem("frotzia:new-game-options", "{invalido");
    expect(getLastNewGameOptions()).toBeNull();
    window.localStorage.setItem(
      "frotzia:new-game-options",
      JSON.stringify({ playerLanguage: 42, stylingEnabled: "sí" }),
    );
    expect(getLastNewGameOptions()).toBeNull();
  });

  it("si el almacenamiento falla devuelve null y no lanza", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("storage blocked");
      },
      setItem: () => {
        throw new Error("storage blocked");
      },
    });
    expect(getLastNewGameOptions()).toBeNull();
    expect(() =>
      setLastNewGameOptions({
        playerLanguage: "en",
        gameLanguage: "auto",
        stylingEnabled: true,
        normalizationEnabled: true,
        streaming: false,
      }),
    ).not.toThrow();
  });
});
