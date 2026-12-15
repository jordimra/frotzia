import { promises as fs } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { CatalogEntryInput } from "./catalog.js";

/** Extensiones Z-machine aceptadas (versiones 1 a 8). */
const STORY_FILE = /\.z[1-8]$/i;
/** Manifiesto opcional en el directorio de historias: títulos e ids asignados a mano. */
export const MANIFEST_NAME = "catalog.json";

const manifestSchema = z.object({
  stories: z
    .array(
      z.object({
        file: z.string().min(1),
        gameId: z
          .string()
          .regex(/^[a-z0-9-]{1,64}$/)
          .optional(),
        title: z.string().min(1).max(200).optional(),
      }),
    )
    .default([]),
});

export interface DiscoveryResult {
  /** Entradas candidatas, ordenadas por nombre de fichero. La cabecera se valida después (catalog.ts). */
  readonly entries: readonly CatalogEntryInput[];
  /** Incidencias no fatales: van al log del servidor. */
  readonly warnings: readonly string[];
}

/** gameId derivado del nombre: minúsculas y solo [a-z0-9-]. Vacío = no derivable. */
export function deriveGameId(fileName: string): string {
  return fileName
    .replace(STORY_FILE, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
}

/**
 * Descubre las historias en el directorio (no recursivo). Sin manifiesto, el gameId sale del nombre
 * y el título es el nombre sin extensión. Con `catalog.json`, sus entradas fijan gameId y título
 * de un fichero. Los gameId duplicados excluyen a todos los ficheros que lo producen.
 */
export async function discoverStories(storiesDir: string): Promise<DiscoveryResult> {
  const warnings: string[] = [];
  const names = (await fs.readdir(storiesDir, { withFileTypes: true }))
    .filter((d) => d.isFile() && STORY_FILE.test(d.name))
    .map((d) => d.name)
    .sort();

  const manifest = await readManifest(storiesDir, warnings);
  const byFile = new Map(manifest.map((m) => [m.file, m]));

  const candidates = names.map((file) => {
    const override = byFile.get(file);
    const gameId = override?.gameId ?? deriveGameId(file);
    const title = override?.title ?? file.replace(STORY_FILE, "");
    return { file, gameId, title };
  });

  for (const m of manifest) {
    if (!names.includes(m.file)) warnings.push(`${MANIFEST_NAME}: "${m.file}" no existe en el directorio`);
  }

  const counts = new Map<string, number>();
  for (const c of candidates) counts.set(c.gameId, (counts.get(c.gameId) ?? 0) + 1);

  const entries: CatalogEntryInput[] = [];
  for (const c of candidates) {
    if (c.gameId === "") {
      warnings.push(`${c.file}: no se puede derivar un gameId del nombre; renómbralo o usa ${MANIFEST_NAME}`);
      continue;
    }
    if ((counts.get(c.gameId) ?? 0) > 1) {
      warnings.push(`${c.file}: gameId "${c.gameId}" duplicado; ninguno de los ficheros entra en el catálogo`);
      continue;
    }
    entries.push({ gameId: c.gameId, relativePath: c.file, title: c.title });
  }
  return { entries, warnings };
}

async function readManifest(
  storiesDir: string,
  warnings: string[],
): Promise<z.infer<typeof manifestSchema>["stories"]> {
  let text: string;
  try {
    text = await fs.readFile(join(storiesDir, MANIFEST_NAME), "utf8");
  } catch {
    return [];
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    warnings.push(`${MANIFEST_NAME}: JSON no válido; se ignora`);
    return [];
  }
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) {
    warnings.push(`${MANIFEST_NAME}: formato no válido; se ignora`);
    return [];
  }
  return parsed.data.stories;
}
