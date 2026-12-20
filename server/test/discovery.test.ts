import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deriveGameId, discoverStories, MAX_INTRO_INPUTS } from "../src/game/discovery.js";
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
    expect(found.entries).toEqual([
      {
        gameId: "aisle",
        relativePath: "Aisle.z5",
        title: "El pasillo",
        introInputs: [],
        saves: true,
      },
    ]);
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

  it("manifiesto que existe pero no se puede leer: aviso con el motivo, no silencio", async () => {
    // Un directorio donde debería estar el manifiesto no se puede leer como fichero.
    // Ocurre igual con permisos restrictivos, que es el caso del despliegue real.
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    mkdirSync(join(dir, "catalog.json"));
    const found = await discoverStories(dir);
    // Sin manifiesto legible: la historia entra con los valores por defecto.
    expect(found.entries.map((e) => e.gameId)).toEqual(["advent"]);
    // Pero el problema queda registrado, no se pierde en silencio.
    expect(found.warnings.some((w) => w.includes("catalog.json"))).toBe(true);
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

describe("discoverStories: introInputs y saves", () => {
  it("conserva las entradas de introducción declaradas en el manifiesto", async () => {
    copyFileSync(join(FIXTURES, "PuebloFantasma.z5"), join(dir, "PuebloFantasma.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "PuebloFantasma.z5", introInputs: ["j"] }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries[0]?.introInputs).toEqual(["j"]);
    expect(found.warnings).toEqual([]);
  });

  it("sin manifiesto no hay entradas de introducción y el juego admite guardado", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    const found = await discoverStories(dir);
    expect(found.entries[0]?.introInputs).toEqual([]);
    expect(found.entries[0]?.saves).toBe(true);
  });

  it("una entrada de introducción con salto de línea deja el juego fuera del catálogo", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "Advent.z5", introInputs: ["a\nb"] }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries).toEqual([]);
    expect(found.warnings.some((w) => w.includes("Advent.z5"))).toBe(true);
  });

  it("una entrada de introducción demasiado larga deja el juego fuera del catálogo", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "Advent.z5", introInputs: ["x".repeat(201)] }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries).toEqual([]);
    expect(found.warnings.some((w) => w.includes("Advent.z5"))).toBe(true);
  });

  it("demasiadas entradas de introducción dejan el juego fuera del catálogo", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({
        stories: [{ file: "Advent.z5", introInputs: Array(MAX_INTRO_INPUTS + 1).fill("a") }],
      }),
    );
    const found = await discoverStories(dir);
    expect(found.entries).toEqual([]);
    expect(found.warnings.some((w) => w.includes("Advent.z5"))).toBe(true);
  });

  it("el tope de entradas de introducción es aceptado tal cual", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    const inputs = Array(MAX_INTRO_INPUTS).fill(" ");
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "Advent.z5", introInputs: inputs }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries[0]?.introInputs).toEqual(inputs);
    expect(found.warnings).toEqual([]);
  });

  it("un saves que no es booleano deja el juego fuera del catálogo", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "Advent.z5", saves: "no" }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries).toEqual([]);
    expect(found.warnings.some((w) => w.includes("Advent.z5"))).toBe(true);
  });

  it("saves: false marca el juego como sin guardado", async () => {
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "Aisle.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "Aisle.z5", saves: false }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries[0]?.saves).toBe(false);
    expect(found.warnings).toEqual([]);
  });

  it("una entrada inválida solo excluye su historia, no las demás", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "Aisle.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({
        stories: [
          { file: "Advent.z5", introInputs: ["a\nb"] },
          { file: "Aisle.z5", title: "El pasillo" },
        ],
      }),
    );
    const found = await discoverStories(dir);
    expect(found.entries.map((e) => e.gameId)).toEqual(["aisle"]);
    expect(found.warnings.some((w) => w.includes("Advent.z5"))).toBe(true);
  });
});

describe("discoverStories: descripción del manifiesto (add-game-library)", () => {
  it("conserva la descripción declarada y la propaga al catálogo", async () => {
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "Aisle.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "Aisle.z5", description: "Un pasillo infinito." }] }),
    );
    const found = await discoverStories(dir);
    expect(found.entries[0]?.description).toBe("Un pasillo infinito.");
    expect(found.warnings).toEqual([]);
    const loaded = await loadCatalog(dir, found.entries);
    expect(loaded.games[0]?.description).toBe("Un pasillo infinito.");
  });

  it("una descripción que no es texto deja el juego fuera del catálogo con su motivo", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    copyFileSync(join(FIXTURES, "Aisle.z5"), join(dir, "Aisle.z5"));
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({
        stories: [
          { file: "Advent.z5", description: 42 },
          { file: "Aisle.z5", title: "El pasillo" },
        ],
      }),
    );
    const found = await discoverStories(dir);
    expect(found.entries.map((e) => e.gameId)).toEqual(["aisle"]);
    expect(found.warnings.some((w) => w.includes("Advent.z5"))).toBe(true);
  });

  it("sin descripción declarada el juego entra sin descripción", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    const found = await discoverStories(dir);
    expect(found.entries[0]?.description).toBeUndefined();
    const loaded = await loadCatalog(dir, found.entries);
    expect(loaded.games[0]?.description).toBeUndefined();
  });
});
