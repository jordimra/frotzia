import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getSessionStreaming,
  removeSessionStreaming,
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
