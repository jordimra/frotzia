/**
 * Reinicio de la partida (`/reiniciar`, 6.6) y borrado atómico (6.7, D14).
 *
 * Reinicio: sin confirmación explícita no hace nada. Confirmado, lanza un proceso nuevo sin -L,
 * obtiene el save del turno 0 y, en una sola transacción, elimina turnos y saves y persiste el
 * nuevo turno 0 con su save. El glosario se conserva. Si algo falla, el proceso viejo sigue intacto.
 *
 * Borrado: transacción que elimina la partida, sus turnos, saves y glosario. Solo tras el commit
 * se termina el proceso y se limpia su directorio. Si la transacción falla, no se toca nada.
 */
import { rm } from "node:fs/promises";
import type { MongoClient } from "mongodb";
import { dfrotzSaveArgs, Interpreter, type InterpreterLimits } from "./interpreter.js";
import { notice, type Notice } from "./notices.js";
import type { LiveGame } from "./turn-engine.js";
import type { ZHeader } from "./zheader.js";
import { ensureSaveDir, saveGame, uniqueSaveName } from "../save/save-cycle.js";
import { runIntroSequence } from "./intro.js";
import type { Repositories } from "../store/repositories.js";
import { runInTransaction } from "../store/transaction.js";

export interface RestartOptions {
  readonly story: ZHeader;
  readonly storyPath: string;
  readonly dfrotzPath: string;
  readonly saveDir: string;
  readonly saveVerb: string;
  readonly limits: InterpreterLimits;
  readonly seed?: number;
  /** false en los juegos sin guardado: el reinicio no escribe save. */
  readonly savesSupported?: boolean;
  /** Entradas de introducción del catálogo: se envían tras la introducción. */
  readonly introInputs?: readonly string[];
}

export interface LifecycleDeps {
  readonly client: MongoClient;
  readonly repos: Repositories;
  readonly now?: () => Date;
}

/**
 * Borra un directorio reintentando hasta un plazo acotado. En Windows el candado de cwd de un
 * proceso dfrotz recién terminado puede tardar varios segundos en liberarse y el `rm` falla con
 * EBUSY/EPERM; en Linux el primer intento siempre tiene éxito.
 */
export async function removeDirRetry(dir: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await rm(dir, { recursive: true, force: true });
      return;
    } catch (err) {
      const code = err instanceof Error ? (err as NodeJS.ErrnoException).code : "";
      if (code !== "EBUSY" && code !== "EPERM") throw err;
      if (Date.now() >= deadline) throw err;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

export type RestartOutcome =
  | {
      readonly ok: true;
      readonly live: LiveGame;
      readonly introOutput: string;
      readonly notices: readonly Notice[];
    }
  | {
      readonly ok: false;
      readonly reason: "not_confirmed" | "not_found" | "restart_failed" | "persist_failed";
      readonly notices: readonly Notice[];
    };

export async function restartGame(
  deps: LifecycleDeps,
  sessionId: string,
  old: LiveGame,
  opts: RestartOptions,
  confirmed: boolean,
): Promise<RestartOutcome> {
  if (!confirmed) return { ok: false, reason: "not_confirmed", notices: [] };
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) return { ok: false, reason: "not_found", notices: [] };
  const failed = (reason: "restart_failed" | "persist_failed") => ({
    ok: false as const,
    reason,
    notices: [notice("restart_failed", "error", session.activeTurn)],
  });

  let started;
  try {
    await ensureSaveDir(opts.saveDir);
    started = await Interpreter.start(
      {
        command: opts.dfrotzPath,
        args: dfrotzSaveArgs(opts.storyPath, undefined, opts.seed),
        cwd: opts.saveDir,
      },
      opts.limits,
    );
  } catch {
    return failed("restart_failed");
  }
  const fresh: LiveGame = {
    interpreter: started.interpreter,
    story: opts.story,
    saveVerb: opts.saveVerb,
    saveDir: opts.saveDir,
    savesSupported: opts.savesSupported !== false,
  };

  // Entradas de introducción: el turno 0 debe mostrar la escena de inicio, no el menú.
  const introOutput = await runIntroSequence(
    fresh.interpreter,
    started.intro.output,
    opts.introInputs ?? [],
  );

  // En los juegos sin guardado no se escribe save: el turno 0 se persiste sin él.
  let saveBytes: Uint8Array | null = null;
  if (fresh.savesSupported) {
    const save = await saveGame({
      port: fresh.interpreter,
      saveVerb: fresh.saveVerb,
      saveDir: fresh.saveDir,
      fileName: uniqueSaveName(sessionId, 0),
      story: fresh.story,
    });
    if (!save.ok) {
      await fresh.interpreter.kill();
      return failed("restart_failed");
    }
    saveBytes = save.bytes;
  }

  try {
    await runInTransaction(deps.client, async (tx) => {
      await deps.repos.turns.deleteAfter(sessionId, -1, tx);
      await deps.repos.saves.deleteAfter(sessionId, -1, tx);
      let saveId: string | undefined;
      if (saveBytes !== null) {
        saveId = await deps.repos.saves.insert(
          {
            playSessionId: sessionId,
            turnNumber: 0,
            data: saveBytes,
            createdAt: (deps.now ?? (() => new Date()))(),
          },
          tx,
        );
      }
      await deps.repos.turns.insert(
        {
          playSessionId: sessionId,
          number: 0,
          input: "",
          command: "",
          rawOutput: introOutput,
          ...(saveId !== undefined ? { saveId } : {}),
          createdAt: (deps.now ?? (() => new Date()))(),
        },
        tx,
      );
      await deps.repos.playSessions.advanceVersion(
        sessionId,
        session.version,
        { activeTurn: 0, lastActivityAt: (deps.now ?? (() => new Date()))() },
        tx,
      );
    });
  } catch {
    await fresh.interpreter.kill();
    return failed("persist_failed");
  }

  await old.interpreter.kill();
  return { ok: true, live: fresh, introOutput, notices: [] };
}

export type DeleteOutcome =
  | { readonly ok: true; readonly notices: readonly Notice[] }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "delete_failed";
      readonly notices: readonly Notice[];
    };

/**
 * Borrado atómico de la partida (D14). Con la transacción confirmada se termina el proceso y se
 * limpia el directorio de saves; si la transacción falla, no se toca el proceso ni los ficheros.
 */
export async function deleteGame(
  deps: LifecycleDeps,
  sessionId: string,
  live: LiveGame | undefined,
  saveDir: string,
): Promise<DeleteOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) return { ok: false, reason: "not_found", notices: [] };
  try {
    await runInTransaction(deps.client, async (tx) => {
      await deps.repos.turns.deleteAfter(sessionId, -1, tx);
      await deps.repos.saves.deleteAfter(sessionId, -1, tx);
      await deps.repos.glossary.deleteBySession(sessionId, tx);
      await deps.repos.playSessions.delete(sessionId, tx);
    });
  } catch {
    return {
      ok: false,
      reason: "delete_failed",
      notices: [notice("delete_failed", "error", session.activeTurn)],
    };
  }
  if (live) await live.interpreter.kill();
  await removeDirRetry(saveDir);
  return { ok: true, notices: [] };
}

export type SaveStateOutcome =
  | { readonly ok: true; readonly activeTurn: number; readonly notices: readonly Notice[] }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "not_persisted";
      readonly notices: readonly Notice[];
    };

/**
 * /guardar (6.6): confirma que el turno activo está persistido con su save. Idempotente y sin
 * crear turnos: solo lee.
 */
export async function confirmSaved(
  repos: Repositories,
  sessionId: string,
): Promise<SaveStateOutcome> {
  const session = await repos.playSessions.findById(sessionId);
  if (!session) return { ok: false, reason: "not_found", notices: [] };
  const save = await repos.saves.findByTurn(sessionId, session.activeTurn);
  if (!save) {
    return {
      ok: false,
      reason: "not_persisted",
      notices: [notice("persist_failed", "error", session.activeTurn)],
    };
  }
  return {
    ok: true,
    activeTurn: session.activeTurn,
    notices: [notice("saved", "info", session.activeTurn)],
  };
}
