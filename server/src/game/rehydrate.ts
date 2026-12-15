/**
 * Rehidratación de una partida desde su último save válido (6.4).
 *
 * Si hay turnos posteriores al último save válido, se eliminan en una misma transacción (turnos,
 * saves y avance de versión) y la partida continúa desde ese save. Si ningún save es válido, la
 * partida no es recuperable y el llamador debe informarlo. El llamador debe tener el lock de la
 * sesión mientras dura rehydrate (D5).
 */
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { dfrotzSaveArgs, Interpreter, type InterpreterLimits } from "./interpreter.js";
import type { LiveGame } from "./turn-engine.js";
import type { ZHeader } from "./zheader.js";
import { checkSaveForStory, type SaveCheck } from "../save/quetzal.js";
import { uniqueSaveName, writeSaveForRestore } from "../save/save-cycle.js";
import type { Repositories } from "../store/repositories.js";
import { runInTransaction } from "../store/transaction.js";
import type { MongoClient } from "mongodb";

/** Turno persistido con su save (undefined si el save no existe). */
export interface TurnSave {
  readonly turnNumber: number;
  readonly bytes: Uint8Array | undefined;
}

export interface SaveSelection {
  readonly turnNumber: number;
  readonly bytes: Uint8Array;
  /** Turnos posteriores al válido, que deben eliminarse (con sus saves). */
  readonly invalidTurns: readonly number[];
}

/**
 * Elige el save válido de mayor número de turno. Entrada ordenada por turno ascendente.
 * Puro: no toca disco ni base de datos.
 */
export function selectLastValidSave(
  entries: readonly TurnSave[],
  story: ZHeader,
): SaveSelection | null {
  const invalid: number[] = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (!entry) continue;
    if (entry.bytes && isValid(entry.bytes, story)) {
      return { turnNumber: entry.turnNumber, bytes: entry.bytes, invalidTurns: invalid.reverse() };
    }
    invalid.push(entry.turnNumber);
  }
  return null;
}

function isValid(bytes: Uint8Array, story: ZHeader): boolean {
  const check: SaveCheck = checkSaveForStory(bytes, story);
  return check.ok;
}

export type Notice = { readonly kind: "resumed_from_turn"; readonly turn: number };

export interface RehydrateOptions {
  readonly story: ZHeader;
  readonly storyPath: string;
  readonly dfrotzPath: string;
  readonly saveDir: string;
  readonly saveVerb: string;
  readonly limits: InterpreterLimits;
  readonly seed?: number;
}

export interface RehydrateDeps {
  readonly client: MongoClient;
  readonly repos: Repositories;
}

export type RehydrateOutcome =
  | { readonly ok: true; readonly live: LiveGame; readonly turnNumber: number; readonly notices: readonly Notice[] }
  | { readonly ok: false; readonly reason: "not_found" | "unrecoverable" };

export async function rehydrate(
  deps: RehydrateDeps,
  sessionId: string,
  opts: RehydrateOptions,
): Promise<RehydrateOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) return { ok: false, reason: "not_found" };

  const turns = await deps.repos.turns.listBySession(sessionId);
  const entries: TurnSave[] = [];
  for (const turn of turns) {
    const save = await deps.repos.saves.findByTurn(sessionId, turn.number);
    entries.push({
      turnNumber: turn.number,
      bytes: save ? new Uint8Array(save.data.buffer.subarray(0, save.data.length())) : undefined,
    });
  }

  const selected = selectLastValidSave(entries, opts.story);
  if (!selected) return { ok: false, reason: "unrecoverable" };

  const notices: Notice[] = [];
  if (selected.invalidTurns.length > 0) {
    await runInTransaction(deps.client, async (tx) => {
      await deps.repos.turns.deleteAfter(sessionId, selected.turnNumber, tx);
      await deps.repos.saves.deleteAfter(sessionId, selected.turnNumber, tx);
      await deps.repos.playSessions.advanceVersion(
        sessionId,
        session.version,
        { activeTurn: selected.turnNumber },
        tx,
      );
    });
    notices.push({ kind: "resumed_from_turn", turn: selected.turnNumber });
  }

  const fileName = uniqueSaveName(sessionId, selected.turnNumber);
  await writeSaveForRestore(opts.saveDir, fileName, selected.bytes, opts.story);
  try {
    const started = await Interpreter.start(
      {
        command: opts.dfrotzPath,
        args: dfrotzSaveArgs(opts.storyPath, fileName, opts.seed),
        cwd: opts.saveDir,
      },
      opts.limits,
    );
    const live: LiveGame = {
      interpreter: started.interpreter,
      story: opts.story,
      saveVerb: opts.saveVerb,
      saveDir: opts.saveDir,
    };
    return { ok: true, live, turnNumber: selected.turnNumber, notices };
  } finally {
    // El fichero de restore ya lo leyó dfrotz al arrancar; no debe quedar en el directorio.
    await rm(join(opts.saveDir, fileName), { force: true });
  }
}
