/**
 * Registro vivo del catálogo de historias (add-ifdb-download, D5). Los consumidores conservan la
 * MISMA referencia de array: `reload()` reejecuta descubrimiento + carga + sincronización con la
 * base de datos y sustituye el contenido en sitio, de modo que un juego importado en tiempo de
 * ejecución entra en el listado sin reiniciar el servidor.
 */
import type { Repositories } from "../store/repositories.js";
import { loadCatalog, type CatalogGame } from "./catalog.js";
import { syncCatalogToStore } from "./catalog-sync.js";
import { discoverStories } from "./discovery.js";

export interface CatalogRegistry {
  /**
   * Juegos del catálogo. La referencia del array es estable: `reload()` reemplaza su contenido.
   * Tratar como de solo lectura.
   */
  readonly games: CatalogGame[];
  /** Recarga el catálogo desde el directorio de historias y sincroniza con la base de datos. */
  reload(): Promise<void>;
}

export interface CatalogRegistryOptions {
  readonly storiesDir: string;
  readonly repos: Pick<Repositories, "games" | "settings">;
  /** Estado inicial del catálogo (el cargado en el arranque). */
  readonly initial: readonly CatalogGame[];
  /** Incidencias del recarga (avisos y exclusiones); por defecto, se ignoran. */
  readonly warn?: (message: string) => void;
}

export function createCatalogRegistry(opts: CatalogRegistryOptions): CatalogRegistry {
  const games: CatalogGame[] = [...opts.initial];
  return {
    games,
    async reload(): Promise<void> {
      const discovered = await discoverStories(opts.storiesDir);
      const loaded = await loadCatalog(opts.storiesDir, discovered.entries);
      for (const w of discovered.warnings) opts.warn?.(`catálogo: ${w}`);
      for (const r of loaded.rejected) {
        opts.warn?.(`catálogo: entrada ${r.gameId} excluida (${r.reason})`);
      }
      // Sincroniza rutas, títulos y cabeceras sin sobrescribir correcciones manuales (4.3).
      await syncCatalogToStore(opts.repos, loaded.games);
      games.length = 0;
      games.push(...loaded.games);
    },
  };
}
