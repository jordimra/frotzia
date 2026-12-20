/**
 * Importación de un juego de IFDB al catálogo (add-ifdb-download, D4 y D5).
 *
 * El `gameId` deriva de forma estable del TUID (`ifdb-<tuid>`), el fichero se escribe con la
 * extensión de su versión de cabecera (`.z1`–`.z8`) y la entrada del manifiesto `catalog.json`
 * fija gameId y título para conservarlos entre arranques. Importar dos veces el mismo juego no
 * lo duplica: la segunda importación responde el mismo identificador sin descargar nada.
 */
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { MANIFEST_NAME } from "../game/discovery.js";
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
 * Lee y valida `catalog.json` antes de descargar: un manifiesto ilegible o con forma inesperada
 * aborta la importación en este punto, sin haber escrito aún ningún fichero de historia.
 */
async function readManifestStories(storiesDir: string): Promise<unknown[]> {
  const manifestPath = join(storiesDir, MANIFEST_NAME);
  let text: string;
  try {
    text = await fs.readFile(manifestPath, "utf8");
  } catch (err) {
    if ((err as { code?: string }).code !== "ENOENT") {
      throw new DownloadError(`no se puede leer ${MANIFEST_NAME}; la importación se aborta`);
    }
    return [];
  }
  if (text.trim() === "") return [];
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new DownloadError(`${MANIFEST_NAME} no es JSON válido; la importación se aborta`);
  }
  if (
    typeof json !== "object" ||
    json === null ||
    !Array.isArray((json as { stories?: unknown }).stories)
  ) {
    throw new DownloadError(
      `${MANIFEST_NAME} no tiene la forma esperada; la importación se aborta`,
    );
  }
  return (json as { stories: unknown[] }).stories;
}

/** Escribe el manifiesto con la entrada de la importación, conservando el resto tal cual. */
async function writeManifestEntry(
  storiesDir: string,
  stories: readonly unknown[],
  fileName: string,
  gameId: string,
  title: string,
): Promise<void> {
  const entry = { file: fileName, gameId, title };
  const isEntry = (s: unknown): boolean =>
    typeof s === "object" &&
    s !== null &&
    ((s as { file?: unknown }).file === fileName || (s as { gameId?: unknown }).gameId === gameId);
  const replaced = stories.some(isEntry);
  const next = replaced ? stories.map((s) => (isEntry(s) ? entry : s)) : [...stories, entry];
  await fs.writeFile(
    join(storiesDir, MANIFEST_NAME),
    `${JSON.stringify({ stories: next }, null, 2)}\n`,
    "utf8",
  );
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

  // El manifiesto se valida antes de descargar: si es ilegible, la importación aborta sin
  // haber escrito nada en el directorio de historias.
  const stories = await readManifestStories(deps.storiesDir);

  const bytes = await fetchStoryFile(link.url, deps.policy, deps.fetch ?? fetch);
  const written = await writeStoryFileAtomically(deps.storiesDir, gameId, bytes);
  await writeManifestEntry(deps.storiesDir, stories, written.fileName, gameId, title);
  await deps.reload();
  return { gameId, title };
}

/**
 * Serializa importaciones concurrentes (D5): evita dos descargas solapadas que duplicaran el
 * fichero o dos recargas del catálogo a la vez. Las llamadas se encoluan en orden.
 */
export function createSerialQueue(): { run<T>(task: () => Promise<T>): Promise<T> } {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      const next = tail.then(task, task);
      // La cola nunca rechaza: el error viaja sólo a quien llamó a run.
      tail = next.catch(() => undefined);
      return next;
    },
  };
}

export { DownloadError, IfdbError };
