/**
 * Rehidratación de una partida desde su último save válido (6.4).
 *
 * Si hay turnos posteriores al último save válido, se eliminan en una misma transacción (turnos,
 * saves y avance de versión) y la partida continúa desde ese save. Si ningún save es válido, la
 * partida no es recuperable. El llamador debe tener el lock de la sesión mientras dura rehydrate (D5).
 */
import type { MongoClient } from "mongodb";
import { startFromSave, type RestoreOptions } from "./restore.js";
import { notice, type Notice } from "./notices.js";
import type { LiveGame } from "./turn-engine.js";
import type { ZHeader } from "./zheader.js";
import { checkSaveForStory } from "../save/quetzal.js";
import type { Repositories } from "../store/repositories.js";
import { runInTransaction } from "../store/transaction.js";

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
    if (entry.bytes && checkSaveForStory(entry.bytes, story).ok) {
      return { turnNumber: entry.turnNumber, bytes: entry.bytes, invalidTurns: invalid.reverse() };
    }
    invalid.push(entry.turnNumber);
  }
  return null;
}

export interface RehydrateDeps {
  readonly client: MongoClient;
  readonly repos: Repositories;
}

export type RehydrateOutcome =
  | {
      readonly ok: true;
      readonly live: LiveGame;
      readonly turnNumber: number;
      readonly notices: readonly Notice[];
    }
  | { readonly ok: false; readonly reason: "not_found" | "unrecoverable" | "no_save" };

export async function rehydrate(
  deps: RehydrateDeps,
  sessionId: string,
  opts: RestoreOptions,
): Promise<RehydrateOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) return { ok: false, reason: "not_found" };
  // Un juego sin guardado no deja save desde el que rehidratar: la partida terminó.
  if (opts.savesSupported === false) return { ok: false, reason: "no_save" };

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
    notices.push(notice("resumed_from_turn", "warning", selected.turnNumber));
  }

  const live = await startFromSave(opts, sessionId, selected.turnNumber, selected.bytes);
  return { ok: true, live, turnNumber: selected.turnNumber, notices };
}
