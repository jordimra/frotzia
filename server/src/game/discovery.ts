import { promises as fs } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { CatalogEntryInput } from "./catalog.js";

/** Extensiones Z-machine aceptadas (versiones 1 a 8). */
const STORY_FILE = /\.z[1-8]$/i;
/** Manifiesto opcional en el directorio de historias: títulos e ids asignados a mano. */
export const MANIFEST_NAME = "catalog.json";
/** Tope de entradas de introducción por historia y de longitud de cada entrada. */
export const MAX_INTRO_INPUTS = 16;
export const MAX_INTRO_INPUT_CHARS = 200;
/** Tope de longitud de la descripción de una historia en el manifiesto (add-game-library, D6). */
export const MAX_DESCRIPTION_CHARS = 2000;

/**
 * Una entrada de introducción es una línea que el servidor envía al juego tras la introducción.
 * La cadena vacía es una pulsación (Enter sin teclas). No puede llevar saltos de línea.
 * Compartida con la ruta de curaduría de administración (admin-game-intro-inputs).
 */
export const introInputSchema = z
  .string()
  .max(MAX_INTRO_INPUT_CHARS, "la entrada de introducción es demasiado larga")
  .refine((s) => !/[\r\n]/.test(s), "la entrada de introducción no puede llevar saltos de línea");

const storySchema = z.object({
  file: z.string().min(1),
  gameId: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/)
    .optional(),
  title: z.string().min(1).max(200).optional(),
  introInputs: z
    .array(introInputSchema)
    .max(MAX_INTRO_INPUTS, "demasiadas entradas de introducción")
    .optional(),
  saves: z.boolean().optional(),
  /** Descripción opcional del manifiesto (add-game-library, D6): solo texto; lo demás excluye. */
  description: z
    .string()
    .max(MAX_DESCRIPTION_CHARS, "la descripción es demasiado larga")
    .optional(),
});

/** Entrada válida del manifiesto, ya normalizada. */
interface ManifestStory {
  readonly file: string;
  readonly gameId: string | undefined;
  readonly title: string | undefined;
  readonly introInputs: readonly string[];
  readonly saves: boolean;
  readonly description: string | undefined;
  /** true si la entrada del manifiesto no era válida: la historia queda fuera del catálogo. */
  readonly invalid: boolean;
}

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

/** Código de error de sistema de un error de Node ("EACCES", "ENOENT"...). Null si no lo tiene. */
function errCode(err: unknown): string | null {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return null;
}

/**
 * Descubre las historias en el directorio (no recursivo). Sin manifiesto, el gameId sale del nombre
 * y el título es el nombre sin extensión. Con `catalog.json`, sus entradas fijan gameId, título,
 * entradas de introducción, si el juego admite guardado y su descripción (add-game-library, D6).
 * Los gameId duplicados excluyen a todos los ficheros que lo producen. Una entrada del manifiesto
 * inválida (introInputs, saves, título, descripción) excluye solo esa historia y su motivo queda
 * en las incidencias.
 */
export async function discoverStories(storiesDir: string): Promise<DiscoveryResult> {
  const warnings: string[] = [];
  const names = (await fs.readdir(storiesDir, { withFileTypes: true }))
    .filter((d) => d.isFile() && STORY_FILE.test(d.name))
    .map((d) => d.name)
    .sort();

  const manifest = await readManifest(storiesDir, warnings);
  const byFile = new Map(manifest.map((m) => [m.file, m]));
  /** Ficheros con una entrada de manifiesto inválida: quedan fuera del catálogo. */
  const invalidFiles = new Set(manifest.filter((m) => m.invalid === true).map((m) => m.file));

  const candidates = names.map((file) => {
    const override = byFile.get(file);
    const gameId = override?.gameId ?? deriveGameId(file);
    const title = override?.title ?? file.replace(STORY_FILE, "");
    return {
      file,
      gameId,
      title,
      introInputs: override?.introInputs ?? [],
      saves: override?.saves ?? true,
      description: override?.description,
    };
  });

  for (const m of manifest) {
    if (!names.includes(m.file))
      warnings.push(`${MANIFEST_NAME}: "${m.file}" no existe en el directorio`);
  }

  const counts = new Map<string, number>();
  for (const c of candidates) counts.set(c.gameId, (counts.get(c.gameId) ?? 0) + 1);

  const entries: CatalogEntryInput[] = [];
  for (const c of candidates) {
    if (invalidFiles.has(c.file)) continue;
    if (c.gameId === "") {
      warnings.push(
        `${c.file}: no se puede derivar un gameId del nombre; renómbralo o usa ${MANIFEST_NAME}`,
      );
      continue;
    }
    if ((counts.get(c.gameId) ?? 0) > 1) {
      warnings.push(
        `${c.file}: gameId "${c.gameId}" duplicado; ninguno de los ficheros entra en el catálogo`,
      );
      continue;
    }
    entries.push({
      gameId: c.gameId,
      relativePath: c.file,
      title: c.title,
      introInputs: c.introInputs,
      saves: c.saves,
      description: c.description,
    });
  }
  return { entries, warnings };
}

/**
 * Lee el manifiesto. Cada entrada se valida por separado: una inválida excluye solo esa historia.
 * Si el JSON no se puede leer o no es válido, se ignora el manifiesto entero.
 */
async function readManifest(storiesDir: string, warnings: string[]): Promise<ManifestStory[]> {
  let text: string;
  try {
    text = await fs.readFile(join(storiesDir, MANIFEST_NAME), "utf8");
  } catch (err) {
    // Un manifiesto que existe pero no se puede leer (permisos) no es lo mismo que no haberlo:
    // sin él la historia se queda con los valores por defecto y falla al iniciar la partida.
    const code = errCode(err);
    if (code !== "ENOENT") {
      warnings.push(
        `${MANIFEST_NAME}: no se puede leer (${code ?? "error desconocido"}); se ignora y las historias usan los valores por defecto`,
      );
    }
    return [];
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    warnings.push(`${MANIFEST_NAME}: JSON no válido; se ignora`);
    return [];
  }
  const raw = z.object({ stories: z.array(z.unknown()) }).safeParse(json);
  if (!raw.success) {
    warnings.push(`${MANIFEST_NAME}: formato no válido; se ignora`);
    return [];
  }
  const stories: ManifestStory[] = [];
  for (const item of raw.data.stories) {
    const parsed = storySchema.safeParse(item);
    if (!parsed.success) {
      const file =
        typeof item === "object" &&
        item !== null &&
        typeof (item as { file?: unknown }).file === "string"
          ? (item as { file: string }).file
          : "?";
      warnings.push(
        `${MANIFEST_NAME}: entrada "${file}" no válida; la historia no entra en el catálogo`,
      );
      stories.push({
        file,
        gameId: undefined,
        title: undefined,
        introInputs: [],
        saves: true,
        description: undefined,
        invalid: true,
      });
      continue;
    }
    stories.push({
      file: parsed.data.file,
      gameId: parsed.data.gameId,
      title: parsed.data.title,
      introInputs: parsed.data.introInputs ?? [],
      saves: parsed.data.saves ?? true,
      description: parsed.data.description,
      invalid: false,
    });
  }
  return stories;
}
