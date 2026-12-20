/**
 * Helpers de namespace de carpetas de juegos (add-configurable-games-folder, D2/D3):
 * normalización, validación de forma e identificadores `<subcarpeta>/<gameId>` con parseo
 * inequívoco (el gameId solo admite `[a-z0-9-]`, sin `/`).
 */
import { describe, expect, it } from "vitest";
import {
  GAMES_DIR_MAX_LEN,
  gameDocId,
  isSafeGamesDir,
  normalizeGamesDir,
  parseGameDocId,
} from "../src/game/games-dir.js";

describe("normalizeGamesDir", () => {
  it("quita espacios y barras inicial/final", () => {
    expect(normalizeGamesDir("  /clasics/retro/  ")).toBe("clasics/retro");
    expect(normalizeGamesDir("clasics")).toBe("clasics");
  });

  it("la raíz y lo vacío normalizan a cadena vacía", () => {
    expect(normalizeGamesDir("/")).toBe("");
    expect(normalizeGamesDir("")).toBe("");
    expect(normalizeGamesDir("   ")).toBe("");
  });
});

describe("isSafeGamesDir", () => {
  it("acepta subcarpetas relativas simples y anidadas", () => {
    expect(isSafeGamesDir("clasics")).toBe(true);
    expect(isSafeGamesDir("a/b/c")).toBe(true);
  });

  it("rechaza rutas absolutas, segmentos . o .., vacíos y excesivamente largas", () => {
    expect(isSafeGamesDir("../otros")).toBe(false);
    expect(isSafeGamesDir("clasics/..")).toBe(false);
    expect(isSafeGamesDir("./clasics")).toBe(false);
    expect(isSafeGamesDir("/raiz")).toBe(false);
    expect(isSafeGamesDir("")).toBe(false);
    expect(isSafeGamesDir("   ")).toBe(false);
    expect(isSafeGamesDir("x".repeat(GAMES_DIR_MAX_LEN + 1))).toBe(false);
  });
});

describe("gameDocId y parseGameDocId", () => {
  it("la raíz conserva el gameId pelado", () => {
    expect(gameDocId("", "zork")).toBe("zork");
    expect(gameDocId("/", "zork")).toBe("zork");
    expect(parseGameDocId("zork")).toEqual({ gamesDir: "", gameId: "zork" });
  });

  it("las subcarpetas namespacean el gameId", () => {
    expect(gameDocId("clasics", "zork")).toBe("clasics/zork");
    expect(gameDocId("/clasics/", "zork")).toBe("clasics/zork");
    expect(gameDocId("a/b", "mi-juego")).toBe("a/b/mi-juego");
  });

  it("el parseo separa por el último slash y conserva subcarpetas anidadas", () => {
    expect(parseGameDocId("clasics/zork")).toEqual({ gamesDir: "clasics", gameId: "zork" });
    expect(parseGameDocId("a/b/mi-juego")).toEqual({ gamesDir: "a/b", gameId: "mi-juego" });
  });

  it("ida y vuelta: cualquier namespace válido se recupera intacto", () => {
    for (const [dir, id] of [
      ["", "zork"],
      ["clasics", "zork"],
      ["a/b", "mi-juego"],
      ["deep/nested/dir", "pueblofantasma"],
    ] as const) {
      expect(parseGameDocId(gameDocId(dir, id))).toEqual({ gamesDir: dir, gameId: id });
    }
  });
});
