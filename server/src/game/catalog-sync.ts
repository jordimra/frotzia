import type { Repositories } from "../store/repositories.js";
import type { CatalogGame } from "./catalog.js";

/** Clave de la migración que devuelve a pendiente el "en" manual fijado por el arranque antiguo. */
export const MIGRATION_FIXED_ENGLISH = "games-en-manual-v1";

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
