/**
 * Orquestador de turno hasta la transacción turno + save (6.3, D5).
 *
 * Un turno: enviar la entrada a dfrotz, obtener el save (nombre único en -R), validarlo y
 * persistir turno + save + avance de versión en una sola transacción. Si el save falla, el turno
 * no se persiste: la partida conserva su último save válido. El llamador debe tener el lock de
 * la sesión (D5) mientras dura runTurn.
 */
import type { MongoClient } from "mongodb";
import { InterpreterError, type Interpreter } from "./interpreter.js";
import { notice, type Notice } from "./notices.js";
import type { ZHeader } from "./zheader.js";
import { saveGame, uniqueSaveName, type SaveFailure } from "../save/save-cycle.js";
import { VersionConflictError, type Repositories } from "../store/repositories.js";
import { runInTransaction } from "../store/transaction.js";

/** Proceso vivo de una partida: intérprete y datos del save. */
export interface LiveGame {
  readonly interpreter: Interpreter;
  readonly story: ZHeader;
  readonly saveVerb: string;
  readonly saveDir: string;
}

export interface TurnDeps {
  readonly client: MongoClient;
  readonly repos: Repositories;
  readonly now?: () => Date;
}

export type TurnOutcome =
  | { readonly ok: true; readonly turnNumber: number; readonly rawOutput: string; readonly saveId: string; readonly notices: readonly Notice[] }
  | {
      readonly ok: false;
      readonly reason: "save_failed";
      readonly detail: SaveFailure;
      readonly rawOutput: string;
      readonly notices: readonly Notice[];
    }
  | { readonly ok: false; readonly reason: "persist_failed"; readonly detail: string; readonly rawOutput: string; readonly notices: readonly Notice[] }
  | { readonly ok: false; readonly reason: "interpreter_failed"; readonly detail: string; readonly notices: readonly Notice[] };

/**
 * Turno del usuario: envía la entrada, guarda y persiste si todo va bien. Si el intérprete falla,
 * no hay salida que persistir y el llamador debe reconstruir la partida desde el último save.
 */
export async function runTurn(
  deps: TurnDeps,
  sessionId: string,
  input: string,
  live: LiveGame,
): Promise<TurnOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) {
    return { ok: false, reason: "interpreter_failed", detail: "partida no encontrada", notices: [] };
  }

  let played;
  try {
    played = await live.interpreter.send(input);
  } catch (err) {
    const code = err instanceof InterpreterError ? err.code : "";
    const noticeCode =
      code === "timeout" ? "turn_timeout" : code === "exited" ? "process_exited" : "turn_failed";
    return {
      ok: false,
      reason: "interpreter_failed",
      detail: messageOf(err),
      notices: [notice(noticeCode, "error", session.activeTurn)],
    };
  }
  return persistTurn(deps, {
    sessionId,
    expectedVersion: session.version,
    turnNumber: session.activeTurn + 1,
    input,
    rawOutput: played.output,
    live,
  });
}

/**
 * Turno 0: la intro de la partida (al crearla). Persiste el turno 0 con su save, sin entrada.
 */
export async function startGame(
  deps: TurnDeps,
  sessionId: string,
  live: LiveGame,
  intro: string,
): Promise<TurnOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) {
    return { ok: false, reason: "interpreter_failed", detail: "partida no encontrada", notices: [] };
  }
  return persistTurn(deps, {
    sessionId,
    expectedVersion: session.version,
    turnNumber: 0,
    input: "",
    rawOutput: intro,
    live,
  });
}

interface PersistArgs {
  readonly sessionId: string;
  readonly expectedVersion: number;
  readonly turnNumber: number;
  readonly input: string;
  readonly rawOutput: string;
  readonly live: LiveGame;
}

async function persistTurn(deps: TurnDeps, args: PersistArgs): Promise<TurnOutcome> {
  const now = deps.now ?? (() => new Date());
  const save = await saveGame({
    port: args.live.interpreter,
    saveVerb: args.live.saveVerb,
    saveDir: args.live.saveDir,
    fileName: uniqueSaveName(args.sessionId, args.turnNumber),
    story: args.live.story,
  });
  if (!save.ok) {
    return {
      ok: false,
      reason: "save_failed",
      detail: save.reason,
      rawOutput: args.rawOutput,
      notices: [notice("save_failed", "error", args.turnNumber - 1)],
    };
  }

  try {
    const saveId = await runInTransaction(deps.client, async (session) => {
      const id = await deps.repos.saves.insert(
        {
          playSessionId: args.sessionId,
          turnNumber: args.turnNumber,
          data: save.bytes,
          createdAt: now(),
        },
        session,
      );
      await deps.repos.turns.insert(
        {
          playSessionId: args.sessionId,
          number: args.turnNumber,
          input: args.input,
          command: args.input,
          rawOutput: args.rawOutput,
          saveId: id,
          createdAt: now(),
        },
        session,
      );
      await deps.repos.playSessions.advanceVersion(
        args.sessionId,
        args.expectedVersion,
        { activeTurn: args.turnNumber, lastActivityAt: now() },
        session,
      );
      return id;
    });
    return {
      ok: true,
      turnNumber: args.turnNumber,
      rawOutput: args.rawOutput,
      saveId,
      notices: [],
    };
  } catch (err) {
    // Persistir falló: el proceso ya avanzó, pero la partida persistida sigue en el turno anterior.
    const detail = err instanceof VersionConflictError ? "version_conflict" : messageOf(err);
    return {
      ok: false,
      reason: "persist_failed",
      detail,
      rawOutput: args.rawOutput,
      notices: [notice("persist_failed", "error", args.turnNumber - 1)],
    };
  }
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
