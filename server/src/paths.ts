import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Raíz del repositorio (el package.json con "workspaces"), localizada desde la ubicación de este
 * módulo y no desde el directorio de trabajo. Así `.env` y las rutas por defecto son las mismas
 * aunque el servidor se arranque desde `server/` o desde la raíz.
 */
export function findRepoRoot(start: string = dirname(fileURLToPath(import.meta.url))): string {
  let dir = resolve(start);
  for (;;) {
    const pkg = join(dir, "package.json");
    if (existsSync(pkg) && hasWorkspaces(pkg)) return dir;
    const parent = dirname(dir);
    if (parent === dir) return resolve(process.cwd());
    dir = parent;
  }
}

function hasWorkspaces(pkgPath: string): boolean {
  try {
    const json = JSON.parse(readFileSync(pkgPath, "utf8")) as { workspaces?: unknown };
    return Array.isArray(json.workspaces);
  } catch {
    return false;
  }
}
