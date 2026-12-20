/**
 * Lectura y escritura del manifiesto de historias `catalog.json`, compartido por el importador
 * IFDB (add-ifdb-download, D4/D5) y la curaduría de descripciones del panel de administración
 * (admin-game-curation).
 *
 * La lectura es tolerante: si el manifiesto no existe (ENOENT) devuelve una lista vacía. Si no
 * puede leerse, no es JSON válido o no tiene la forma esperada, lanza `ManifestError` y quien
 * llama aborta sin escribir nada. La escritura es atómica (tmp + rename): ante un fallo el
 * manifiesto anterior queda intacto y no hay fichero residual.
 */
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { MANIFEST_NAME } from "./discovery.js";

/** El manifiesto no se pudo leer, validar o escribir; quien llama debe abortar sin dejar estado. */
export class ManifestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ManifestError";
  }
}

/**
 * Lee la lista `stories` del manifiesto en crudo (sin validar cada entrada): ENOENT → lista
 * vacía; cualquier otro fallo es un `ManifestError` que aborta a quien llama.
 */
export async function readManifestStories(storiesDir: string): Promise<unknown[]> {
  const manifestPath = join(storiesDir, MANIFEST_NAME);
  let text: string;
  try {
    text = await fs.readFile(manifestPath, "utf8");
  } catch (err) {
    if ((err as { code?: string }).code === "ENOENT") return [];
    throw new ManifestError(`no se puede leer ${MANIFEST_NAME}: ${String(err)}`);
  }
  if (text.trim() === "") return [];
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ManifestError(`${MANIFEST_NAME} no es JSON válido`);
  }
  if (
    typeof json !== "object" ||
    json === null ||
    !Array.isArray((json as { stories?: unknown }).stories)
  ) {
    throw new ManifestError(`${MANIFEST_NAME} no tiene la forma esperada`);
  }
  return (json as { stories: unknown[] }).stories;
}

/**
 * Cola serializada de escrituras al manifiesto. Compartida entre la importación IFDB y la
 * curaduría de descripciones: evita que un leer-modificar-escribir de una se entrelace con el
 * de otra y pise la entrada ajena. Las llamadas se encoluan en orden.
 */
export interface ManifestQueue {
  run<T>(task: () => Promise<T>): Promise<T>;
}

export function createSerialQueue(): ManifestQueue {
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

/** Índice de la entrada cuyo `file` o `gameId` coinciden; -1 si ninguna lo hace. */
export function findManifestEntryIndex(
  stories: readonly unknown[],
  fileName: string,
  gameId: string,
): number {
  return stories.findIndex(
    (s) =>
      typeof s === "object" &&
      s !== null &&
      ((s as { file?: unknown }).file === fileName ||
        (s as { gameId?: unknown }).gameId === gameId),
  );
}

/**
 * Escribe el manifiesto de forma atómica (`catalog.json.tmp` + rename) con el formato habitual
 * (JSON indentado y final con salto de línea). Ante un fallo se elimina el tmp y se lanza
 * `ManifestError`: el manifiesto anterior queda intacto.
 */
export async function writeManifestStories(
  storiesDir: string,
  stories: readonly unknown[],
): Promise<void> {
  const finalPath = join(storiesDir, MANIFEST_NAME);
  const tmpPath = join(storiesDir, `${MANIFEST_NAME}.tmp`);
  try {
    await fs.writeFile(tmpPath, `${JSON.stringify({ stories }, null, 2)}\n`, "utf8");
    await fs.rename(tmpPath, finalPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw new ManifestError(`no se pudo escribir ${MANIFEST_NAME}: ${String(err)}`);
  }
}
