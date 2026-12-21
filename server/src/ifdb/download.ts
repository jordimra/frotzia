/**
 * Política y mecánica de descarga de ficheros de juego (add-ifdb-download, D3 y D6; relajada por
 * relax-ifdb-download-policy).
 *
 * Reglas: toda descarga viaja por https — un enlace `http` de un host de la allowlist se
 * convierte a https antes de descargarse —, el host se compara con la allowlist ignorando un
 * posible prefijo `www.` inicial (sin comodines: los subdominios siguen fuera), cada
 * redirección se valida antes de continuar (nunca se sigue hacia un host fuera), el tamaño se
 * acota a `maxBytes` mientras se recibe y el fichero se escribe de forma atómica (.tmp + rename)
 * tras validar la cabecera Z-machine. Un fallo en cualquier paso no deja residuo en el directorio
 * de historias.
 */
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { parseZHeader } from "../game/zheader.js";
import type { IfdbDownloadOption } from "./client.js";

/** Política de descarga: la sección `ifdb` de la configuración del servidor. */
export interface DownloadPolicy {
  /**
   * Hostnames desde los que se permite descargar. La comparación ignora mayúsculas y un posible
   * prefijo `www.` inicial en ambos lados (relax-ifdb-download-policy, D1); los subdominios no
   * cuentan como el host raíz.
   */
  readonly downloadHosts: readonly string[];
  readonly maxBytes: number;
  readonly timeoutMs: number;
}

/** Motivos por los que una opción de descarga no es descargable por el servidor. */
export type RejectionReason = "not_https" | "host_not_allowed" | "not_playable" | "not_z_code";

/** Normaliza un hostname para la allowlist: minúsculas y sin prefijo `www.` inicial (D1). */
function normalizeHost(hostname: string): string {
  const host = hostname.toLowerCase();
  return host.startsWith("www.") ? host.slice("www.".length) : host;
}

/**
 * Resuelve la URL de una descarga según la política (D2): el host debe estar en la allowlist
 * (normalizado, sin `www.`) y el viaje siempre es por https — un enlace `http` se convierte a
 * https. Devuelve la URL final o `null` si la política la rechaza (esquema no http(s) o host
 * fuera de la allowlist).
 */
export function resolveDownloadUrl(rawUrl: string, policy: DownloadPolicy): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = normalizeHost(url.hostname);
  if (!policy.downloadHosts.some((allowed) => normalizeHost(allowed) === host)) return null;
  url.protocol = "https:";
  url.hostname = host;
  return url.toString();
}

/** Comprueba si una URL cumple la política: host en la allowlist y https (o http upgradeable). */
export function isAllowedUrl(rawUrl: string, policy: DownloadPolicy): boolean {
  return resolveDownloadUrl(rawUrl, policy) !== null;
}

/**
 * Normaliza un formato declarado por IFDB: minúsculas, guiones en vez de espacios o guiones
 * bajos y sinónimos Z-code canónicos (`zcode` → `z-code`, `zmachine` → `z-machine`)
 * (relax-ifdb-download-policy, D3). Los contenedores blorb y los zip no se aceptan: la
 * importación valida cabecera Z-machine cruda y fallaría con error explícito.
 */
function normalizeFormat(format: string | null | undefined): string {
  const base = (format ?? "").toLowerCase().replace(/[\s_]+/g, "-");
  if (base === "zcode") return "z-code";
  if (base === "zmachine") return "z-machine";
  return base;
}

/**
 * Una opción de la ficha es descargable sólo si el enlace es jugable, su formato declarado es una
 * variante Z-code de IFDB y su host está en la allowlist (ignorando un posible prefijo `www.`).
 */
export function downloadRejection(
  option: IfdbDownloadOption,
  policy: DownloadPolicy,
): RejectionReason | null {
  if (!option.isGame) return "not_playable";
  const format = normalizeFormat(option.format);
  if (format !== "z-code" && format !== "z-machine") return "not_z_code";
  if (!isAllowedUrl(option.url, policy)) return "host_not_allowed";
  return null;
}

const MAX_REDIRECTS = 5;

export class DownloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DownloadError";
  }
}

/**
 * Descarga el fichero respetando la política: la URL inicial y cada salto de redirección se
 * resuelven contra la allowlist (con upgrade http→https) y el cuerpo se consume con tope
 * `maxBytes` (se aborta al superarlo).
 */
export async function fetchStoryFile(
  rawUrl: string,
  policy: DownloadPolicy,
  doFetch: typeof fetch = fetch,
): Promise<Buffer> {
  const initial = resolveDownloadUrl(rawUrl, policy);
  if (initial === null) {
    throw new DownloadError("la URL de descarga no cumple la política (https y allowlist)");
  }
  let url = initial;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response;
    try {
      res = await doFetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(policy.timeoutMs),
      });
    } catch {
      throw new DownloadError("el host de descarga no respondió a tiempo o la petición falló");
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (location === null) throw new DownloadError("redirección sin cabecera Location");
      const next = new URL(location, url).toString();
      const resolved = resolveDownloadUrl(next, policy);
      if (resolved === null) {
        throw new DownloadError("la descarga redirige a un host fuera de la allowlist");
      }
      url = resolved;
      continue;
    }
    if (!res.ok) {
      throw new DownloadError(`el host de descarga respondió ${String(res.status)}`);
    }
    const declared = Number(res.headers.get("content-length") ?? "");
    if (Number.isFinite(declared) && declared > policy.maxBytes) {
      throw new DownloadError("el fichero supera el tamaño máximo permitido");
    }
    if (res.body === null) {
      throw new DownloadError("el host de descarga no devolvió cuerpo");
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value !== undefined) {
        total += value.byteLength;
        if (total > policy.maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new DownloadError("el fichero supera el tamaño máximo permitido");
        }
        chunks.push(value);
      }
    }
    return Buffer.concat(chunks);
  }
  throw new DownloadError("la descarga superó el número máximo de redirecciones");
}

/** Resultado de escribir un fichero de historia validado. */
export interface StoryWriteResult {
  readonly fileName: string;
  readonly version: number;
}

/**
 * Valida la cabecera Z-machine del fichero descargado y lo escribe de forma atómica
 * (`<baseName>.z<versión>.tmp` + rename) dentro del directorio de historias, con la extensión
 * que corresponde a la versión de la cabecera. Ante cualquier fallo no queda fichero residuo.
 */
export async function writeStoryFileAtomically(
  storiesDir: string,
  baseName: string,
  bytes: Buffer,
): Promise<StoryWriteResult> {
  const parsed = parseZHeader(bytes);
  if (!parsed.ok) {
    throw new DownloadError("el fichero descargado no tiene una cabecera Z-machine válida");
  }
  const finalName = `${baseName}.z${String(parsed.header.version)}`;
  const tmpName = `${finalName}.tmp`;
  const finalPath = join(storiesDir, finalName);
  const tmpPath = join(storiesDir, tmpName);
  await fs.writeFile(tmpPath, bytes);
  try {
    await fs.rename(tmpPath, finalPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw new DownloadError(`no se pudo escribir el fichero de historia: ${String(err)}`);
  }
  return { fileName: finalName, version: parsed.header.version };
}
