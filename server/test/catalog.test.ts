import { mkdtempSync, mkdirSync, copyFileSync, symlinkSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadCatalog, resolveStoryPath } from "../src/game/catalog.js";

const here = dirname(fileURLToPath(import.meta.url));
const aisleSrc = join(here, "..", "..", "fixtures", "stories", "Aisle.z5");

let root: string;
let outside: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "frotzia-stories-"));
  outside = mkdtempSync(join(tmpdir(), "frotzia-outside-"));
  copyFileSync(aisleSrc, join(root, "aisle.z5"));
  writeFileSync(join(root, "broken.z5"), "esto no es una historia z");
  writeFileSync(join(outside, "secret.z5"), "fuera");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

describe("loadCatalog", () => {
  it("carga una historia válida con su cabecera", async () => {
    const res = await loadCatalog(root, [
      { gameId: "aisle", relativePath: "aisle.z5", title: "Aisle" },
    ]);
    expect(res.rejected).toEqual([]);
    expect(res.games).toHaveLength(1);
    expect(res.games[0]?.header.release).toBe(1);
  });

  it("propaga introInputs y saves al catálogo de partidas", async () => {
    const res = await loadCatalog(root, [
      {
        gameId: "pueblo",
        relativePath: "aisle.z5",
        title: "Pueblo",
        introInputs: ["j"],
        saves: false,
      },
    ]);
    expect(res.games[0]?.introInputs).toEqual(["j"]);
    expect(res.games[0]?.saves).toBe(false);
  });

  it("sin introInputs ni saves declarados, el juego tiene guardado y sin introducción", async () => {
    const res = await loadCatalog(root, [
      { gameId: "advent", relativePath: "aisle.z5", title: "Advent" },
    ]);
    expect(res.games[0]?.introInputs).toEqual([]);
    expect(res.games[0]?.saves).toBe(true);
  });

  it("excluye entradas con .. que escapan del directorio", async () => {
    const res = await loadCatalog(root, [
      {
        gameId: "evil",
        relativePath: "../" + outside.split(/[\\/]/).pop() + "/secret.z5",
        title: "x",
      },
    ]);
    expect(res.games).toEqual([]);
    expect(res.rejected).toEqual([{ gameId: "evil", reason: "outside_stories_dir" }]);
  });

  it("excluye rutas absolutas", async () => {
    const res = await loadCatalog(root, [
      { gameId: "abs", relativePath: join(outside, "secret.z5"), title: "x" },
    ]);
    expect(res.rejected).toEqual([{ gameId: "abs", reason: "outside_stories_dir" }]);
  });

  it("excluye ficheros ausentes", async () => {
    const res = await loadCatalog(root, [{ gameId: "gone", relativePath: "nope.z5", title: "x" }]);
    expect(res.rejected).toEqual([{ gameId: "gone", reason: "missing_file" }]);
  });

  it("excluye ficheros sin cabecera Z-machine válida", async () => {
    const res = await loadCatalog(root, [
      { gameId: "broken", relativePath: "broken.z5", title: "x" },
    ]);
    expect(res.rejected).toEqual([{ gameId: "broken", reason: "invalid_z_header" }]);
  });

  it("excluye enlaces simbólicos que apuntan fuera del directorio", async () => {
    try {
      symlinkSync(join(outside, "secret.z5"), join(root, "link.z5"), "file");
    } catch (err) {
      // En Windows crear symlinks requiere el modo desarrollador o privilegios de administrador.
      if ((err as NodeJS.ErrnoException).code === "EPERM") return;
      throw err;
    }
    const res = await loadCatalog(root, [{ gameId: "link", relativePath: "link.z5", title: "x" }]);
    expect(res.games).toEqual([]);
    expect(res.rejected).toEqual([{ gameId: "link", reason: "outside_stories_dir" }]);
  });

  it("no acepta un directorio como historia", async () => {
    mkdirSync(join(root, "dir.z5"));
    const res = await resolveStoryPath(root, "dir.z5");
    expect(res).toEqual({ ok: false, reason: "not_a_file" });
  });
});
