import { promises as fs } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { parseZHeader, type ZHeader } from "./zheader.js";

export interface CatalogEntryInput {
  readonly gameId: string;
  /** Ruta relativa al directorio de historias. Nunca viene del cliente. */
  readonly relativePath: string;
  readonly title: string;
  /** Entradas que se envían al juego tras la introducción, antes de guardar el turno 0. */
  readonly introInputs?: readonly string[];
  /** false si el juego no admite guardado (se juega sin saves). Por defecto, sí. */
  readonly saves?: boolean;
  /** Descripción del manifiesto (add-game-library, D6); ausente si no se declara. */
  readonly description?: string | undefined;
}

export interface CatalogGame {
  readonly gameId: string;
  readonly title: string;
  /** Ruta absoluta resuelta. Uso interno: no debe exponerse en la API. */
  readonly absolutePath: string;
  readonly header: ZHeader;
  /** Entradas de introducción declaradas en el catálogo (vacía si no las hay). */
  readonly introInputs: readonly string[];
  /** false si el juego no admite guardado. */
  readonly saves: boolean;
  /** Descripción del manifiesto (add-game-library, D6); undefined si no se declara. */
  readonly description?: string | undefined;
}

export type CatalogRejectReason =
  "outside_stories_dir" | "missing_file" | "not_a_file" | "invalid_z_header";

export interface CatalogRejection {
  readonly gameId: string;
  readonly reason: CatalogRejectReason;
}

export interface CatalogLoadResult {
  readonly games: readonly CatalogGame[];
  readonly rejected: readonly CatalogRejection[];
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return (
    rel === "" || (!rel.startsWith("..") && !isAbsolute(rel) && !rel.split(sep).includes(".."))
  );
}

/**
 * Resuelve una entrada del catálogo dentro del directorio de historias.
 * Usa realpath para que enlaces simbólicos que apunten fuera queden excluidos.
 */
export async function resolveStoryPath(
  storiesDir: string,
  relativePath: string,
): Promise<{ ok: true; absolutePath: string } | { ok: false; reason: CatalogRejectReason }> {
  if (isAbsolute(relativePath)) {
    return { ok: false, reason: "outside_stories_dir" };
  }
  const rootReal = await fs.realpath(storiesDir);
  const candidate = resolve(rootReal, relativePath);
  if (!isInside(rootReal, candidate)) {
    return { ok: false, reason: "outside_stories_dir" };
  }
  let real: string;
  try {
    real = await fs.realpath(candidate);
  } catch {
    return { ok: false, reason: "missing_file" };
  }
  if (!isInside(rootReal, real)) {
    return { ok: false, reason: "outside_stories_dir" };
  }
  const stat = await fs.stat(real);
  if (!stat.isFile()) {
    return { ok: false, reason: "not_a_file" };
  }
  return { ok: true, absolutePath: real };
}

/**
 * Carga las entradas del catálogo. Las entradas inválidas, ausentes o externas
 * se excluyen y se devuelven en `rejected` para registrarlas en el log.
 */
export async function loadCatalog(
  storiesDir: string,
  entries: readonly CatalogEntryInput[],
): Promise<CatalogLoadResult> {
  const games: CatalogGame[] = [];
  const rejected: CatalogRejection[] = [];
  for (const entry of entries) {
    const resolved = await resolveStoryPath(storiesDir, entry.relativePath);
    if (!resolved.ok) {
      rejected.push({ gameId: entry.gameId, reason: resolved.reason });
      continue;
    }
    const bytes = await fs.readFile(resolved.absolutePath);
    const parsed = parseZHeader(bytes);
    if (!parsed.ok) {
      rejected.push({ gameId: entry.gameId, reason: "invalid_z_header" });
      continue;
    }
    games.push({
      gameId: entry.gameId,
      title: entry.title,
      absolutePath: resolved.absolutePath,
      header: parsed.header,
      introInputs: entry.introInputs ?? [],
      saves: entry.saves ?? true,
      description: entry.description,
    });
  }
  return { games, rejected };
}
