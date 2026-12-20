/**
 * Caché de catálogos por carpeta de juegos (add-configurable-games-folder, D5).
 *
 * Cada carpeta (la raíz o una subcarpeta señalada por un usuario) se descubre de forma no
 * recursiva y se valida una vez; el resultado se conserva en memoria un TTL configurable
 * (60 s por defecto). La clave es la subcarpeta normalizada: varios usuarios con la misma
 * carpeta comparten entrada, y cambiar el ajuste del usuario produce una clave nueva con
 * recarga inmediata. En cada carga fresca se emiten las incidencias (avisos y rechazos) y,
 * si se inyecta, se sincroniza el catálogo al almacén con ids namespaceados.
 */
import { promises as fs } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { discoverStories } from "./discovery.js";
import { loadCatalog, type CatalogGame } from "./catalog.js";
import { normalizeGamesDir } from "./games-dir.js";

/** Caducidad por defecto de una entrada de caché. */
export const CATALOG_TTL_MS = 60_000;

export interface CatalogCacheOptions {
  /** Raíz del árbol de juegos (STORIES_DIR). */
  readonly storiesDir: string;
  readonly ttlMs?: number;
  /** Reloj inyectable para las pruebas. */
  readonly now?: () => number;
  /** Incidencias no fatales (avisos de descubrimiento y entradas rechazadas). */
  readonly onIssue?: (message: string) => void;
  /** Sync lazy al almacén tras una carga fresca (típicamente `syncCatalogGames`). */
  readonly sync?: (games: readonly CatalogGame[], gamesDir: string) => Promise<unknown>;
}

export interface CatalogCache {
  /**
   * Catálogo de una subcarpeta (`""` = raíz). Una carpeta inexistente, ilegible o que escape
   * de la raíz por enlace simbólico devuelve un catálogo vacío sin lanzar.
   */
  catalogFor(gamesDir: string): Promise<readonly CatalogGame[]>;
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return (
    rel === "" || (!rel.startsWith("..") && !isAbsolute(rel) && !rel.split(sep).includes(".."))
  );
}

type SubdirResolution =
  | { readonly ok: true; readonly real: string }
  /** `missing`: la carpeta aún no existe; `escape`: resuelve fuera de la raíz (symlink). */
  | { readonly ok: false; readonly reason: "missing" | "escape" };

/** Resuelve la subcarpeta dentro de la raíz con realpath y aplica la contención. */
async function resolveSubdir(storiesDir: string, dir: string): Promise<SubdirResolution> {
  let rootReal: string;
  try {
    rootReal = await fs.realpath(storiesDir);
  } catch {
    return { ok: false, reason: "missing" };
  }
  const candidate = resolve(rootReal, dir);
  if (!isInside(rootReal, candidate)) return { ok: false, reason: "escape" };
  let real: string;
  try {
    real = await fs.realpath(candidate);
  } catch {
    return { ok: false, reason: "missing" };
  }
  return isInside(rootReal, real) ? { ok: true, real } : { ok: false, reason: "escape" };
}

export function createCatalogCache(opts: CatalogCacheOptions): CatalogCache {
  const ttlMs = opts.ttlMs ?? CATALOG_TTL_MS;
  const now = opts.now ?? Date.now;
  const onIssue = opts.onIssue ?? ((message: string) => console.warn(`catálogo: ${message}`));
  const cache = new Map<string, { games: readonly CatalogGame[]; loadedAt: number }>();

  async function loadFresh(dir: string, subdir: string): Promise<readonly CatalogGame[]> {
    // discoverStories opera sobre la subcarpeta; loadCatalog resuelve contra la raíz con las
    // rutas prefijadas con la subcarpeta para que la contención sea sobre la raíz montada.
    const discovered = await discoverStories(subdir);
    for (const w of discovered.warnings) onIssue(`${dir === "" ? "(raíz)" : dir}: ${w}`);
    const prefix = dir === "" ? "" : `${dir}/`;
    const loaded = await loadCatalog(opts.storiesDir, [
      ...discovered.entries.map((e) => ({ ...e, relativePath: prefix + e.relativePath })),
    ]);
    for (const r of loaded.rejected) {
      onIssue(`${dir === "" ? "(raíz)" : dir}: entrada ${r.gameId} excluida (${r.reason})`);
    }
    if (opts.sync !== undefined) {
      await opts.sync(loaded.games, dir);
    }
    return loaded.games;
  }

  return {
    async catalogFor(gamesDir: string): Promise<readonly CatalogGame[]> {
      const dir = normalizeGamesDir(gamesDir);
      const cached = cache.get(dir);
      if (cached !== undefined && now() - cached.loadedAt <= ttlMs) return cached.games;
      const subdir = await resolveSubdir(opts.storiesDir, dir);
      if (!subdir.ok) {
        if (subdir.reason === "escape") {
          onIssue(
            `${dir === "" ? "(raíz)" : dir}: resuelve fuera de la raíz (enlace simbólico); catálogo vacío`,
          );
        }
        // Carpeta inexistente o que escapa de la raíz: catálogo vacío, sin lanzar.
        const games: readonly CatalogGame[] = [];
        cache.set(dir, { games, loadedAt: now() });
        return games;
      }
      const games = await loadFresh(dir, subdir.real);
      cache.set(dir, { games, loadedAt: now() });
      return games;
    },
  };
}
