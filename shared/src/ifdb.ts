/**
 * Contratos de la integración con IFDB (add-ifdb-download, enrich-ifdb-data): búsqueda, ficha con
 * opciones de descarga y descarga segura. El servidor nunca acepta URLs de ficheros del cliente.
 */
import { z } from "zod";

/** Resultado de búsqueda en IFDB: juego del catálogo comunitario. */
export const ifdbSearchResultSchema = z.object({
  tuid: z.string(),
  title: z.string(),
  author: z.string(),
  devsys: z.string(),
  /** Año de publicación; null si IFDB no lo declara. */
  year: z.string().nullable(),
  /** Valoración en estrellas (0–5, enteros o medios); null sin valoraciones. */
  rating: z.number().nullable(),
});

export type IfdbSearchResult = z.infer<typeof ifdbSearchResultSchema>;

/** Opción de descarga de una ficha de IFDB; `downloadable` lo decide la política del servidor. */
export const ifdbDownloadOptionSchema = z.object({
  title: z.string().nullable(),
  format: z.string().nullable(),
  /** URL del fichero: se muestra como referencia externa cuando no es descargable. */
  url: z.string(),
  downloadable: z.boolean(),
});

export type IfdbDownloadOption = z.infer<typeof ifdbDownloadOptionSchema>;

/** Ficha de un juego de IFDB con sus opciones de descarga (proxy del servidor). */
export const ifdbGameSchema = z.object({
  tuid: z.string(),
  title: z.string(),
  author: z.string(),
  format: z.string().nullable(),
  /** Descripción bibliográfica; solo existe si IFDB la declara. */
  description: z.string().optional(),
  /** Serie, año de primera publicación, género e idioma; null si IFDB no los declara. */
  series: z.string().nullable(),
  firstPublished: z.string().nullable(),
  genre: z.string().nullable(),
  language: z.string().nullable(),
  /** Etiquetas del listado; vacía si no hay ninguna. */
  tags: z.array(z.string()).readonly(),
  /** URL de la portada; null si el juego no tiene portada. */
  coverArtUrl: z.string().nullable(),
  /** Valoración en estrellas (0–5, enteros o medios); null sin valoraciones. */
  rating: z.number().nullable(),
  /** Número total de valoraciones; 0 si ninguna. */
  ratingCount: z.number(),
  downloads: z.array(ifdbDownloadOptionSchema).readonly(),
});

export type IfdbGame = z.infer<typeof ifdbGameSchema>;

/** Resultados de la búsqueda en IFDB. */
export const ifdbSearchResultsSchema = z.object({
  results: z.array(ifdbSearchResultSchema).readonly(),
});

export type IfdbSearchResultsView = z.infer<typeof ifdbSearchResultsSchema>;

/** Resultado de descargar un juego de IFDB al catálogo (juego importado). */
export const ifdbDownloadResultSchema = z.object({
  gameId: z.string(),
  title: z.string(),
});

export type IfdbDownloadResult = z.infer<typeof ifdbDownloadResultSchema>;
