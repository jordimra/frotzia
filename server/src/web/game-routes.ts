/**
 * Rutas de partidas, turnos, edición, reinicio y borrado (10.1) y respuesta SSE (10.2).
 * Todas exigen sesión (hook authenticate). El userId sale solo de la sesión; una partida ajena
 * responde 404 igual que una inexistente. Las entradas van por el mismo camino que el orquestador:
 * meta-comando, traducción con cupo, desambiguación o turno.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { MongoClient } from "mongodb";
import type { AuthDeps } from "../auth/login.js";
import { isSupportedLanguage } from "../auth/languages.js";
import type { CatalogGame } from "../game/catalog.js";
import { introInputSchema, MAX_DESCRIPTION_CHARS, MAX_INTRO_INPUTS } from "../game/discovery.js";
import {
  ManifestError,
  createSerialQueue,
  findManifestEntryIndex,
  readManifestStories,
  writeManifestStories,
  type ManifestQueue,
} from "../game/manifest.js";
import { observeGameOutput } from "../game/language-observer.js";
import type { DetectionThresholds } from "../game/game-language.js";
import {
  Interpreter,
  dfrotzSaveArgs,
  InterpreterError,
  type InterpreterLimits,
} from "../game/interpreter.js";
import { deleteGame, confirmSaved, removeDirRetry, restartGame } from "../game/lifecycle.js";
import { IntroNotReachedError, runIntroSequence } from "../game/intro.js";
import { editTurn, undoLastTurn } from "../game/rollback.js";
import { rehydrate } from "../game/rehydrate.js";
import type { RestoreOptions } from "../game/restore.js";
import { META_COMMAND_HELP, parseMetaCommand } from "../game/meta-commands.js";
import { notice, type Notice } from "../game/notices.js";
import {
  PoolBusyError,
  SessionBusyError,
  SessionNotFoundError,
  type ProcessPool,
} from "../game/process-pool.js";
import {
  runTurn,
  startGame,
  type LiveGame,
  type TurnDeps,
  type TurnOutcome,
  type TurnStyling,
} from "../game/turn-engine.js";
import { resolveInput, type ResolveInputResult } from "../lang/resolve-input.js";
import { sanitizeCommand } from "../lang/input.js";
import type { LlmProvider } from "../llm/provider.js";
import type { EffectiveSettings } from "../settings/index.js";
import {
  isSessionArchived,
  isSessionPinned,
  sessionGameLanguage,
  sessionNormalizationEnabled,
  sessionStatus,
  sessionTitle,
  VersionConflictError,
  type GameDoc,
  type PlaySessionDoc,
  type Repositories,
} from "../store/repositories.js";
import { runInTransaction } from "../store/transaction.js";
import { checkSaveForStory } from "../save/quetzal.js";
import { uniqueSaveName } from "../save/save-cycle.js";
import { authenticate, requireAdmin, type AuthContext } from "./auth-routes.js";
import {
  IntroStreamRegistry,
  STREAM_REPLAY_DELAY_MS,
  chunkText,
  sleep,
  type IntroSubscriber,
} from "./intro-stream.js";

/** Contenido de un slot del pool: proceso vivo de la partida, mutable tras rollback o reinicio. */
export interface GameSlot {
  live: LiveGame;
  /** Avisos de la reconstrucción al abrir el slot; se entregan una sola vez. */
  pendingNotices: Notice[];
  dispose(): Promise<void>;
}

export interface GameRouteDeps {
  /**
   * Configuración efectiva del usuario (defaults del despliegue + sus overrides,
   * add-runtime-settings-dialog): umbrales, cuotas y LLM de cada petición.
   */
  readonly settingsFor: (userId: string) => Promise<EffectiveSettings>;
  readonly client: MongoClient;
  readonly repos: Repositories;
  readonly pool: ProcessPool<GameSlot>;
  readonly catalog: readonly CatalogGame[];
  readonly dfrotzPath: string;
  readonly saveTmpDir: string;
  readonly limits: InterpreterLimits;
  readonly maxInputChars: number;
  /** Directorio de historias: la curaduría de descripciones escribe su manifiesto ahí. */
  readonly storiesDir: string;
  /** Recarga el catálogo vivo tras escribir el manifiesto (admin-game-curation). */
  readonly reloadCatalog: () => Promise<void>;
  /** Cola de escritura del manifiesto compartida con la importación IFDB; sin ella, privada. */
  readonly manifestQueue?: ManifestQueue;
  /** Traductor de entrada del usuario, con cupo y configuración efectivos. */
  readonly translatorFor: (
    userId: string,
    settings: EffectiveSettings,
  ) => Pick<LlmProvider, "translate">;
  /** Estilización del usuario (proveedor con cupo, caché, timeout). Sin ella, los turnos salen en crudo. */
  readonly stylingFor?: (
    userId: string,
    settings: EffectiveSettings,
  ) => Omit<TurnStyling, "uiLanguage" | "gameLanguage">;
  readonly auth: AuthDeps & { publicOrigin: string };
}

const SAVE_VERB = "save";
/** Tamaño máximo de un save importado (add-save-export-import, D2): holgado para CMem completo. */
const MAX_SAVE_BYTES = 16 * 1024 * 1024;
const idSchema = z.string().uuid();
const languageOrAuto = z.union([
  z.literal("auto"),
  z.string().refine(isSupportedLanguage, "idioma no soportado"),
]);
const createBody = z.object({
  gameId: z.string().min(1).max(64),
  playerLanguage: languageOrAuto.default("auto"),
  /** Idioma del juego de la partida (add-session-game-language, D3); `auto` confía en el del juego. */
  gameLanguage: languageOrAuto.default("auto"),
  /** Normalización conversacional (add-input-normalization, D2); activada por defecto. */
  normalizationEnabled: z.boolean().default(true),
});
const settingsBody = z.object({
  playerLanguage: languageOrAuto.optional(),
  gameLanguage: languageOrAuto.optional(),
  stylingEnabled: z.boolean().optional(),
  /** Normalización conversacional de la partida (add-input-normalization, D2). */
  normalizationEnabled: z.boolean().optional(),
  /** Estado fijado de la partida (redesign-main-layout, D3). */
  pinned: z.boolean().optional(),
});
const titleBody = z.object({ title: z.string() });
/** Estado archivado de la partida (add-session-archive, D1). */
const archiveBody = z.object({ archived: z.boolean() });
/** Consulta de búsqueda global: 1–80 caracteres tras trim (add-global-search, D2). */
const searchQuery = z.object({ q: z.string().trim().min(1).max(80) });
const turnBody = z.object({
  input: z.string().min(1),
  stream: z.boolean().optional(),
  confirmed: z.boolean().optional(),
  /** La entrada ya es un comando en el idioma del juego (elección de desambiguación). */
  resolved: z.boolean().optional(),
});
const editBody = z.object({ input: z.string().min(1), stream: z.boolean().optional() });

/** Juego del catálogo con su verbo de guardar vigente (configurable por administración). */
type RouteGame = CatalogGame & { readonly saveVerb: string };

const FATAL_CODES = new Set(["timeout", "exited", "closed"]);

type Reply = { status: number; body: Record<string, unknown> };
type Use<R> = (slot: GameSlot, pending: Notice[]) => Promise<R>;

/** Error de edición: la partida no admite guardado, así que no hay rollback posible. */
const SAVE_UNAVAILABLE = "save_unavailable";

/** Error de turno: la partida terminó y no admite más turnos. */
class SessionEndedError extends Error {
  constructor(message = "la partida ha terminado") {
    super(message);
    this.name = "SessionEndedError";
  }
}

export function registerGameRoutes(app: FastifyInstance, deps: GameRouteDeps): void {
  const auth = authenticate(deps.auth);
  // Escrituras al manifiesto serializadas; la instancia compartida con la importación IFDB
  // llega por deps (index.ts), si no se crea una privada (admin-game-curation).
  const manifestQueue = deps.manifestQueue ?? createSerialQueue();
  // Búsqueda en vivo sobre deps.catalog: la referencia del array es estable pero su contenido se
  // sustituye en sitio al recargar el catálogo tras una importación IFDB (add-ifdb-download, D5).
  const gameById = (gameId: string): CatalogGame | undefined =>
    deps.catalog.find((g) => g.gameId === gameId);
  /** Streams de introducción en curso (D2): buffer de eventos + suscriptores por partida. */
  const introStreams = new IntroStreamRegistry();
  /** Juego con los datos vigentes en BD (saveVerb, administrable). Undefined si no está en el catálogo. */
  const routeGame = async (gameId: string): Promise<RouteGame | undefined> => {
    const catalogGame = gameById(gameId);
    if (!catalogGame) return undefined;
    const doc = await deps.repos.games.findById(gameId);
    return { ...catalogGame, saveVerb: doc?.saveVerb ?? SAVE_VERB };
  };
  /**
   * Si un juego está deshabilitado (disable-games-from-admin, D1): se oculta del catálogo
   * público (D2) y sus partidas quedan en solo lectura (D3).
   */
  const isGameDisabled = async (gameId: string): Promise<boolean> =>
    (await deps.repos.games.findById(gameId))?.disabled === true;
  /** Respuesta 409 de las mutaciones sobre partidas de juegos deshabilitados (D3). */
  const replyGameDisabled = (reply: FastifyReply): FastifyReply =>
    reply.code(409).send({ error: "game_disabled", message: "juego deshabilitado" });
  const saveDirOf = (sid: string) => join(deps.saveTmpDir, sid);

  /** Partida del usuario autenticado o null (se responde 404 para ajenas e inexistentes). */
  async function ownedSession(
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<PlaySessionDoc | null> {
    const id = idSchema.safeParse((req.params as { id: string }).id);
    const doc = id.success ? await deps.repos.playSessions.findById(id.data) : null;
    if (!doc || doc.userId !== req.auth!.userId) {
      await reply.code(404).send({ error: "not_found", message: "partida no encontrada" });
      return null;
    }
    return doc;
  }

  /** Maneja errores de proceso: los fatales retiran el slot para que no quede inservible en el pool. */
  async function guarded(session: PlaySessionDoc, fn: () => Promise<Reply>): Promise<Reply> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof InterpreterError && FATAL_CODES.has(err.code)) {
        await deps.pool.remove(session._id, session.userId).catch(() => undefined);
        // Sin guardado no hay save desde el que rehidratar: la partida terminó.
        const game = gameById(session.gameId);
        if (game && game.saves === false) {
          await deps.repos.playSessions.setFinished(session._id, true).catch(() => undefined);
        }
      }
      const mapped = mapError(err);
      if (mapped) {
        // Sin logger de Fastify, este log es la única constancia de una operación fallida (D5).
        if (mapped.status >= 410) {
          console.error(`[partida] operación fallida (sesión ${session._id}):`, mapped.body);
        }
        return mapped;
      }
      console.error(`[partida] error interno (sesión ${session._id}):`, err);
      throw err;
    }
  }

  // Administración: fijar gameLanguage manual (source manual, confirmado; la detección no lo sobrescribe).
  const gameAdminBody = z
    .object({
      gameLanguage: z
        .string()
        .regex(/^[a-z]{2}$/, "código ISO 639-1")
        .optional(),
      saveVerb: z
        .string()
        .regex(/^[a-z]{2,20}$/, "verbo de guardar en minúsculas")
        .optional(),
    })
    .refine((b) => b.gameLanguage !== undefined || b.saveVerb !== undefined, "nada que cambiar");
  app.patch<{ Params: { gameId: string } }>(
    "/admin/games/:gameId/language",
    { preHandler: [auth, requireAdmin] },
    async (req, reply) => {
      const body = gameAdminBody.safeParse(req.body);
      if (!body.success)
        return reply.code(400).send({ error: "invalid_request", message: "idioma no válido" });
      const doc = await deps.repos.games.findById(req.params.gameId);
      if (!doc)
        return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
      const gameLanguage =
        body.data.gameLanguage !== undefined
          ? { code: body.data.gameLanguage, confidence: 1, source: "manual" as const }
          : doc.gameLanguage;
      await deps.repos.games.upsert({
        ...doc,
        gameLanguage,
        saveVerb: body.data.saveVerb ?? doc.saveVerb,
        status: body.data.gameLanguage !== undefined ? "confirmed" : doc.status,
      });
      return reply.send({
        gameId: doc._id,
        gameLanguage,
        saveVerb: body.data.saveVerb ?? doc.saveVerb,
      });
    },
  );

  // Administración: deshabilitar/habilitar un juego (disable-games-from-admin, D1). El flag vive
  // en el documento del juego; deshabilitado, el juego se oculta del catálogo público (D2) y sus
  // partidas quedan en solo lectura (D3).
  const disabledBody = z.object({ disabled: z.boolean() });
  app.patch<{ Params: { gameId: string } }>(
    "/admin/games/:gameId/disabled",
    { preHandler: [auth, requireAdmin] },
    async (req, reply) => {
      const body = disabledBody.safeParse(req.body);
      if (!body.success)
        return reply.code(400).send({ error: "invalid_request", message: "petición no válida" });
      const doc = await deps.repos.games.findById(req.params.gameId);
      if (!doc)
        return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
      await deps.repos.games.setDisabled(doc._id, body.data.disabled);
      return reply.send({ gameId: doc._id, disabled: body.data.disabled });
    },
  );

  // Administración: curaduría de la descripción de un juego (admin-game-curation). El
  // manifiesto `catalog.json` es la fuente única de verdad: se fusiona la entrada de la
  // historia conservando el resto de sus campos, se escribe de forma atómica y el catálogo
  // vivo se recarga para que el cambio se vea sin reiniciar el servidor.
  const descriptionBody = z.object({
    description: z.string().max(MAX_DESCRIPTION_CHARS, "la descripción es demasiado larga"),
  });
  app.patch<{ Params: { gameId: string } }>(
    "/admin/games/:gameId/description",
    { preHandler: [auth, requireAdmin] },
    async (req, reply) => {
      const body = descriptionBody.safeParse(req.body);
      if (!body.success)
        return reply.code(400).send({ error: "invalid_request", message: "descripción no válida" });
      const game = gameById(req.params.gameId);
      if (!game)
        return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
      const description = body.data.description.trim();
      const fileName = basename(game.absolutePath);
      try {
        await manifestQueue.run(async () => {
          const stories = await readManifestStories(deps.storiesDir);
          const index = findManifestEntryIndex(stories, fileName, game.gameId);
          if (index === -1) {
            // Sin entrada previa sólo hace falta escribirla si hay descripción que declarar.
            if (description !== "")
              await writeManifestStories(deps.storiesDir, [
                ...stories,
                { file: fileName, description },
              ]);
          } else {
            const entry = stories[index];
            const next: Record<string, unknown> =
              typeof entry === "object" && entry !== null
                ? { ...(entry as Record<string, unknown>), file: fileName }
                : { file: fileName };
            if (description === "") delete next.description;
            else next.description = description;
            await writeManifestStories(
              deps.storiesDir,
              stories.map((s, i) => (i === index ? next : s)),
            );
          }
          await deps.reloadCatalog();
        });
      } catch (err) {
        // Sin logger de Fastify, este log es la única constancia de un fallo de manifiesto.
        console.error(`[catálogo] curaduría de descripción fallida (${game.gameId}):`, err);
        if (err instanceof ManifestError)
          return reply.code(500).send({ error: "manifest_error", message: err.message });
        throw err;
      }
      return reply.send({
        gameId: game.gameId,
        description: description === "" ? null : description,
      });
    },
  );

  // Administración: curaduría de las entradas de introducción de un juego
  // (admin-game-intro-inputs). A diferencia de la descripción, las entradas NO se recortan:
  // cada una es una pulsación enviada tal cual al juego (los espacios son significativos y la
  // cadena vacía es una pulsación de Enter). La lista vacía borra la declaración del manifiesto.
  const introInputsBody = z.object({
    introInputs: z
      .array(introInputSchema)
      .max(MAX_INTRO_INPUTS, "demasiadas entradas de introducción"),
  });
  app.patch<{ Params: { gameId: string } }>(
    "/admin/games/:gameId/intro-inputs",
    { preHandler: [auth, requireAdmin] },
    async (req, reply) => {
      const body = introInputsBody.safeParse(req.body);
      if (!body.success)
        return reply
          .code(400)
          .send({ error: "invalid_request", message: "entradas de introducción no válidas" });
      const game = gameById(req.params.gameId);
      if (!game)
        return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
      const introInputs = body.data.introInputs;
      const fileName = basename(game.absolutePath);
      try {
        await manifestQueue.run(async () => {
          const stories = await readManifestStories(deps.storiesDir);
          const index = findManifestEntryIndex(stories, fileName, game.gameId);
          if (index === -1) {
            // Sin entrada previa sólo hace falta escribirla si hay entradas que declarar.
            if (introInputs.length > 0)
              await writeManifestStories(deps.storiesDir, [
                ...stories,
                { file: fileName, introInputs },
              ]);
          } else {
            const entry = stories[index];
            const next: Record<string, unknown> =
              typeof entry === "object" && entry !== null
                ? { ...(entry as Record<string, unknown>), file: fileName }
                : { file: fileName };
            if (introInputs.length === 0) delete next.introInputs;
            else next.introInputs = introInputs;
            await writeManifestStories(
              deps.storiesDir,
              stories.map((s, i) => (i === index ? next : s)),
            );
          }
          await deps.reloadCatalog();
        });
      } catch (err) {
        // Sin logger de Fastify, este log es la única constancia de un fallo de manifiesto.
        console.error(`[catálogo] curaduría de introInputs fallida (${game.gameId}):`, err);
        if (err instanceof ManifestError)
          return reply.code(500).send({ error: "manifest_error", message: err.message });
        throw err;
      }
      return reply.send({
        gameId: game.gameId,
        introInputs: introInputs.length === 0 ? null : introInputs,
      });
    },
  );

  /** Vista compartida de un juego del catálogo (GET /games y GET /admin/games, disable-games-from-admin D2). */
  const gameView = (g: CatalogGame, doc: GameDoc | null) => ({
    id: g.gameId,
    title: g.title,
    savesSupported: g.saves,
    version: g.header.version,
    release: g.header.release,
    ...(g.description !== undefined ? { description: g.description } : {}),
    // Las entradas de introducción viajan solo cuando se declaran (admin-game-intro-inputs).
    ...(g.introInputs.length > 0 ? { introInputs: g.introInputs } : {}),
    gameLanguage: doc?.gameLanguage.code ?? null,
    languageStatus: doc?.status ?? "pending",
    saveVerb: doc?.saveVerb ?? SAVE_VERB,
  });

  // Listado de administración (disable-games-from-admin, D2): incluye los deshabilitados con su
  // flag para poder reactivarlos; el catálogo público los oculta.
  app.get("/admin/games", { preHandler: [auth, requireAdmin] }, async () => {
    const docs = await Promise.all(deps.catalog.map((g) => deps.repos.games.findById(g.gameId)));
    return {
      games: deps.catalog.map((g, i) => {
        const doc = docs[i] ?? null;
        return { ...gameView(g, doc), disabled: doc?.disabled === true };
      }),
    };
  });

  app.get("/games", { preHandler: auth }, async () => {
    // gameLanguage y estado de confirmación viven en el documento del juego (no en el catálogo
    // del filesystem): se leen del repositorio para cumplir «Listado del catálogo» (game-catalog).
    // saveVerb también vive en el documento (administrable desde el panel). La descripción del
    // manifiesto viaja solo cuando se declara. Los deshabilitados se ocultan (D2).
    const docs = await Promise.all(deps.catalog.map((g) => deps.repos.games.findById(g.gameId)));
    return {
      games: deps.catalog.flatMap((g, i) => {
        const doc = docs[i] ?? null;
        if (doc?.disabled === true) return [];
        return [gameView(g, doc)];
      }),
    };
  });

  // Detalle de un juego (add-game-library, D2): versión y release de la cabecera Z-machine y la
  // descripción del manifiesto cuando existe. Nunca expone rutas, serial ni checksum.
  app.get<{ Params: { gameId: string } }>(
    "/games/:gameId",
    { preHandler: auth },
    async (req, reply) => {
      const game = gameById(req.params.gameId);
      if (!game)
        return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
      const doc = await deps.repos.games.findById(game.gameId);
      return {
        id: game.gameId,
        title: game.title,
        version: game.header.version,
        release: game.header.release,
        ...(game.description !== undefined ? { description: game.description } : {}),
        savesSupported: game.saves,
        gameLanguage: doc?.gameLanguage.code ?? null,
      };
    },
  );

  app.post("/sessions", { preHandler: auth }, async (req, reply) => {
    const body = createBody.safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: "invalid_request", message: "petición no válida" });
    const game = await routeGame(body.data.gameId);
    if (!game)
      return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
    // Los juegos deshabilitados no aceptan partidas nuevas (disable-games-from-admin, D3).
    if (await isGameDisabled(body.data.gameId)) return replyGameDisabled(reply);

    const ctx = req.auth as AuthContext;
    // La partida nace con su idioma efectivo (add-session-game-language, D2/D5): el override si
    // no es `auto`, y si no el idioma del documento del juego.
    const gameLanguage = effectiveGameLanguage(
      { gameLanguage: body.data.gameLanguage },
      await gameLanguageOf(deps, game.gameId),
    );
    const sid = randomUUID();
    const saveDir = saveDirOf(sid);
    await mkdir(saveDir, { recursive: true });
    await deps.repos.playSessions.create({
      _id: sid,
      userId: ctx.userId,
      gameId: game.gameId,
      playerLanguage: body.data.playerLanguage,
      gameLanguage: body.data.gameLanguage,
      stylingEnabled: Boolean(deps.stylingFor),
      normalizationEnabled: body.data.normalizationEnabled,
      activeTurn: -1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
      status: "creating",
    });
    // La preparación corre en segundo plano (D1): se responde de inmediato y el progreso se
    // informa por GET /sessions/:id (estado) y GET /sessions/:id/intro (stream de la intro).
    void prepareSession(deps, introStreams, { game, ctx, gameLanguage, sid, saveDir });
    return reply.code(201).send({
      id: sid,
      gameId: game.gameId,
      playerLanguage: body.data.playerLanguage,
      gameLanguage: body.data.gameLanguage,
      stylingEnabled: Boolean(deps.stylingFor),
      normalizationEnabled: body.data.normalizationEnabled,
      savesSupported: game.saves,
    });
  });

  app.get<{ Querystring: { limit?: string; offset?: string } }>(
    "/sessions",
    { preHandler: auth },
    async (req) => {
      // Paginación del listado (add-session-infinite-scroll, D1): `limit` se clampa a 1–100 con
      // defecto 50 y `offset` se fija en 0 si viene vacío, negativo o no numérico.
      const limitRaw = Number(req.query.limit);
      const offsetRaw = Number(req.query.offset);
      const limit =
        req.query.limit !== undefined && req.query.limit.trim() !== "" && Number.isFinite(limitRaw)
          ? Math.min(100, Math.max(1, Math.trunc(limitRaw)))
          : 50;
      const offset =
        req.query.offset !== undefined &&
        req.query.offset.trim() !== "" &&
        Number.isFinite(offsetRaw)
          ? Math.max(0, Math.trunc(offsetRaw))
          : 0;
      const list = await deps.repos.playSessions.listByUser(req.auth!.userId, { limit, offset });
      // Solo lectura y soporte de guardados se resuelven por juego: el catálogo del servidor aún
      // incluye los deshabilitados, así que el panel lateral no depende del listado público
      // (disable-games-from-admin, D4).
      const gameIds = [...new Set(list.map((s) => s.gameId))];
      const gameDocs = await Promise.all(gameIds.map((id) => deps.repos.games.findById(id)));
      const disabledGames = new Set(gameIds.filter((_, i) => gameDocs[i]?.disabled === true));
      return {
        sessions: list.map((s) => ({
          id: s._id,
          gameId: s.gameId,
          // Título efectivo (redesign-main-layout, D4): el personalizado o el del juego del catálogo.
          title: sessionTitle(s, gameById(s.gameId)?.title ?? s.gameId),
          activeTurn: s.activeTurn,
          lastActivityAt: s.lastActivityAt,
          pinned: isSessionPinned(s),
          // Estado archivado (add-session-archive, D1): el sidebar agrupa las archivadas aparte.
          archived: isSessionArchived(s),
          // Con guardado la partida siempre se puede rehidratar; sin guardado solo si no terminó.
          continuable: gameById(s.gameId)?.saves !== false ? true : s.finished !== true,
          // La partida es de solo lectura si su juego está deshabilitado (disable-games-from-admin).
          readOnly: disabledGames.has(s.gameId),
          savesSupported: gameById(s.gameId)?.saves !== false,
        })),
      };
    },
  );

  // Estática antes que el paramétrico /sessions/:id (find-my-way ya da prioridad a la estática,
  // pero el orden explícito documenta la intención): búsqueda global del panel (add-global-search).
  app.get("/sessions/search", { preHandler: auth }, async (req, reply) => {
    const parsed = searchQuery.safeParse(req.query);
    if (!parsed.success)
      return reply.code(400).send({ error: "invalid_request", message: "petición no válida" });
    const hits = await deps.repos.playSessions.searchByUser(req.auth!.userId, parsed.data.q);
    return {
      results: hits.map((h) => ({
        id: h.session._id,
        gameId: h.session.gameId,
        title: h.title,
        lastActivityAt: h.session.lastActivityAt,
        ...(h.excerpt !== undefined ? { excerpt: h.excerpt } : {}),
      })),
    };
  });

  app.get("/sessions/:id", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
    const turns = await deps.repos.turns.listBySession(session._id);
    const game = gameById(session.gameId);
    // El idioma efectivo se expone para que el cliente muestre el idioma resuelto de `auto`
    // (show-effective-game-language-on-auto) y alimenta la supresión del aviso RAW (D2).
    const effective = effectiveGameLanguage(session, await gameLanguageOf(deps, session.gameId));
    const suppress = rawNoticeSuppressed(effective, (req.auth as AuthContext).user.uiLanguage);
    return reply.send({
      id: session._id,
      gameId: session.gameId,
      playerLanguage: session.playerLanguage,
      gameLanguage: sessionGameLanguage(session),
      effectiveGameLanguage: effective,
      stylingEnabled: session.stylingEnabled,
      normalizationEnabled: sessionNormalizationEnabled(session),
      savesSupported: game?.saves !== false,
      // La partida es de solo lectura si su juego está deshabilitado (disable-games-from-admin, D4).
      readOnly: await isGameDisabled(session.gameId),
      finished: session.finished === true,
      status: sessionStatus(session),
      ...(session.statusError !== undefined ? { statusError: session.statusError } : {}),
      activeTurn: session.activeTurn,
      turns: turns.map((t) => turnView(t, suppress)),
    });
  });

  app.get<{ Params: { id: string }; Querystring: { stream?: string } }>(
    "/sessions/:id/intro",
    { preHandler: auth },
    async (req, reply) => {
      const session = await ownedSession(req, reply);
      if (!session) return reply;
      const stream = req.query.stream === "1";
      if (sessionStatus(session) !== "creating") {
        // La preparación ya terminó: el terminal sale de la base de datos (D2).
        const sse = startSse(reply);
        await sendIntroTerminalFromDb(deps, session._id, stream, sse, req.auth as AuthContext);
        sse.end();
        return reply;
      }
      // En preparación: el suscriptor recibe el buffer ya emitido y luego los eventos en vivo.
      const sse = startSse(reply);
      const sub: IntroSubscriber = {
        stream,
        send: (event, data) => sse.send(event, data),
        end: () => sse.end(),
      };
      const subscription = introStreams.subscribe(session._id, sub);
      let ended = false;
      for (const ev of subscription.events) {
        sse.send(ev.event, ev.data);
        if (ev.event !== "token") {
          ended = true;
          break;
        }
      }
      if (!ended && !subscription.terminalSeen) {
        // Re-comprobación de la carrera (D2): la preparación pudo terminar entre la lectura del
        // documento y la suscripción; si ya terminó, el terminal sale de la base de datos.
        const current = await deps.repos.playSessions.findById(session._id);
        if (current && sessionStatus(current) !== "creating") {
          subscription.detach();
          await sendIntroTerminalFromDb(deps, session._id, stream, sse, req.auth as AuthContext);
          sse.end();
          return reply;
        }
      }
      // Sin terminal aún: la respuesta SSE queda abierta hasta que la tarea publique el suyo.
      return reply;
    },
  );

  app.delete("/sessions/:id", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
    // El proceso se termina antes de borrar: en Windows un directorio que es el cwd de un
    // proceso vivo no se puede eliminar (en Linux sí, y el orden antiguo lo pasaba por alto).
    await deps.pool.remove(session._id, session.userId).catch(() => undefined);
    const outcome = await deleteGame(
      { client: deps.client, repos: deps.repos },
      session._id,
      undefined,
      saveDirOf(session._id),
    );
    if (!outcome.ok)
      return reply
        .code(500)
        .send({ error: "delete_failed", message: "no se pudo borrar la partida" });
    return reply.code(204).send();
  });

  app.patch("/sessions/:id/settings", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
    const body = settingsBody.safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: "invalid_request", message: "ajustes no válidos" });
    if (body.data.stylingEnabled === true && !deps.stylingFor) {
      return reply
        .code(409)
        .send({ error: "styling_unavailable", message: "la estilización no está configurada" });
    }
    if (body.data.playerLanguage !== undefined) {
      await deps.repos.playSessions.setPlayerLanguage(session._id, body.data.playerLanguage);
    }
    if (body.data.gameLanguage !== undefined) {
      await deps.repos.playSessions.setGameLanguage(session._id, body.data.gameLanguage);
    }
    if (body.data.stylingEnabled !== undefined) {
      await deps.repos.playSessions.setStyling(session._id, body.data.stylingEnabled);
    }
    if (body.data.normalizationEnabled !== undefined) {
      await deps.repos.playSessions.setNormalization(session._id, body.data.normalizationEnabled);
    }
    if (body.data.pinned !== undefined) {
      await deps.repos.playSessions.setPinned(session._id, body.data.pinned);
    }
    const updated = await deps.repos.playSessions.findById(session._id);
    return reply.send({
      playerLanguage: updated?.playerLanguage,
      gameLanguage: updated ? sessionGameLanguage(updated) : undefined,
      stylingEnabled: updated?.stylingEnabled,
      normalizationEnabled: updated ? sessionNormalizationEnabled(updated) : undefined,
      pinned: updated ? isSessionPinned(updated) : undefined,
    });
  });

  /**
   * Archiva o desarchiva la partida (add-session-archive, D1): las partidas ajenas o
   * desconocidas caen en 404 vía ownedSession; un body que no sea `{ archived: boolean }`, en 400.
   */
  app.patch("/sessions/:id/archive", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
    const body = archiveBody.safeParse(req.body);
    if (!body.success)
      return reply
        .code(400)
        .send({ error: "invalid_request", message: "estado de archivo no válido" });
    await deps.repos.playSessions.setArchived(session._id, body.data.archived);
    return reply.send({ archived: body.data.archived });
  });

  /** Cambia el título personalizado de la partida (redesign-main-layout, D4). */
  app.patch("/sessions/:id/title", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
    const body = titleBody.safeParse(req.body);
    const title = body.success ? body.data.title.trim() : "";
    if (title.length < 1 || title.length > 80)
      return reply.code(400).send({ error: "invalid_request", message: "título no válido" });
    await deps.repos.playSessions.setCustomTitle(session._id, title);
    return reply.send({ title });
  });

  // El import de saves sube bytes Quetzal crudos (add-save-export-import, D2): el cuerpo llega
  // como Buffer sin parsing JSON. El límite de tamaño se aplica por ruta (413 al excederlo).
  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer" },
    (_req, body, done) => {
      done(null, body);
    },
  );

  /**
   * Exporta el último save de la partida (add-save-export-import, D1): dueño únicamente (las
   * ajenas caen en 404 vía ownedSession) y 404 si la partida no tiene ningún save persistido.
   */
  app.get("/sessions/:id/save", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
    const save = await deps.repos.saves.findLatest(session._id);
    if (!save)
      return reply.code(404).send({ error: "not_found", message: "la partida no tiene save" });
    const bytes = new Uint8Array(save.data.buffer.subarray(0, save.data.length()));
    return reply
      .header("content-type", "application/octet-stream")
      .header(
        "content-disposition",
        `attachment; filename="${uniqueSaveName(session._id, save.turnNumber)}"`,
      )
      .send(Buffer.from(bytes));
  });

  /**
   * Importa un save externo (add-save-export-import, D2/D3): los bytes crudos se validan contra
   * la cabecera de la historia antes de tocar nada (400 si no son un save válido de esa
   * historia). En éxito, el historial se reemplaza atómicamente por el save importado como base
   * (turno 0) y se reinicia el proceso con -L vía la rehidratación existente.
   */
  app.post<{ Params: { id: string }; Body: Buffer }>(
    "/sessions/:id/save",
    { preHandler: auth, bodyLimit: MAX_SAVE_BYTES },
    async (req, reply) => {
      const session = await ownedSession(req, reply);
      if (!session) return reply;
      const game = await routeGame(session.gameId);
      if (!game)
        return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
      // Partida de solo lectura: importar reemplaza el historial (disable-games-from-admin, D3).
      if (await isGameDisabled(session.gameId)) return replyGameDisabled(reply);
      // Un juego sin soporte de guardado no admite importación (el cliente oculta la acción).
      if (game.saves === false)
        return reply
          .code(422)
          .send({ error: SAVE_UNAVAILABLE, message: "esta partida no admite guardado" });
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0)
        return reply.code(400).send({ error: "invalid_save", message: "save no válido" });
      // La validación IFhd precede a cualquier escritura: un save inválido deja la partida intacta.
      const check = checkSaveForStory(new Uint8Array(body), game.header);
      if (!check.ok)
        return reply
          .code(400)
          .send({ error: "invalid_save", message: "save no válido para esta historia" });
      // El lock se toma retirando el proceso vivo (409 si hay una operación en curso). Si la
      // transacción falla, la partida queda como estaba; el proceso se reconstruirá en la
      // próxima operación desde el save que tuviera.
      try {
        await deps.pool.remove(session._id, session.userId);
      } catch (err) {
        const mapped = mapError(err);
        if (mapped) return reply.code(mapped.status).send(mapped.body);
        throw err;
      }
      try {
        await runInTransaction(deps.client, (tx) =>
          deps.repos.saves.replaceHistoryWithBase(
            session._id,
            new Uint8Array(body),
            session.version,
            tx,
          ),
        );
      } catch (err) {
        if (err instanceof VersionConflictError)
          return reply.code(409).send({ error: "busy", message: err.message });
        console.error(`[importación] partida ${session._id}:`, err);
        return reply.code(500).send({ error: "internal", message: "no se pudo importar el save" });
      }
      // Arranque en caliente desde el save base: si falla, el reemplazo ya persistió y el
      // proceso se rehidratará en la próxima operación (con -L desde el save del turno 0).
      try {
        await withSlot(deps, session, game, async () => undefined);
      } catch (err) {
        console.error(`[importación] arranque tras importar (partida ${session._id}):`, err);
      }
      return reply.send({ restored: true });
    },
  );

  app.post("/sessions/:id/turns", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
    const body = turnBody.safeParse(req.body);
    if (!body.success || body.data.input.length > deps.maxInputChars) {
      return reply.code(400).send({ error: "invalid_input", message: "entrada no válida" });
    }
    const game = await routeGame(session.gameId);
    if (!game)
      return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
    // Partida de solo lectura: un juego deshabilitado no admite comandos (disable-games-from-admin, D3).
    if (await isGameDisabled(session.gameId)) return replyGameDisabled(reply);

    // Idioma efectivo de la partida: override de la sesión o el del documento del juego (D2).
    const gameLanguage = effectiveGameLanguage(session, await gameLanguageOf(deps, game.gameId));
    const request = {
      deps,
      session,
      game,
      ctx: req.auth as AuthContext,
      gameLanguage,
      input: body.data.input,
      confirmed: body.data.confirmed === true,
      resolved: body.data.resolved === true,
    };
    if (body.data.stream !== true) {
      const result = await guarded(session, () => handleInput(request));
      return reply.code(result.status).send(result.body);
    }
    // SSE (10.2): token mientras se estiliza; al terminar, turn + final (validado o RAW) o error.
    const sse = startSse(reply);
    let sentTokens = false;
    try {
      const result = await guarded(session, () =>
        handleInput({
          ...request,
          onToken: (text) => {
            sentTokens = true;
            sse.send("token", { text });
          },
        }),
      );
      if (result.status === 200) {
        // Sin LLM no hay deltas de estilización: se reproduce la salida final en trozos para que
        // el streaming sea visible. No es texto del LLM; el evento final sustituye el provisional.
        const body = result.body as {
          kind?: string;
          styledOutput?: string | null;
          rawOutput?: string;
        };
        if (!sentTokens && body.kind === "turn") {
          await replayChunks(sse, body.styledOutput ?? body.rawOutput ?? "");
        }
        sse.send("turn", result.body);
        sse.send("final", result.body);
      } else {
        // El evento error lleva el estado HTTP que se habría respondido (D4): el cliente
        // distingue ocupación real de cualquier otro fallo.
        sse.send("error", { ...result.body, status: result.status });
      }
    } catch {
      sse.send("error", { error: "internal", message: "error interno", status: 500 });
    }
    sse.end();
    return reply;
  });

  app.post<{ Params: { id: string; n: string } }>(
    "/sessions/:id/turns/:n/edit",
    { preHandler: auth },
    async (req, reply) => {
      const session = await ownedSession(req, reply);
      if (!session) return reply;
      const n = Number(req.params.n);
      const body = editBody.safeParse(req.body);
      if (
        !Number.isInteger(n) ||
        n < 1 ||
        !body.success ||
        body.data.input.length > deps.maxInputChars
      ) {
        return reply.code(400).send({ error: "invalid_request", message: "edición no válida" });
      }
      const game = await routeGame(session.gameId);
      if (!game)
        return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });
      // Partida de solo lectura: editar exige escribir turnos nuevos (disable-games-from-admin, D3).
      if (await isGameDisabled(session.gameId)) return replyGameDisabled(reply);
      // Sin guardado no hay save desde el que reconstruir: la edición no es posible.
      if (!game.saves) {
        return reply
          .code(422)
          .send({ error: SAVE_UNAVAILABLE, message: "esta partida no admite guardado" });
      }
      // La configuración efectiva del usuario se resuelve una vez por edición.
      const runEdit = async (onToken: ((text: string) => void) | undefined): Promise<Reply> => {
        const ctx = req.auth as AuthContext;
        // Idioma efectivo de la partida: override de la sesión o el del documento del juego (D2).
        const gameLanguage = effectiveGameLanguage(
          session,
          await gameLanguageOf(deps, game.gameId),
        );
        const settings = await deps.settingsFor(session.userId);
        // La entrada editada pasa la misma resolución que una entrada normal (fix-edit-input-
        // translation, D1): lo reejecutado es el comando resuelto, y una entrada ambigua o
        // rechazada no llega a adquirir el slot ni toca la partida.
        const resolution = await resolveInput({
          rawInput: body.data.input,
          playerLanguage: session.playerLanguage,
          gameLanguage: { code: gameLanguage },
          recentOutput: "",
          maxInputChars: deps.maxInputChars,
          confidenceThreshold: settings.thresholds.inputTranslationConfidence,
          translator: deps.translatorFor(session.userId, settings),
          normalizationEnabled: sessionNormalizationEnabled(session),
        });
        if (resolution.kind === "rejected") return rejectedResolutionReply(resolution);
        if (resolution.kind === "clarify") {
          return { status: 200, body: { kind: "clarify", alternatives: resolution.alternatives } };
        }
        const command = resolution.command;
        // La entrada registrada es el texto editado, aunque la resolución cambie el comando.
        const originalInput = resolution.sanitizedInput;
        // Fallback de normalización (add-input-normalization, D6): la edición se aplica con la
        // entrada cruda y se avisa de que no se normalizó.
        const normalizedFallback = resolution.normalizedFallback === true;
        // Las deps de la reejecución son las del turno normal: estilización con cupo y
        // configuración efectiva (fix-edit-turn-parity, D1).
        return withSlot(deps, session, game, async (slot, pending) => {
          const edited = await editTurn(
            turnDepsOf(deps, ctx, gameLanguage, onToken, settings),
            session._id,
            n,
            command,
            slot.live,
            restoreOptsOf(deps, game, session._id),
            originalInput,
          );
          if (!edited.ok) {
            console.error(`[edición] partida ${session._id}, turno ${n}:`, {
              reason: edited.reason,
            });
            return {
              status: editStatus(edited.reason),
              body: { error: edited.reason, notices: [...pending, ...edited.notices] },
            };
          }
          slot.live = edited.live;
          // Con mismo idioma la cruda reejecutada se entrega sin aviso (D2).
          const suppress = rawNoticeSuppressed(gameLanguage, ctx.user.uiLanguage);
          return {
            status: 200,
            body: {
              turn: turnResult(edited.turn, suppress),
              notices: [
                ...pending,
                ...(normalizedFallback ? [notice("input_not_normalized", "info", n)] : []),
                ...deliveredNotices(edited.notices, suppress),
              ],
            },
          };
        });
      };
      if (body.data.stream !== true) {
        const result = await guarded(session, () => runEdit(undefined));
        return reply.code(result.status).send(result.body);
      }
      // SSE (fix-edit-turn-parity, D2): token mientras se estiliza; al terminar, turn + final
      // (turno reejecutado, RAW o desambiguación de la entrada) o error. Mismo protocolo que el
      // turno normal.
      const sse = startSse(reply);
      let sentTokens = false;
      try {
        const result = await guarded(session, () =>
          runEdit((text) => {
            sentTokens = true;
            sse.send("token", { text });
          }),
        );
        if (result.status === 200) {
          // Sin LLM no hay deltas de estilización: se reproduce la salida final en trozos para
          // que el streaming sea visible. No es texto del LLM; el evento final sustituye el provisional.
          const turn = result.body.turn as
            { ok?: boolean; styledOutput?: string | null; rawOutput?: string } | undefined;
          if (!sentTokens && turn?.ok) {
            await replayChunks(sse, turn.styledOutput ?? turn.rawOutput ?? "");
          }
          sse.send("turn", result.body);
          sse.send("final", result.body);
        } else {
          // El evento error lleva el estado HTTP que se habría respondido: el cliente distingue
          // ocupación real de cualquier otro fallo.
          sse.send("error", { ...result.body, status: result.status });
        }
      } catch {
        sse.send("error", { error: "internal", message: "error interno", status: 500 });
      }
      sse.end();
      return reply;
    },
  );
}

/** Ejecuta `use` con el slot de la partida; si no hay proceso, lo reconstruye desde el último save. */
function withSlot<R>(
  deps: GameRouteDeps,
  session: PlaySessionDoc,
  game: RouteGame,
  use: Use<R>,
): Promise<R> {
  return deps.pool.run(
    session._id,
    session.userId,
    async (): Promise<GameSlot> => {
      const r = await rehydrate(
        { client: deps.client, repos: deps.repos },
        session._id,
        restoreOptsOf(deps, game, session._id),
      );
      if (!r.ok) {
        // Un juego sin guardado no se puede rehidratar: la partida terminó (410).
        if (r.reason === "no_save") {
          await deps.repos.playSessions.setFinished(session._id, true).catch(() => undefined);
          throw new SessionEndedError();
        }
        throw new SessionNotFoundError();
      }
      // dispose lee slot.live en el momento de llamarlo: tras un rollback o un reinicio el
      // proceso vivo es el nuevo, y hay que matar ese (el viejo ya terminó).
      const slot: GameSlot = {
        live: r.live,
        pendingNotices: [...r.notices],
        dispose: () => slot.live.interpreter.kill(),
      };
      return slot;
    },
    (slot) => use(slot, slot.pendingNotices.splice(0)),
  );
}

/**
 * Envía las entradas de introducción declaradas en el catálogo, en orden, y acumula su salida
 * con la introducción (design.md, D2). Un juego sin entradas se comporta como antes.
 */
async function sendIntroInputs(
  interpreter: Interpreter,
  intro: string,
  game: RouteGame,
): Promise<string> {
  return runIntroSequence(interpreter, intro, game.introInputs);
}

/**
 * Convierte un fallo de la creación en un error identificable. Un `save_failed` con motivo
 * `no_dialog` significa que el juego no llegó a un prompt donde el guardado funcione.
 */
function introErrorOf(turn: Extract<TurnOutcome, { ok: false }>, output: string): Error {
  if (turn.reason === "save_failed" && turn.detail === "no_dialog") {
    return new IntroNotReachedError(output);
  }
  return new Error(turn.reason);
}

interface InputRequest {
  readonly deps: GameRouteDeps;
  readonly session: PlaySessionDoc;
  readonly game: RouteGame;
  readonly ctx: AuthContext;
  /** Idioma del juego si ya se conoce; null hace que la entrada se envíe sin traducir. */
  readonly gameLanguage: string | null;
  readonly input: string;
  readonly confirmed: boolean;
  /** La entrada ya es un comando en el idioma del juego: se envía directa, sin traducir. */
  readonly resolved: boolean;
  /** Deltas de estilización en streaming (solo con stream: true). */
  readonly onToken?: (text: string) => void;
}

/** Entrada del usuario: meta-comando, traducción con cupo, desambiguación o turno. */
async function handleInput(r: InputRequest): Promise<Reply> {
  const { deps, session, game, ctx } = r;
  const parsed = parseMetaCommand(r.input);
  if (parsed.kind === "unknown") {
    return { status: 400, body: { error: "unknown_command", message: META_COMMAND_HELP } };
  }
  if (parsed.kind === "meta" && parsed.command === "save") {
    const out = await confirmSaved(deps.repos, session._id);
    return { status: 200, body: { kind: "meta", command: "save", notices: out.notices } };
  }
  if (parsed.kind === "meta" && parsed.command === "restart" && !r.confirmed) {
    return {
      status: 409,
      body: { error: "not_confirmed", message: "el reinicio requiere confirmación" },
    };
  }
  if (parsed.kind === "meta") {
    return withSlot(deps, session, game, async (slot, pending) => {
      if (parsed.command === "undo") {
        // Sin guardado no hay save al que volver: el deshacer no es posible.
        if (!game.saves) {
          return {
            status: 422,
            body: { error: SAVE_UNAVAILABLE, message: "esta partida no admite guardado" },
          };
        }
        const out = await undoLastTurn(
          { client: deps.client, repos: deps.repos },
          session._id,
          slot.live,
          restoreOptsOf(deps, game, session._id),
        );
        if (out.ok) slot.live = out.live;
        else console.error(`[deshacer] partida ${session._id}:`, { reason: out.reason });
        return {
          status: out.ok ? 200 : 409,
          body: { kind: "meta", command: "undo", notices: [...pending, ...out.notices] },
        };
      }
      const out = await restartGame(
        { client: deps.client, repos: deps.repos },
        session._id,
        slot.live,
        {
          ...restoreOptsOf(deps, game, session._id),
          introInputs: game.introInputs,
        },
        true,
      );
      if (out.ok) slot.live = out.live;
      else console.error(`[reinicio] partida ${session._id}:`, { reason: out.reason });
      return {
        status: out.ok ? 200 : 500,
        body: {
          kind: "meta",
          command: "restart",
          intro: out.ok ? out.introOutput : null,
          notices: [...pending, ...out.notices],
        },
      };
    });
  }

  // La configuración efectiva del usuario se resuelve una vez por turno (defaults + overrides).
  const settings = await deps.settingsFor(session.userId);
  let command: string;
  // La entrada registrada en el turno: lo que escribió el jugador, aunque el comando difiera
  // (normalización, traducción). En la vía `resolved` la entrada es el comando elegido.
  let originalInput: string;
  let normalizedFallback = false;
  if (r.resolved) {
    // Entrada ya resuelta (elección de una alternativa de desambiguación, design D4): el comando
    // está en el idioma del juego; se sanea y se envía directa, sin llamada al LLM. Meta-comandos
    // y saneamiento siguen aplicándose.
    const sanitized = sanitizeCommand(r.input, deps.maxInputChars);
    if (!sanitized.ok) return { status: 400, body: { error: sanitized.error } };
    command = sanitized.command;
    originalInput = sanitized.command;
  } else {
    const translation = await resolveInput({
      rawInput: r.input,
      playerLanguage: session.playerLanguage,
      gameLanguage: { code: r.gameLanguage },
      recentOutput: "",
      maxInputChars: deps.maxInputChars,
      confidenceThreshold: settings.thresholds.inputTranslationConfidence,
      translator: deps.translatorFor(session.userId, settings),
      normalizationEnabled: sessionNormalizationEnabled(session),
    });
    if (translation.kind === "rejected") return rejectedResolutionReply(translation);
    if (translation.kind === "clarify") {
      return { status: 200, body: { kind: "clarify", alternatives: translation.alternatives } };
    }
    command = translation.command;
    originalInput = translation.sanitizedInput;
    normalizedFallback = translation.normalizedFallback === true;
  }

  return withSlot(deps, session, game, async (slot, pending) => {
    const turn = await runTurn(
      turnDepsOf(deps, ctx, r.gameLanguage, r.onToken, settings),
      session._id,
      command,
      slot.live,
      originalInput,
    );
    let languageChanged = false;
    if (turn.ok) {
      languageChanged = await observeGameOutput(
        deps.repos,
        game.gameId,
        turn.rawOutput,
        languageThresholdsOf(settings),
      );
    } else {
      // Sin logger de Fastify, este log es la única constancia del motivo de un turno fallido (D5).
      console.error(`[turno] partida ${session._id}, comando "${command}":`, {
        reason: turn.reason,
        detail: turn.detail,
        notices: turn.notices.map((n) => n.code),
      });
    }
    // Sin guardado no hay save desde el que rehidratar: si el intérprete muere, la partida
    // termina y no puede continuarse.
    if (!turn.ok && turn.reason === "interpreter_failed" && game.saves === false) {
      await deps.repos.playSessions.setFinished(session._id, true).catch(() => undefined);
      return {
        status: 410,
        body: {
          error: "session_ended",
          message: "esta partida ha terminado y no admite más turnos",
          notices: [...pending, ...turn.notices],
        },
      };
    }
    // Con mismo idioma la cruda se entrega sin aviso (suppress-raw-notice-same-language, D2).
    const suppress = rawNoticeSuppressed(r.gameLanguage, ctx.user.uiLanguage);
    // Si la detección cambió el código de idioma, se avisa una sola vez en el turno que lo
    // provocó (notify-detected-game-language).
    const notes = [
      ...pending,
      ...(languageChanged && turn.ok
        ? [notice("game_language_detected", "info", turn.turnNumber)]
        : []),
      ...(normalizedFallback && turn.ok
        ? [notice("input_not_normalized", "info", turn.turnNumber)]
        : []),
      ...deliveredNotices(turn.notices, suppress),
    ];
    return {
      status: turn.ok ? 200 : 500,
      // El cuerpo de un turno fallido lleva `error`: el cliente necesita un código identificable
      // (D4), no solo `reason` dentro de `kind: "turn"`.
      body: {
        kind: "turn",
        ...(turn.ok ? {} : { error: turn.reason }),
        ...turnResult(turn, suppress),
        notices: notes,
      },
    };
  });
}

/**
 * Mapeo de una resolución rechazada (turno o edición) a su respuesta: el mismo estado y cuerpo
 * para ambos flujos (fix-edit-input-translation, D2).
 */
function rejectedResolutionReply(
  resolution: Extract<ResolveInputResult, { kind: "rejected" }>,
): Reply {
  const status =
    resolution.error === "llm_limited"
      ? 429
      : resolution.error === "translation_failed" || resolution.error === "translation_invalid"
        ? 422
        : 400;
  return {
    status,
    body: {
      error: resolution.error,
      ...(resolution.limit ? { limit: resolution.limit } : {}),
    },
  };
}

/**
 * Umbrales de detección de gameLanguage de la configuración efectiva del usuario. Exportada
 * para verificar el mapeo; el comportamiento de observeGameOutput con umbrales se prueba en
 * language-observer.integration.test.ts.
 */
export function languageThresholdsOf(settings: EffectiveSettings): DetectionThresholds {
  return {
    minTextChars: settings.thresholds.gameLangMinTextChars,
    confidence: settings.thresholds.gameLangConfidence,
  };
}

async function gameLanguageOf(deps: GameRouteDeps, gameId: string): Promise<string | null> {
  const doc = await deps.repos.games.findById(gameId);
  return doc?.gameLanguage.code ?? null;
}

/**
 * Idioma efectivo de una partida (add-session-game-language, D2): su override si difiere de
 * `auto` y, si no, el código del documento del juego (o null si tampoco hay). Todo consumo del
 * idioma del juego (traducción, estilización, intro) usa este valor en lugar del del documento.
 */
function effectiveGameLanguage(
  session: Pick<PlaySessionDoc, "gameLanguage">,
  gameCode: string | null,
): string | null {
  const override = sessionGameLanguage(session);
  return override === "auto" ? gameCode : override;
}

/**
 * El aviso de salida RAW solo se entrega cuando el idioma efectivo del juego difiere del
 * `uiLanguage` del usuario (suppress-raw-notice-same-language, D2): con mismo idioma la cruda se
 * entrega como salida normal del turno. Con idioma efectivo nulo no hay estilización ni fallback,
 * así que la regla nunca se aplica.
 */
function rawNoticeSuppressed(effective: string | null, uiLanguage: string): boolean {
  return effective !== null && effective === uiLanguage;
}

/** Avisos entregados al usuario: sin `raw_output` cuando la cruda se entrega sin aviso (D2). */
function deliveredNotices(notices: readonly Notice[], suppress: boolean): Notice[] {
  return suppress ? notices.filter((n) => n.code !== "raw_output") : [...notices];
}

function turnDepsOf(
  deps: GameRouteDeps,
  ctx: AuthContext,
  gameLanguage: string | null,
  onToken: ((text: string) => void) | undefined,
  settings: EffectiveSettings,
): TurnDeps {
  const base = deps.stylingFor?.(ctx.userId, settings);
  const styling =
    base && gameLanguage
      ? { ...base, uiLanguage: ctx.user.uiLanguage, gameLanguage, ...(onToken ? { onToken } : {}) }
      : undefined;
  return { client: deps.client, repos: deps.repos, ...(styling ? { styling } : {}) };
}

function restoreOptsOf(deps: GameRouteDeps, game: RouteGame, sid: string): RestoreOptions {
  return {
    story: game.header,
    storyPath: game.absolutePath,
    dfrotzPath: deps.dfrotzPath,
    saveDir: join(deps.saveTmpDir, sid),
    saveVerb: game.saveVerb,
    limits: deps.limits,
    savesSupported: game.saves,
  };
}

function mapError(err: unknown): Reply | null {
  if (err instanceof SessionBusyError)
    return { status: 409, body: { error: "busy", message: err.message } };
  if (err instanceof SessionNotFoundError)
    return { status: 404, body: { error: "not_found", message: err.message } };
  if (err instanceof SessionEndedError)
    return { status: 410, body: { error: "session_ended", message: err.message } };
  if (err instanceof IntroNotReachedError)
    return { status: 422, body: { error: "intro_not_reached", message: err.message } };
  if (err instanceof PoolBusyError) {
    return err.code === "user_limit"
      ? { status: 429, body: { error: err.code, message: err.message } }
      : { status: 503, body: { error: err.code, message: err.message } };
  }
  if (err instanceof InterpreterError) {
    if (err.code === "timeout")
      return { status: 504, body: { error: "timeout", message: err.message } };
    if (err.code === "exited" || err.code === "closed")
      return { status: 410, body: { error: "session_ended", message: err.message } };
  }
  return null;
}

function editStatus(reason: string): number {
  if (reason === "not_found" || reason === "no_such_turn") return 404;
  if (reason === "turn_zero") return 400;
  return 500;
}

interface TurnRow {
  number: number;
  input: string;
  /** Comando enviado a dfrotz; puede diferir de `input` (normalización, traducción). */
  command: string;
  rawOutput: string;
  styledOutput?: string | undefined;
  fallbackReason?: string | undefined;
}

function turnView(t: TurnRow | null | undefined, suppress = false) {
  if (!t) return null;
  return {
    number: t.number,
    input: t.input,
    command: t.command,
    rawOutput: t.rawOutput,
    styledOutput: t.styledOutput ?? null,
    fallbackReason: suppress ? null : (t.fallbackReason ?? null),
  };
}

function turnResult(turn: TurnOutcome, suppress = false) {
  if (!turn.ok) return { ok: false, reason: turn.reason };
  return {
    ok: true,
    turnNumber: turn.turnNumber,
    rawOutput: turn.rawOutput,
    styledOutput: turn.styledOutput,
    fallbackReason: suppress ? null : turn.fallbackReason,
  };
}

type SseEmitter = ReturnType<typeof startSse>;

/** Reproduce la salida final en trozos como eventos `token` (streaming visible sin LLM). */
async function replayChunks(sse: SseEmitter, text: string): Promise<void> {
  for (const chunk of chunkText(text)) {
    sse.send("token", { text: chunk });
    await sleep(STREAM_REPLAY_DELAY_MS);
  }
}

interface PrepareParams {
  readonly game: RouteGame;
  readonly ctx: AuthContext;
  readonly gameLanguage: string | null;
  readonly sid: string;
  readonly saveDir: string;
}

/**
 * Preparación en segundo plano de una partida recién creada (fix-new-game-startup-and-header-title,
 * D1): lanza el intérprete, procesa la introducción y persiste el turno 0. Al terminar ok pasa la
 * partida a `ready` y publica el `final` del stream de introducción; al fallar la marca `failed`
 * con un código identificable, registra el motivo y borra el directorio de saves. El documento se
 * conserva para que el cliente muestre el error y el usuario pueda borrar la partida.
 */
async function prepareSession(
  deps: GameRouteDeps,
  introStreams: IntroStreamRegistry,
  p: PrepareParams,
): Promise<void> {
  const { game, ctx, gameLanguage, sid, saveDir } = p;
  try {
    // La configuración efectiva del usuario rige la estilización del turno 0 y la detección.
    const settings = await deps.settingsFor(ctx.userId);
    let introTurn: TurnOutcome | undefined;
    await deps.pool.run(
      sid,
      ctx.userId,
      async (): Promise<GameSlot> => {
        const started = await Interpreter.start(
          { command: deps.dfrotzPath, args: dfrotzSaveArgs(game.absolutePath), cwd: saveDir },
          deps.limits,
        );
        const live: LiveGame = {
          interpreter: started.interpreter,
          story: game.header,
          saveVerb: game.saveVerb,
          saveDir,
          savesSupported: game.saves,
        };
        // Entradas de introducción (design.md, D2): el turno 0 muestra la escena de inicio.
        const introOutput = await sendIntroInputs(started.interpreter, started.intro.output, game);
        // Los tokens de la estilización del turno 0 alimentan el stream de introducción (D2).
        const turn = await startGame(
          turnDepsOf(
            deps,
            ctx,
            gameLanguage,
            (text) => {
              void introStreams.publish(sid, { event: "token", data: { text } });
            },
            settings,
          ),
          sid,
          live,
          introOutput,
        );
        if (!turn.ok) {
          await started.interpreter.kill();
          throw introErrorOf(turn, introOutput);
        }
        introTurn = turn;
        return { live, pendingNotices: [], dispose: () => started.interpreter.kill() };
      },
      async () => undefined,
    );
    if (introTurn && introTurn.ok) {
      await deps.repos.playSessions.setStatus(sid, "ready");
      const languageChanged = await observeGameOutput(
        deps.repos,
        game.gameId,
        introTurn.rawOutput,
        languageThresholdsOf(settings),
      ).catch((err: unknown) => {
        console.error(`[partida] detección de idioma fallida (sesión ${sid}):`, err);
        return false;
      });
      // Con mismo idioma la cruda del turno 0 se entrega sin aviso (D2): la preparación estiliza
      // con el idioma efectivo de la creación. Si la detección cambió el idioma en el turno 0, se
      // avisa en el `final` de la intro (notify-detected-game-language).
      await introStreams.publish(sid, {
        event: "final",
        data: introTurnView(
          introTurn,
          rawNoticeSuppressed(gameLanguage, ctx.user.uiLanguage),
          languageChanged ? [notice("game_language_detected", "info", introTurn.turnNumber)] : [],
        ),
      });
    }
  } catch (err) {
    // Sin logger de Fastify, este registro es la única pista del motivo (p. ej. intro o guardado inicial).
    console.error(
      `[partida] no se pudo preparar ${game.gameId} (sesión ${sid}):`,
      err instanceof IntroNotReachedError ? { output: err.output, reason: err.message } : err,
    );
    const code = statusErrorCodeOf(err);
    await deps.repos.playSessions.setStatus(sid, "failed", code).catch(() => undefined);
    await removeDirRetry(saveDir).catch(() => undefined);
    await introStreams.publish(sid, {
      event: "error",
      data: { status: statusHttpOf(code), error: code, message: statusMessageOf(code) },
    });
  }
}

/** Código identificable del fallo de preparación para `statusError` (D1). */
function statusErrorCodeOf(err: unknown): string {
  if (err instanceof IntroNotReachedError) return "intro_not_reached";
  if (err instanceof PoolBusyError) return err.code;
  if (err instanceof InterpreterError) return err.code;
  return "start_failed";
}

/** Estado HTTP equivalente de un código de preparación fallida (evento `error` del stream). */
function statusHttpOf(code: string): number {
  if (code === "intro_not_reached") return 422;
  if (code === "user_limit") return 429;
  if (code === "global_limit") return 503;
  return 500;
}

function statusMessageOf(code: string): string {
  switch (code) {
    case "intro_not_reached":
      return "la introducción no alcanzó un prompt de juego";
    case "creation_lost":
      return "la preparación de la partida se interrumpió";
    case "user_limit":
      return "el usuario alcanzó su límite de procesos";
    case "global_limit":
      return "no hay capacidad global de procesos";
    default:
      return "no se pudo iniciar la partida";
  }
}

/** Vista del turno 0 para el evento `final` del stream de introducción. */
function introTurnView(
  turn: Extract<TurnOutcome, { ok: true }>,
  suppress = false,
  notices: readonly Notice[] = [],
) {
  return {
    number: turn.turnNumber,
    input: "",
    rawOutput: turn.rawOutput,
    styledOutput: turn.styledOutput,
    fallbackReason: suppress ? null : turn.fallbackReason,
    notices,
  };
}

/**
 * Terminal de introducción desde la base de datos (D2): `final` con el turno 0 persistido si la
 * partida está lista, `error` con su código si falló. Con streaming activo reproduce la salida
 * en trozos antes del `final` cuando no hubo tokens de estilización.
 */
async function sendIntroTerminalFromDb(
  deps: GameRouteDeps,
  sid: string,
  stream: boolean,
  sse: SseEmitter,
  ctx: AuthContext,
): Promise<void> {
  const current = await deps.repos.playSessions.findById(sid);
  if (!current) {
    sse.send("error", { status: 404, error: "not_found", message: "partida no encontrada" });
    return;
  }
  if (sessionStatus(current) === "failed") {
    const code = current.statusError ?? "start_failed";
    sse.send("error", {
      status: statusHttpOf(code),
      error: code,
      message: statusMessageOf(code),
    });
    return;
  }
  const turns = await deps.repos.turns.listBySession(sid);
  // El aviso RAW se suprime cuando el idioma efectivo vigente coincide con la interfaz (D2).
  const suppress = rawNoticeSuppressed(
    effectiveGameLanguage(current, await gameLanguageOf(deps, current.gameId)),
    ctx.user.uiLanguage,
  );
  const view = turnView(
    turns.find((t) => t.number === 0),
    suppress,
  );
  if (view === null) {
    sse.send("error", { status: 500, error: "internal", message: "turno 0 no encontrado" });
    return;
  }
  if (stream) await replayChunks(sse, view.styledOutput ?? view.rawOutput);
  sse.send("final", view);
}

/** Abre una respuesta text/event-stream y devuelve el emisor de eventos. */
function startSse(reply: FastifyReply) {
  reply.hijack();
  reply.raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  return {
    send(event: string, data: unknown) {
      reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    end() {
      reply.raw.end();
    },
  };
}
