/**
 * Importación de un juego de IFDB al catálogo (add-ifdb-download, D4 y D5).
 *
 * El `gameId` deriva de forma estable del TUID (`ifdb-<tuid>`), el fichero se escribe con la
 * extensión de su versión de cabecera (`.z1`–`.z8`) y la entrada del manifiesto `catalog.json`
 * fija gameId y título para conservarlos entre arranques. Importar dos veces el mismo juego no
 * lo duplica: la segunda importación responde el mismo identificador sin descargar nada.
 */
import { promises as fs } from "node:fs";
import {
  findManifestEntryIndex,
  readManifestStories,
  writeManifestStories,
} from "../game/manifest.js";
import type { IfdbClientOptions } from "./client.js";
import { getIfdbGame, IfdbError } from "./client.js";
import type { DownloadPolicy } from "./download.js";
import {
  DownloadError,
  downloadRejection,
  fetchStoryFile,
  writeStoryFileAtomically,
} from "./download.js";

/** Tope de longitud del título del manifiesto (esquema de discovery.ts). */
const MAX_TITLE_CHARS = 200;
/** El esquema de gameId exige este patrón (discovery.ts). */
const GAME_ID_PATTERN = /^[a-z0-9-]{1,64}$/;

/** Motivos por los que la petición de importación se rechaza sin consultar ficheros. */
export type ImportRejectionReason =
  | "unknown_link"
  | "not_playable"
  | "not_z_code"
  | "not_https"
  | "host_not_allowed"
  | "invalid_tuid";

export class ImportRejection extends Error {
  readonly reason: ImportRejectionReason;

  constructor(reason: ImportRejectionReason) {
    super(`importación rechazada: ${reason}`);
    this.name = "ImportRejection";
    this.reason = reason;
  }
}

export interface ImportedGame {
  readonly gameId: string;
  readonly title: string;
}

export interface ImportDeps {
  readonly client: IfdbClientOptions;
  readonly policy: DownloadPolicy;
  readonly storiesDir: string;
  /** Recarga el catálogo vivo tras importar (D5). */
  readonly reload: () => Promise<void>;
  /** Inyectable para pruebas; por defecto, `fetch` global. */
  readonly fetch?: typeof fetch | undefined;
}

/** `gameId` estable derivado del TUID (D4). */
export function gameIdForTuid(tuid: string): string {
  return `ifdb-${tuid.toLowerCase()}`;
}

/** Título utilizable del manifiesto: sin espacios sobrantes y acotado a su esquema. */
function manifestTitle(title: string): string {
  return title.trim().slice(0, MAX_TITLE_CHARS);
}

/** Fichero `.z1`–`.z8` ya presente para el gameId, si existe (idempotencia). */
async function findExistingFile(storiesDir: string, gameId: string): Promise<string | null> {
  const names = await fs.readdir(storiesDir).catch(() => [] as string[]);
  const found = names.find((n) => new RegExp(`^${gameId}\\.z[1-8]$`, "i").test(n));
  return found ?? null;
}

/**
 * Importa la opción `linkIndex` de la ficha de IFDB `tuid`: la valida contra la política, la
 * descarga de forma segura, la escribe en el directorio de historias, fija su entrada en el
 * manifiesto y recarga el catálogo vivo. Idempotente por gameId.
 */
export async function importGameFromIfdb(
  tuid: string,
  linkIndex: number,
  deps: ImportDeps,
): Promise<ImportedGame> {
  const game = await getIfdbGame(tuid, deps.client);
  const link = game.downloads[linkIndex];
  if (link === undefined) throw new ImportRejection("unknown_link");
  const rejection = downloadRejection(link, deps.policy);
  if (rejection !== null) throw new ImportRejection(rejection);

  const gameId = gameIdForTuid(tuid);
  if (!GAME_ID_PATTERN.test(gameId)) throw new ImportRejection("invalid_tuid");
  const title = manifestTitle(game.title);

  // Idempotencia: si el fichero ya está en el directorio, no se descarga ni se recarga.
  const existing = await findExistingFile(deps.storiesDir, gameId);
  if (existing !== null) return { gameId, title };

  // El manifiesto se valida antes de descargar: si no puede leerse, la importación aborta sin
  // haber escrito nada en el directorio de historias.
  const stories = await readManifestStories(deps.storiesDir).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    throw new DownloadError(`${message}; la importación se aborta`);
  });

  const bytes = await fetchStoryFile(link.url, deps.policy, deps.fetch ?? fetch);
  const written = await writeStoryFileAtomically(deps.storiesDir, gameId, bytes);
  // La entrada de la importación sustituye a la que coincidiera (si la había) y el resto del
  // manifiesto se conserva tal cual.
  const entry = { file: written.fileName, gameId, title };
  const index = findManifestEntryIndex(stories, written.fileName, gameId);
  const next =
    index === -1 ? [...stories, entry] : stories.map((s, i) => (i === index ? entry : s));
  await writeManifestStories(deps.storiesDir, next);
  await deps.reload();
  return { gameId, title };
}

// La cola serializada vive en game/manifest.ts (la comparten la importación y la curaduría
// de descripciones); se reexporta aquí por compatibilidad con sus consumidores.
export { createSerialQueue } from "../game/manifest.js";

export { DownloadError, IfdbError };
