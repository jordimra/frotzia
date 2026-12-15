/**
 * Catálogo de desarrollo de la 2.2: solo gameId -> fichero fijo dentro de STORIES_DIR.
 * Las rutas nunca vienen del cliente. El catálogo persistente llega con la 4.2 y MongoDB.
 */
import { resolveStoryPath } from "./catalog.js";

export interface DevStory {
  readonly gameId: string;
  readonly absolutePath: string;
}

export interface DevCatalogEntry {
  readonly gameId: string;
  readonly relativePath: string;
}

export async function resolveDevStory(
  storiesDir: string,
  entries: readonly DevCatalogEntry[],
  gameId: string,
): Promise<DevStory | null> {
  const entry = entries.find((e) => e.gameId === gameId);
  if (!entry) return null;
  const resolved = await resolveStoryPath(storiesDir, entry.relativePath);
  if (!resolved.ok) return null;
  return { gameId, absolutePath: resolved.absolutePath };
}
