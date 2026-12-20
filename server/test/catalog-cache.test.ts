/**
 * Caché de catálogos por carpeta (add-configurable-games-folder, D5): descubrimiento por
 * subcarpeta, clave normalizada compartida, recarga al caducar el TTL, carpetas inexistentes y
 * symlinks que escapan de la raíz, y sync lazy con ids namespaceados.
 */
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCatalogCache } from "../src/game/catalog-cache.js";
import { syncCatalogGames } from "../src/game/catalog-sync.js";
import type { CatalogGame } from "../src/game/catalog.js";
import type { Repositories } from "../src/store/repositories.js";

const here = dirname(fileURLToPath(import.meta.url));
const aisleSrc = join(here, "..", "..", "fixtures", "stories", "Aisle.z5");

let root: string;
let outside: string;

function copyAisle(dest: string, name = "aisle.z5"): void {
  mkdirSync(dest, { recursive: true });
  copyFileSync(aisleSrc, join(dest, name));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "frotzia-cache-root-"));
  outside = mkdtempSync(join(tmpdir(), "frotzia-cache-outside-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

describe("createCatalogCache", () => {
  it("descubre la raíz y cada subcarpeta por separado, con sync namespaceado", async () => {
    copyAisle(root);
    copyAisle(join(root, "clasics"));
    copyAisle(join(root, "otras"));
    const sync = vi.fn(async (games: readonly CatalogGame[], gamesDir: string) => {
      // El mock no hace nada: las llamadas se inspeccionan vía mock.calls más abajo.
      void games;
      void gamesDir;
    });
    const cache = createCatalogCache({ storiesDir: root, sync });

    const rootGames = await cache.catalogFor("");
    const clasics = await cache.catalogFor("clasics");
    const otras = await cache.catalogFor("otras");
    expect(rootGames.map((g) => g.gameId)).toEqual(["aisle"]);
    expect(clasics.map((g) => g.gameId)).toEqual(["aisle"]);
    // Dos subcarpetas con el mismo fichero: juegos distintos (ids namespaceados), sin colisión.
    expect(clasics[0]?.absolutePath).not.toBe(otras[0]?.absolutePath);
    expect(clasics[0]?.absolutePath).toContain("clasics");
    expect(sync.mock.calls.map(([games, dir]) => [dir, games.length])).toEqual([
      ["", 1],
      ["clasics", 1],
      ["otras", 1],
    ]);
    // El sync usa ids namespaceados: la raíz pelada, las subcarpetas con prefijo.
    const syncFromCatalog = vi.fn(async () => undefined);
    const syncRepos = { games: { syncFromCatalog } } as unknown as Pick<Repositories, "games">;
    await syncCatalogGames(syncRepos, clasics, "clasics");
    expect(syncFromCatalog).toHaveBeenCalledWith(expect.objectContaining({ _id: "clasics/aisle" }));
  });

  it("comparte la entrada entre claves normalizadas equivalentes", async () => {
    copyAisle(join(root, "clasics"));
    const cache = createCatalogCache({ storiesDir: root });
    const first = await cache.catalogFor("  clasics/  ");
    const second = await cache.catalogFor("clasics");
    expect(first).toHaveLength(1);
    // Misma referencia: la segunda llamada sirvió de la caché (normalización equivalente).
    expect(second).toBe(first);
  });

  it("recarga al caducar el TTL (ficheros nuevos de la carpeta)", async () => {
    copyAisle(join(root, "clasics"));
    let t = 0;
    const cache = createCatalogCache({ storiesDir: root, ttlMs: 60_000, now: () => t });
    expect(await cache.catalogFor("clasics")).toHaveLength(1);
    copyAisle(join(root, "clasics"), "second.z5");
    t = 30_000;
    expect(await cache.catalogFor("clasics")).toHaveLength(1);
    t = 60_001;
    expect(await cache.catalogFor("clasics")).toHaveLength(2);
  });

  it("carpeta inexistente: catálogo vacío sin lanzar y sin sincronizar", async () => {
    const sync = vi.fn(async () => undefined);
    const cache = createCatalogCache({ storiesDir: root, sync });
    expect(await cache.catalogFor("noexiste")).toEqual([]);
    expect(sync).not.toHaveBeenCalled();
  });

  it("un enlace simbólico que escapa de la raíz queda fuera y se registra", async () => {
    copyAisle(outside);
    mkdirSync(join(root, "subs"), { recursive: true });
    symlinkSync(outside, join(root, "subs", "enlace"), "dir");
    const issues: string[] = [];
    const cache = createCatalogCache({ storiesDir: root, onIssue: (m) => issues.push(m) });
    expect(await cache.catalogFor("subs/enlace")).toEqual([]);
    expect(issues.some((m) => m.includes("subs/enlace") && m.includes("fuera de la raíz"))).toBe(
      true,
    );
  });

  it("ficheros inválidos de la subcarpeta se excluyen con incidencia", async () => {
    mkdirSync(join(root, "clasics"), { recursive: true });
    copyAisle(join(root, "clasics"));
    writeFileSync(join(root, "clasics", "broken.z5"), "esto no es una historia z");
    const issues: string[] = [];
    const cache = createCatalogCache({ storiesDir: root, onIssue: (m) => issues.push(m) });
    const games = await cache.catalogFor("clasics");
    expect(games.map((g) => g.gameId)).toEqual(["aisle"]);
    expect(issues.some((m) => m.includes("broken") && m.includes("invalid_z_header"))).toBe(true);
  });
});
