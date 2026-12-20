import type { Repositories } from "../store/repositories.js";
import type { CatalogGame } from "./catalog.js";
import { gameDocId } from "./games-dir.js";

/** Clave de la migración que devuelve a pendiente el "en" manual fijado por el arranque antiguo. */
export const MIGRATION_FIXED_ENGLISH = "games-en-manual-v1";

/**
 * Sincroniza juegos de UN namespace (raíz o subcarpeta) al almacén con ids namespaceados
 * (`<subcarpeta>/<gameId>`; la raíz conserva el gameId pelado). Misma política que el sync de
 * arranque: ruta, título y cabecera se sincronizan; gameLanguage, status, saveVerb y saves se
 * fijan solo al insertar. No ejecuta migraciones (son exclusivas del arranque).
 */
export async function syncCatalogGames(
  repos: Pick<Repositories, "games">,
  games: readonly CatalogGame[],
  gamesDir: string,
): Promise<number> {
  for (const g of games) {
    await repos.games.syncFromCatalog({
      _id: gameDocId(gamesDir, g.gameId),
      storyPath: g.absolutePath,
      title: g.title,
      saves: g.saves,
      header: {
        version: g.header.version,
        release: g.header.release,
        serial: g.header.serial,
        checksum: g.header.checksum,
      },
    });
  }
  return games.length;
}

/**
 * Lleva el catálogo cargado a la base de datos al arrancar. Sincroniza ruta, título y cabecera, y
 * ejecuta una sola vez la migración del idioma fijado (4.3). Devuelve cuántos juegos se migraron.
 */
export async function syncCatalogToStore(
  repos: Pick<Repositories, "games" | "settings">,
  games: readonly CatalogGame[],
): Promise<{ migrated: number }> {
  let migrated = 0;
  if (await repos.settings.claimMigration(MIGRATION_FIXED_ENGLISH)) {
    migrated = await repos.games.resetFixedEnglish();
  }
  for (const g of games) {
    await repos.games.syncFromCatalog({
      _id: g.gameId,
      storyPath: g.absolutePath,
      title: g.title,
      saves: g.saves,
      header: {
        version: g.header.version,
        release: g.header.release,
        serial: g.header.serial,
        checksum: g.header.checksum,
      },
    });
  }
  return { migrated };
}
