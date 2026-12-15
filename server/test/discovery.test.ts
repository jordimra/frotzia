import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deriveGameId, discoverStories } from "../src/game/discovery.js";
import { loadCatalog } from "../src/game/catalog.js";

const FIXTURES = resolve(import.meta.dirname, "../../fixtures/stories");

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "frotzia-stories-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("deriveGameId", () => {
  it("usa el nombre en minúsculas sin extensión ni separadores", () => {
    expect(deriveGameId("Advent.z5")).toBe("advent");
    expect(deriveGameId("Pueblo Fantasma.z8")).toBe("pueblofantasma");
    expect(deriveGameId("!!!.z3")).toBe("");
  });
});

describe("discoverStories", () => {
  it("lista varias historias con gameId derivado y título por defecto", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "Aisle.z5"));
    copyFileSync(join(FIXTURES, "PuebloFantasma.z5"), join(dir, "PuebloFantasma.z5"));
    const found = await discoverStories(dir);
    expect(found.entries.map((e) => [e.gameId, e.title])).toEqual([
      ["advent", "Advent"],
      ["aisle", "Aisle"],
      ["pueblofantasma", "PuebloFantasma"],
    ]);
    expect(found.warnings).toEqual([]);
  });

  it("ignora ficheros que no son historias, subdirectorios y el manifiesto de descargas", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    writeFileSync(join(dir, "manifest.json"), "{}");
    writeFileSync(join(dir, "notas.txt"), "hola");
    mkdirSync(join(dir, "sub"));
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "sub", "Aisle.z5"));
    const found = await discoverStories(dir);
    expect(found.entries.map((e) => e.gameId)).toEqual(["advent"]);
  });

  it("usa el título del manifiesto catalog.json", async () => {
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "Aisle.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "Aisle.z5", title: "El pasillo" }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries).toEqual([{ gameId: "aisle", relativePath: "Aisle.z5", title: "El pasillo" }]);
  });

  it("el manifiesto puede fijar el gameId de un fichero", async () => {
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "Aisle.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "Aisle.z5", gameId: "pasillo" }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries[0]?.gameId).toBe("pasillo");
  });

  it("gameId duplicado: ninguno entra y el conflicto queda en las incidencias", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "advent!.z5"));
    const found = await discoverStories(dir);
    expect(found.entries).toEqual([]);
    expect(found.warnings.filter((w) => w.includes("duplicado"))).toHaveLength(2);
  });

  it("manifiesto con JSON inválido: se ignora con aviso y el catálogo sigue funcionando", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    writeFileSync(join(dir, "catalog.json"), "{no es json");
    const found = await discoverStories(dir);
    expect(found.entries.map((e) => e.gameId)).toEqual(["advent"]);
    expect(found.warnings.some((w) => w.includes("catalog.json"))).toBe(true);
  });

  it("directorio sin historias válidas: catálogo vacío sin error", async () => {
    writeFileSync(join(dir, "notas.txt"), "x");
    const found = await discoverStories(dir);
    expect(found.entries).toEqual([]);
  });

  it("las entradas descubiertas pasan la validación de cabecera del catálogo", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "Aisle.z5"));
    const found = await discoverStories(dir);
    const loaded = await loadCatalog(dir, found.entries);
    expect(loaded.games.map((g) => g.gameId)).toEqual(["advent", "aisle"]);
    expect(loaded.rejected).toEqual([]);
  });
});
