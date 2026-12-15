import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ZHeader } from "../src/game/zheader.js";
import { saveGame, uniqueSaveName, type SavePort } from "../src/save/save-cycle.js";

const STORY = {} as ZHeader;

describe("uniqueSaveName", () => {
  it("genera <sesión>-<turno>.qzl", () => {
    expect(uniqueSaveName("abc-123", 4)).toBe("abc-123-4.qzl");
  });

  it("rechaza identificadores con separadores de ruta o caracteres raros", () => {
    expect(() => uniqueSaveName("../x", 1)).toThrow();
    expect(() => uniqueSaveName("a/b", 1)).toThrow();
    expect(() => uniqueSaveName("", 1)).toThrow();
  });

  it("rechaza turnos negativos o no enteros", () => {
    expect(() => uniqueSaveName("abc", -1)).toThrow();
    expect(() => uniqueSaveName("abc", 1.5)).toThrow();
  });
});

describe("saveGame (puerto falso)", () => {
  let saveDir: string;
  beforeEach(async () => {
    saveDir = await mkdtemp(join(tmpdir(), "frotzia-savecycle-"));
  });
  afterEach(async () => {
    await rm(saveDir, { recursive: true, force: true });
  });

  it("sin diálogo de fichero devuelve no_dialog y no crea nada", async () => {
    const port: SavePort = { send: async () => ({ output: "No puedo hacer eso." }) };
    const res = await saveGame({
      port,
      saveVerb: "guardar",
      saveDir,
      fileName: "a.qzl",
      story: STORY,
    });
    expect(res).toMatchObject({ ok: false, reason: "no_dialog" });
    expect(await readdir(saveDir)).toEqual([]);
  });

  it("si el juego pide sobrescribir responde n y devuelve overwrite", async () => {
    const sent: string[] = [];
    const port: SavePort = {
      send: async (line) => {
        sent.push(line);
        if (line === "guardar") return { output: "Please enter a filename [X.qzl]:" };
        return { output: "Overwrite existing file?" };
      },
    };
    const res = await saveGame({
      port,
      saveVerb: "guardar",
      saveDir,
      fileName: "a.qzl",
      story: STORY,
    });
    expect(res).toMatchObject({ ok: false, reason: "overwrite" });
    expect(sent).toEqual(["guardar", "a.qzl", "n"]);
  });

  it("si el fichero no aparece devuelve not_written", async () => {
    const port: SavePort = {
      send: async (line) =>
        line === "guardar" ? { output: "Please enter a filename [X.qzl]:" } : { output: "Ok." },
    };
    const res = await saveGame({
      port,
      saveVerb: "guardar",
      saveDir,
      fileName: "a.qzl",
      story: STORY,
    });
    expect(res).toMatchObject({ ok: false, reason: "not_written" });
  });

  it("un fichero que no es Quetzal se rechaza y se borra igualmente", async () => {
    const port: SavePort = {
      send: async (line) => {
        if (line === "guardar") return { output: "Please enter a filename [X.qzl]:" };
        await writeFile(join(saveDir, "a.qzl"), "no es un save");
        return { output: "Ok." };
      },
    };
    const res = await saveGame({
      port,
      saveVerb: "guardar",
      saveDir,
      fileName: "a.qzl",
      story: STORY,
    });
    expect(res).toMatchObject({ ok: false, reason: "invalid_save" });
    expect(existsSync(join(saveDir, "a.qzl"))).toBe(false);
  });
});
