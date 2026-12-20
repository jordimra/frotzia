/**
 * Tests del registro vivo del catálogo (add-ifdb-download, D5): un fichero nuevo en el directorio
 * de historias entra en el catálogo tras `reload()` sin reiniciar, y la referencia del array que
 * conservan los consumidores sigue siendo la misma.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCatalogRegistry } from "../src/game/catalog-registry.js";
import type { CatalogGame } from "../src/game/catalog.js";
import type { Repositories } from "../src/store/repositories.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "frotzia-registry-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Cabecera Z-machine mínima válida (64 bytes). */
function zStoryBytes(version = 5): Buffer {
  const buf = Buffer.alloc(64);
  buf[0x00] = version;
  buf[0x02] = 0;
  buf[0x03] = 1;
  Buffer.from("123456").copy(buf, 0x12);
  return buf;
}

function fakeRepos(): {
  repos: Pick<Repositories, "games" | "settings">;
  syncFromCatalog: ReturnType<typeof vi.fn>;
} {
  const syncFromCatalog = vi.fn(async () => undefined);
  return {
    repos: {
      games: { syncFromCatalog } as unknown as Pick<Repositories, "games">["games"],
      settings: { claimMigration: vi.fn(async () => false) } as unknown as Pick<
        Repositories,
        "settings"
      >["settings"],
    },
    syncFromCatalog,
  };
}

describe("createCatalogRegistry", () => {
  it("reload() incorpora un fichero nuevo del directorio sin reiniciar", async () => {
    writeFileSync(join(dir, "aisle.z5"), zStoryBytes());
    const { repos, syncFromCatalog } = fakeRepos();
    const registry = createCatalogRegistry({ storiesDir: dir, repos, initial: [] });
    const ref = registry.games;
    expect(ref).toHaveLength(0);

    writeFileSync(join(dir, "nuevo.z5"), zStoryBytes(6));
    await registry.reload();

    expect(ref).toBe(registry.games);
    expect(ref.map((g: CatalogGame) => g.gameId).sort()).toEqual(["aisle", "nuevo"]);
    expect(ref.find((g) => g.gameId === "nuevo")?.header.version).toBe(6);
    // Cada recarga sincroniza la carga completa con la base de datos.
    expect(syncFromCatalog).toHaveBeenCalledTimes(2);
  });

  it("un fichero inválido no entra en el catálogo y se avisa", async () => {
    const { repos } = fakeRepos();
    const warn = vi.fn();
    const registry = createCatalogRegistry({ storiesDir: dir, repos, initial: [], warn });
    writeFileSync(join(dir, "roto.z5"), "esto no es una historia z");
    await registry.reload();
    expect(registry.games).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("roto"));
  });
});
