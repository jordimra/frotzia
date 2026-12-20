/**
 * Cliente de la API JSON pública de IFDB (add-ifdb-download, D1). IFDB se apoya detrás de
 * Cloudflare, que rechaza peticiones sin User-Agent propio (error 1010), y no emite cabeceras
 * CORS: todas las llamadas salen de este módulo desde el servidor, nunca del navegador.
 *
 * Se parsea con Zod sólo el subconjunto de campos que usa la aplicación; cualquier desviación
 * del contrato se traduce en un error explícito (`invalid_response`), nunca en datos parciales.
 */
import { z } from "zod";
import { VERSION } from "../version.js";

export const IFDB_BASE_URL = "https://ifdb.org";

/** Identificación del proyecto ante IFDB (documentan pedir aviso previo de cargas intensivas). */
export function ifdbUserAgent(): string {
  return `frotzia/${VERSION} (+https://github.com/jordimra/frotzia)`;
}

/** Códigos de fallo del cliente: la búsqueda o la ficha no pudieron completarse. */
export type IfdbErrorCode = "upstream_unavailable" | "invalid_response";

export class IfdbError extends Error {
  readonly code: IfdbErrorCode;

  constructor(code: IfdbErrorCode, message: string) {
    super(message);
    this.name = "IfdbError";
    this.code = code;
  }
}

/** Un juego de los resultados de búsqueda (`search?json&game&searchfor=…`). */
export interface IfdbSearchResult {
  readonly tuid: string;
  readonly title: string;
  readonly author: string;
  readonly devsys: string;
  /** Año de publicación derivado de `published.machine`; nulo si no está declarado. */
  readonly year: string | null;
  /** Valoración en estrellas (escala 0–5, enteros o medios); nula si el juego no tiene valoraciones. */
  readonly rating: number | null;
}

/** Una opción de descarga de la ficha (`viewgame?json&id=TUID`, `ifdb.downloads.links[]`). */
export interface IfdbDownloadOption {
  /** Título del fichero tal como lo publica IFDB (nulo si no viene). */
  readonly title: string | null;
  /** Formato declarado por IFDB (nulo si no viene). */
  readonly format: string | null;
  /** true si el enlace apunta a una versión jugable del juego. */
  readonly isGame: boolean;
  readonly url: string;
}

/** Ficha de un juego de IFDB con sus opciones de descarga. */
export interface IfdbGame {
  readonly tuid: string;
  readonly title: string;
  readonly author: string;
  /** Formato del juego (p. ej. "z-code"); nulo si IFDB no lo declara. */
  readonly format: string | null;
  /** Descripción bibliográfica (admin-game-curation); ausente si IFDB no la declara. */
  readonly description?: string | undefined;
  /** Serie a la que pertenece el juego; nula si IFDB no la declara. */
  readonly series: string | null;
  /** Primera publicación tal como la declara IFDB (fecha ISO o año suelto); nula si no la declara. */
  readonly firstPublished: string | null;
  /** Género declarado por IFDB; nulo si no lo declara. */
  readonly genre: string | null;
  /** Código de idioma (p. ej. "en"); nulo si IFDB no lo declara. */
  readonly language: string | null;
  /** Etiquetas del listado; vacía si no hay ninguna. */
  readonly tags: readonly string[];
  /** URL de la portada; nula si el juego no tiene portada. */
  readonly coverArtUrl: string | null;
  /** Valoración en estrellas (escala 0–5, enteros o medios); nula sin valoraciones. */
  readonly rating: number | null;
  /** Número total de valoraciones; 0 si ninguna. */
  readonly ratingCount: number;
  readonly downloads: readonly IfdbDownloadOption[];
}

export interface IfdbClientOptions {
  /** Timeout por petición en milisegundos (config.ifdb.timeoutMs). */
  readonly timeoutMs: number;
  /** Inyectable para pruebas; por defecto, `fetch` global. */
  readonly fetch?: typeof fetch;
}

const searchSchema = z.object({
  games: z
    .array(
      z.object({
        tuid: z.string().min(1),
        title: z.string().min(1),
        // IFDB declara «sin datos» como null (p. ej. devsys en juegos sin sistema
        // conocido): los opcionales aceptan null y se normalizan a "" más abajo.
        author: z.string().nullish(),
        devsys: z.string().nullish(),
        // Año/valoración: ausentes o null cuando el juego no los declara (sin
        // valoraciones IFDB omite starRating y deja averageRating en null).
        published: z.object({ machine: z.string().nullish() }).nullish(),
        starRating: z.number().nullish(),
      }),
    )
    .default([]),
});

const viewgameSchema = z.object({
  identification: z
    .object({ format: z.string().min(1).nullish() })
    .optional()
    .default({}),
  bibliographic: z.object({
    title: z.string().min(1),
    author: z.string().nullish(),
    description: z.string().nullish(),
    series: z.string().nullish(),
    // firstpublished admite fecha ISO («2022-05-11») o año suelto («2001»).
    firstpublished: z.string().nullish(),
    genre: z.string().nullish(),
    language: z.string().nullish(),
  }),
  ifdb: z.object({
    tuid: z.string().min(1),
    coverart: z.object({ url: z.string().min(1) }).nullish(),
    starRating: z.number().nullish(),
    ratingCountTot: z.number().nullish(),
    tags: z.array(z.object({ name: z.string().min(1) })).optional(),
    downloads: z
      .object({
        links: z
          .array(
            z.object({
              url: z.string().min(1),
              title: z.string().nullish(),
              isGame: z.boolean().nullish(),
              format: z.string().nullish(),
            }),
          )
          .optional(),
      })
      .optional()
      .default({}),
  }),
});

type IfdbJson = Record<string, unknown>;

/** Deriva el año de una fecha de IFDB («2022-05-11» o «2001»); null si no empieza por año. */
function yearOf(date: string | null | undefined): string | null {
  return date?.match(/^\d{4}/)?.[0] ?? null;
}

/** GET a IFDB con timeout y User-Agent propio; errores de red o HTTP no-2xx son `upstream_unavailable`. */
async function getJson(url: string, opts: IfdbClientOptions): Promise<IfdbJson> {
  const doFetch = opts.fetch ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url, {
      headers: { "user-agent": ifdbUserAgent(), accept: "application/json" },
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch (err) {
    // La causa raíz (ENOTFOUND, ECONNREFUSED, TimeoutError...) se refleja en el mensaje y el log:
    // DNS, TCP y timeouts son indistinguibles para el cliente y sin acceso al servidor este es
    // el único medio de diagnóstico disponible.
    const cause =
      err instanceof Error ? (err.cause as { code?: unknown } | undefined)?.code : undefined;
    const detail =
      typeof cause === "string" || typeof cause === "number"
        ? String(cause)
        : err instanceof Error
          ? err.name
          : "";
    console.error(`[ifdb] petición fallida (${url}):`, detail);
    throw new IfdbError(
      "upstream_unavailable",
      detail
        ? `IFDB no respondió a tiempo o la petición falló (${detail})`
        : "IFDB no respondió a tiempo o la petición falló",
    );
  }
  if (!res.ok) {
    throw new IfdbError(
      "upstream_unavailable",
      `IFDB respondió ${String(res.status)}; puede ser el bloqueo 1010 de Cloudflare`,
    );
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new IfdbError("invalid_response", "IFDB devolvió un cuerpo que no es JSON válido");
  }
  if (typeof json !== "object" || json === null) {
    throw new IfdbError("invalid_response", "IFDB devolvió un JSON que no es un objeto");
  }
  return json as IfdbJson;
}

/** Busca juegos en IFDB. Sin coincidencias devuelve una lista vacía, no un error. */
export async function searchIfdbGames(
  query: string,
  opts: IfdbClientOptions,
): Promise<readonly IfdbSearchResult[]> {
  const url = `${IFDB_BASE_URL}/search?json&game&searchfor=${encodeURIComponent(query)}`;
  const json = await getJson(url, opts);
  const parsed = searchSchema.safeParse(json);
  if (!parsed.success) {
    throw new IfdbError(
      "invalid_response",
      "la respuesta de búsqueda de IFDB no cumple el contrato",
    );
  }
  return parsed.data.games.map((g) => ({
    tuid: g.tuid,
    title: g.title,
    author: g.author ?? "",
    devsys: g.devsys ?? "",
    year: yearOf(g.published?.machine),
    rating: g.starRating ?? null,
  }));
}

/** Ficha de un juego por su TUID, con sus opciones de descarga. */
export async function getIfdbGame(tuid: string, opts: IfdbClientOptions): Promise<IfdbGame> {
  const url = `${IFDB_BASE_URL}/viewgame?json&id=${encodeURIComponent(tuid)}`;
  const json = await getJson(url, opts);
  const parsed = viewgameSchema.safeParse(json);
  if (!parsed.success) {
    throw new IfdbError("invalid_response", "la ficha de IFDB no cumple el contrato");
  }
  const d = parsed.data;
  return {
    tuid: d.ifdb.tuid,
    title: d.bibliographic.title,
    author: d.bibliographic.author ?? "",
    format: d.identification.format ?? null,
    // nullish: IFDB declara «sin descripción» como null o ausente; el tipo usa undefined.
    description: d.bibliographic.description ?? undefined,
    series: d.bibliographic.series ?? null,
    firstPublished: d.bibliographic.firstpublished ?? null,
    genre: d.bibliographic.genre ?? null,
    language: d.bibliographic.language ?? null,
    tags: (d.ifdb.tags ?? []).map((t) => t.name),
    coverArtUrl: d.ifdb.coverart?.url ?? null,
    rating: d.ifdb.starRating ?? null,
    ratingCount: d.ifdb.ratingCountTot ?? 0,
    downloads: (d.ifdb.downloads.links ?? []).map((l) => ({
      title: l.title ?? null,
      format: l.format ?? null,
      isGame: l.isGame === true,
      url: l.url,
    })),
  };
}
