/**
 * Rutas de partidas, turnos, edición, reinicio y borrado (10.1) y respuesta SSE (10.2).
 * Todas exigen sesión (hook authenticate). El userId sale solo de la sesión; una partida ajena
 * responde 404 igual que una inexistente. Las entradas van por el mismo camino que el orquestador:
 * meta-comando, traducción con cupo, desambiguación o turno.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { MongoClient } from "mongodb";
import type { AuthDeps } from "../auth/login.js";
import { isSupportedLanguage } from "../auth/languages.js";
import type { CatalogGame } from "../game/catalog.js";
import { observeGameOutput } from "../game/language-observer.js";
import type { DetectionThresholds } from "../game/game-language.js";
import {
  Interpreter,
  dfrotzSaveArgs,
  InterpreterError,
  type InterpreterLimits,
} from "../game/interpreter.js";
import { deleteGame, confirmSaved, restartGame } from "../game/lifecycle.js";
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
import { resolveInput } from "../lang/resolve-input.js";
import type { LlmProvider } from "../llm/provider.js";
import type { PlaySessionDoc, Repositories } from "../store/repositories.js";
import { authenticate, requireAdmin, type AuthContext } from "./auth-routes.js";

/** Contenido de un slot del pool: proceso vivo de la partida, mutable tras rollback o reinicio. */
export interface GameSlot {
  live: LiveGame;
  /** Avisos de la reconstrucción al abrir el slot; se entregan una sola vez. */
  pendingNotices: Notice[];
  dispose(): Promise<void>;
}

export interface GameRouteDeps {
  /** Umbrales de detección de gameLanguage (config: GAME_LANG_*). */
  readonly languageThresholds?: DetectionThresholds;
  readonly client: MongoClient;
  readonly repos: Repositories;
  readonly pool: ProcessPool<GameSlot>;
  readonly catalog: readonly CatalogGame[];
  readonly dfrotzPath: string;
  readonly saveTmpDir: string;
  readonly limits: InterpreterLimits;
  readonly maxInputChars: number;
  readonly confidenceThreshold: number;
  /** Traductor de entrada del usuario, con cupo aplicado. */
  readonly translatorFor: (userId: string) => Pick<LlmProvider, "translate">;
  /** Estilización del usuario (proveedor con cupo, caché, timeout). Sin ella, los turnos salen en crudo. */
  readonly stylingFor?: (userId: string) => Omit<TurnStyling, "uiLanguage" | "gameLanguage">;
  readonly auth: AuthDeps & { publicOrigin: string };
}

const SAVE_VERB = "save";
const idSchema = z.string().uuid();
const languageOrAuto = z.union([
  z.literal("auto"),
  z.string().refine(isSupportedLanguage, "idioma no soportado"),
]);
const createBody = z.object({
  gameId: z.string().min(1).max(64),
  playerLanguage: languageOrAuto.default("auto"),
});
const settingsBody = z.object({
  playerLanguage: languageOrAuto.optional(),
  stylingEnabled: z.boolean().optional(),
});
const turnBody = z.object({
  input: z.string().min(1),
  stream: z.boolean().optional(),
  confirmed: z.boolean().optional(),
});
const editBody = z.object({ input: z.string().min(1) });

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
  const gameById = new Map(deps.catalog.map((g) => [g.gameId, g]));
  /** Juego con los datos vigentes en BD (saveVerb, administrable). Undefined si no está en el catálogo. */
  const routeGame = async (gameId: string): Promise<RouteGame | undefined> => {
    const catalogGame = gameById.get(gameId);
    if (!catalogGame) return undefined;
    const doc = await deps.repos.games.findById(gameId);
    return { ...catalogGame, saveVerb: doc?.saveVerb ?? SAVE_VERB };
  };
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
        const game = gameById.get(session.gameId);
        if (game && game.saves === false) {
          await deps.repos.playSessions.setFinished(session._id, true).catch(() => undefined);
        }
      }
      const mapped = mapError(err);
      if (mapped) return mapped;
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

  app.get("/games", { preHandler: auth }, async () => ({
    games: deps.catalog.map((g) => ({
      id: g.gameId,
      title: g.title,
      savesSupported: g.saves,
    })),
  }));

  app.post("/sessions", { preHandler: auth }, async (req, reply) => {
    const body = createBody.safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: "invalid_request", message: "petición no válida" });
    const game = await routeGame(body.data.gameId);
    if (!game)
      return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });

    const ctx = req.auth as AuthContext;
    const gameLanguage = await gameLanguageOf(deps, game.gameId);
    const sid = randomUUID();
    const saveDir = saveDirOf(sid);
    await mkdir(saveDir, { recursive: true });
    await deps.repos.playSessions.create({
      _id: sid,
      userId: ctx.userId,
      gameId: game.gameId,
      playerLanguage: body.data.playerLanguage,
      stylingEnabled: Boolean(deps.stylingFor),
      activeTurn: -1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });
    try {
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
          const introOutput = await sendIntroInputs(
            started.interpreter,
            started.intro.output,
            game,
          );
          const turn = await startGame(turnDepsOf(deps, ctx, gameLanguage), sid, live, introOutput);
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
        await observeGameOutput(
          deps.repos,
          game.gameId,
          introTurn.rawOutput,
          languageThresholdsOf(deps),
        );
      }
      return reply.code(201).send({
        id: sid,
        gameId: game.gameId,
        playerLanguage: body.data.playerLanguage,
        stylingEnabled: Boolean(deps.stylingFor),
        savesSupported: game.saves,
        intro:
          introTurn && introTurn.ok
            ? {
                number: 0,
                input: "",
                rawOutput: introTurn.rawOutput,
                styledOutput: introTurn.styledOutput,
                fallbackReason: introTurn.fallbackReason,
              }
            : null,
      });
    } catch (err) {
      // Sin logger de Fastify, este registro es la única pista del motivo (p. ej. intro o guardado inicial).
      console.error(
        `[partida] no se pudo iniciar ${game.gameId} (sesión ${sid}):`,
        err instanceof IntroNotReachedError ? { output: err.output, reason: err.message } : err,
      );
      await deps.repos.playSessions.delete(sid).catch(() => undefined);
      await rm(saveDir, { recursive: true, force: true }).catch(() => undefined);
      const mapped = mapError(err);
      if (mapped) return reply.code(mapped.status).send(mapped.body);
      return reply
        .code(500)
        .send({ error: "start_failed", message: "no se pudo iniciar la partida" });
    }
  });

  app.get("/sessions", { preHandler: auth }, async (req) => {
    const list = await deps.repos.playSessions.listByUser(req.auth!.userId);
    return {
      sessions: list.map((s) => ({
        id: s._id,
        gameId: s.gameId,
        title: gameById.get(s.gameId)?.title ?? s.gameId,
        activeTurn: s.activeTurn,
        lastActivityAt: s.lastActivityAt,
        // Con guardado la partida siempre se puede rehidratar; sin guardado solo si no terminó.
        continuable: gameById.get(s.gameId)?.saves !== false ? true : s.finished !== true,
      })),
    };
  });

  app.get("/sessions/:id", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
    const turns = await deps.repos.turns.listBySession(session._id);
    const game = gameById.get(session.gameId);
    return reply.send({
      id: session._id,
      gameId: session.gameId,
      playerLanguage: session.playerLanguage,
      stylingEnabled: session.stylingEnabled,
      savesSupported: game?.saves !== false,
      finished: session.finished === true,
      activeTurn: session.activeTurn,
      turns: turns.map(turnView),
    });
  });

  app.delete("/sessions/:id", { preHandler: auth }, async (req, reply) => {
    const session = await ownedSession(req, reply);
    if (!session) return reply;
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
    await deps.pool.remove(session._id, session.userId).catch(() => undefined);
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
    if (body.data.stylingEnabled !== undefined) {
      await deps.repos.playSessions.setStyling(session._id, body.data.stylingEnabled);
    }
    const updated = await deps.repos.playSessions.findById(session._id);
    return reply.send({
      playerLanguage: updated?.playerLanguage,
      stylingEnabled: updated?.stylingEnabled,
    });
  });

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

    const gameLanguage = await gameLanguageOf(deps, game.gameId);
    const request = {
      deps,
      session,
      game,
      ctx: req.auth as AuthContext,
      gameLanguage,
      input: body.data.input,
      confirmed: body.data.confirmed === true,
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
          for (const chunk of chunkText(body.styledOutput ?? body.rawOutput ?? "")) {
            sse.send("token", { text: chunk });
            await sleep(STREAM_REPLAY_DELAY_MS);
          }
        }
        sse.send("turn", result.body);
        sse.send("final", result.body);
      } else {
        sse.send("error", result.body);
      }
    } catch {
      sse.send("error", { error: "internal", message: "error interno" });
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
      // Sin guardado no hay save desde el que reconstruir: la edición no es posible.
      if (!game.saves) {
        return reply
          .code(422)
          .send({ error: SAVE_UNAVAILABLE, message: "esta partida no admite guardado" });
      }
      const result = await guarded(session, () =>
        withSlot(deps, session, game, async (slot, pending) => {
          const edited = await editTurn(
            { client: deps.client, repos: deps.repos },
            session._id,
            n,
            body.data.input,
            slot.live,
            restoreOptsOf(deps, game, session._id),
          );
          if (!edited.ok) {
            return {
              status: editStatus(edited.reason),
              body: { error: edited.reason, notices: [...pending, ...edited.notices] },
            };
          }
          slot.live = edited.live;
          return {
            status: 200,
            body: { turn: turnResult(edited.turn), notices: [...pending, ...edited.notices] },
          };
        }),
      );
      return reply.code(result.status).send(result.body);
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
      return {
        live: r.live,
        pendingNotices: [...r.notices],
        dispose: () => r.live.interpreter.kill(),
      };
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

  const translation = await resolveInput({
    rawInput: r.input,
    playerLanguage: session.playerLanguage,
    gameLanguage: { code: r.gameLanguage },
    recentOutput: "",
    maxInputChars: deps.maxInputChars,
    confidenceThreshold: deps.confidenceThreshold,
    translator: deps.translatorFor(session.userId),
  });
  if (translation.kind === "rejected") {
    const status =
      translation.error === "llm_limited"
        ? 429
        : translation.error === "translation_failed" || translation.error === "translation_invalid"
          ? 422
          : 400;
    return {
      status,
      body: {
        error: translation.error,
        ...(translation.limit ? { limit: translation.limit } : {}),
      },
    };
  }
  if (translation.kind === "clarify") {
    return { status: 200, body: { kind: "clarify", alternatives: translation.alternatives } };
  }

  return withSlot(deps, session, game, async (slot, pending) => {
    const turn = await runTurn(
      turnDepsOf(deps, ctx, r.gameLanguage, r.onToken),
      session._id,
      translation.command,
      slot.live,
    );
    if (turn.ok) {
      await observeGameOutput(deps.repos, game.gameId, turn.rawOutput, languageThresholdsOf(deps));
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
    const notes = [
      ...pending,
      ...translation.notices.map((code) => notice(code, "info", session.activeTurn)),
      ...turn.notices,
    ];
    return {
      status: turn.ok ? 200 : 500,
      body: { kind: "turn", ...turnResult(turn), notices: notes },
    };
  });
}

/** Idioma del juego desde el documento de la partida; sin idioma conocido no hay traducción ni estilización. */
const DEFAULT_LANGUAGE_THRESHOLDS: DetectionThresholds = { minTextChars: 400, confidence: 0.8 };

function languageThresholdsOf(deps: GameRouteDeps): DetectionThresholds {
  return deps.languageThresholds ?? DEFAULT_LANGUAGE_THRESHOLDS;
}

async function gameLanguageOf(deps: GameRouteDeps, gameId: string): Promise<string | null> {
  const doc = await deps.repos.games.findById(gameId);
  return doc?.gameLanguage.code ?? null;
}

function turnDepsOf(
  deps: GameRouteDeps,
  ctx: AuthContext,
  gameLanguage: string | null,
  onToken?: (text: string) => void,
): TurnDeps {
  const base = deps.stylingFor?.(ctx.userId);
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
  rawOutput: string;
  styledOutput?: string | undefined;
  fallbackReason?: string | undefined;
}

function turnView(t: TurnRow | null | undefined) {
  if (!t) return null;
  return {
    number: t.number,
    input: t.input,
    rawOutput: t.rawOutput,
    styledOutput: t.styledOutput ?? null,
    fallbackReason: t.fallbackReason ?? null,
  };
}

function turnResult(turn: TurnOutcome) {
  if (!turn.ok) return { ok: false, reason: turn.reason };
  return {
    ok: true,
    turnNumber: turn.turnNumber,
    rawOutput: turn.rawOutput,
    styledOutput: turn.styledOutput,
    fallbackReason: turn.fallbackReason,
  };
}

const STREAM_REPLAY_DELAY_MS = 25;

/** Trozos de texto para reproducir la salida final en streaming (sin LLM). */
function chunkText(text: string): string[] {
  return text.match(/[\s\S]{1,16}/g) ?? [];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
