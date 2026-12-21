/**
 * Contratos del catálogo de juegos (add-game-library, disable-games-from-admin, admin-game-curation,
 * admin-game-intro-inputs): listado, detalle y mutaciones de administración.
 */
import { z } from "zod";

/**
 * Juego del catálogo (GET /games y GET /admin/games): cabecera Z-machine y manifiesto. Nunca expone
 * rutas, serial ni checksum.
 */
export const gameItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** false si el juego no admite guardado: se juega sin saves. */
  savesSupported: z.boolean(),
  /** Versión de la máquina Z de la cabecera. */
  version: z.number(),
  /** Release de la cabecera. */
  release: z.number(),
  /** Descripción del manifiesto; ausente si no se declara. */
  description: z.string().optional(),
  /**
   * Entradas de introducción curadas en el manifiesto; ausentes si no se declaran. Cada entrada es
   * una línea enviada al juego tras la introducción ("" = Enter).
   */
  introInputs: z.array(z.string()).readonly().optional(),
  /** Idioma del juego fijado en BD; null si todavía no se conoce. */
  gameLanguage: z.string().nullable(),
  /** Estado de la detección/fijación del idioma del juego. */
  languageStatus: z.string(),
  /** Verbo de guardar vigente del juego (administrable desde el panel). */
  saveVerb: z.string(),
  /**
   * true si el juego está deshabilitado: el catálogo público lo oculta. Solo presente en el listado
   * de administración (`GET /admin/games`).
   */
  disabled: z.boolean().optional(),
});

export type GameItem = z.infer<typeof gameItemSchema>;

/** Detalle de un juego del catálogo (GET /games/:gameId). */
export const gameDetailSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** Versión de la máquina Z de la cabecera. */
  version: z.number(),
  /** Release de la cabecera. */
  release: z.number(),
  /** Descripción del manifiesto; ausente si no se declara. */
  description: z.string().optional(),
  savesSupported: z.boolean(),
  gameLanguage: z.string().nullable(),
});

export type GameDetail = z.infer<typeof gameDetailSchema>;

/** Listado de juegos (GET /games; GET /admin/games reutiliza GameItem con `disabled` opcional). */
export const gamesListViewSchema = z.object({ games: z.array(gameItemSchema) });

export type GamesListView = z.infer<typeof gamesListViewSchema>;

/** Estado de idioma de un juego tal como lo devuelve la mutación de administración. */
export const gameLanguageStateSchema = z.object({
  code: z.string().nullable(),
  confidence: z.number(),
  source: z.string(),
});

/** Resultado de fijar el idioma y/o el verbo de guardar de un juego (PATCH /admin/games/:gameId/language). */
export const gameLanguageUpdateSchema = z.object({
  gameId: z.string(),
  gameLanguage: gameLanguageStateSchema,
  saveVerb: z.string(),
});

export type GameLanguageUpdate = z.infer<typeof gameLanguageUpdateSchema>;

/** Resultado de curar la descripción de un juego: null significa que se quitó la declaración. */
export const gameDescriptionResultSchema = z.object({
  gameId: z.string(),
  description: z.string().nullable(),
});

export type GameDescriptionResult = z.infer<typeof gameDescriptionResultSchema>;

/** Resultado de curar las entradas de introducción: null significa que se quitaron las declaraciones. */
export const gameIntroInputsResultSchema = z.object({
  gameId: z.string(),
  introInputs: z.array(z.string()).readonly().nullable(),
});

export type GameIntroInputsResult = z.infer<typeof gameIntroInputsResultSchema>;

/** Resultado de deshabilitar o habilitar un juego (disable-games-from-admin). */
export const gameDisabledResultSchema = z.object({
  gameId: z.string(),
  disabled: z.boolean(),
});

export type GameDisabledResult = z.infer<typeof gameDisabledResultSchema>;
