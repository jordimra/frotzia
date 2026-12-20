/**
 * Namespace de carpetas de juegos (add-configurable-games-folder, D2/D3).
 *
 * La raíz de juegos (`STORIES_DIR`) contiene subcarpetas que cada usuario puede señalar en sus
 * ajustes. El identificador de documento de juego namespacea la subcarpeta (`<subcarpeta>/<gameId>`)
 * para que dos bibliotecas con el mismo nombre de fichero no colisionen; la raíz conserva el
 * `gameId` pelado, de modo que los datos existentes siguen resolviéndose sin migración.
 */
import { isAbsolute } from "node:path";

/** Longitud máxima aceptada de una subcarpeta relativa. */
export const GAMES_DIR_MAX_LEN = 512;

/**
 * Normaliza una subcarpeta relativa: sin espacios sobrantes ni barras inicial/final.
 * La cadena vacía significa la raíz entera.
 */
export function normalizeGamesDir(raw: string): string {
  return raw.trim().replace(/^\/+/, "").replace(/\/+$/, "");
}

/**
 * Valida la forma de una subcarpeta escrita por el usuario: relativa, no absoluta, sin segmentos
 * `.` o `..` y no vacía tras normalizar. La contención real dentro de la raíz se comprueba al
 * resolver el catálogo (realpath), no al guardar: la subcarpeta puede aún no existir.
 */
export function isSafeGamesDir(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > GAMES_DIR_MAX_LEN) return false;
  if (isAbsolute(trimmed) || trimmed.startsWith("/")) return false;
  const parts = normalizeGamesDir(trimmed)
    .split("/")
    .filter((p) => p.length > 0);
  return parts.length > 0 && parts.every((p) => p !== "." && p !== "..");
}

/**
 * Identificador de documento de juego para un namespace: raíz → `gameId` pelado; subcarpeta →
 * `<subcarpeta>/<gameId>`. Es inequívoco porque `gameId` solo admite `[a-z0-9-]` (sin `/`):
 * el parseo separa por el último `/`.
 */
export function gameDocId(gamesDir: string, gameId: string): string {
  const dir = normalizeGamesDir(gamesDir);
  return dir === "" ? gameId : `${dir}/${gameId}`;
}

/** Inverso de `gameDocId`: `{ gamesDir, gameId }` a partir del identificador de documento. */
export function parseGameDocId(id: string): { gamesDir: string; gameId: string } {
  const i = id.lastIndexOf("/");
  if (i < 0) return { gamesDir: "", gameId: id };
  return { gamesDir: id.slice(0, i), gameId: id.slice(i + 1) };
}
