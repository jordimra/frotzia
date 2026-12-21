/**
 * Rollback por edición y deshacer (6.5, D6).
 *
 * Secuencia: validar el save de destino; lanzar un proceso nuevo con -L sin tocar el actual;
 * transacción que elimina turnos y saves posteriores y avanza activeTurn y versión; si todo va
 * bien, sustituir y terminar el proceso viejo. Si el arranque o la transacción fallan, el proceso
 * nuevo se termina y el viejo sigue intacto. El llamador debe tener el lock de la sesión (D5).
 */
import type { MongoClient } from "mongodb";
import { notice, type Notice } from "./notices.js";
import { truncateHistory } from "./history.js";
import { resolveNow } from "./now.js";
import { startFromSave, type RestoreOptions } from "./restore.js";
import { runTurn, type LiveGame, type TurnDeps, type TurnOutcome } from "./turn-engine.js";
import type { Repositories } from "../store/repositories.js";
import { runInTransaction } from "../store/transaction.js";

export interface RollbackDeps {
  readonly client: MongoClient;
  readonly repos: Repositories;
  readonly now?: () => Date;
}

export type RollbackOutcome =
  | {
      readonly ok: true;
      readonly live: LiveGame;
      readonly turnNumber: number;
      readonly notices: readonly Notice[];
    }
  | {
      readonly ok: false;
      readonly reason:
        | "not_found"
        | "no_such_turn"
        | "turn_zero"
        | "nothing_to_undo"
        | "save_missing"
        | "restore_failed"
        | "persist_failed";
      readonly notices: readonly Notice[];
    };

/**
 * Restaura la partida al save de `toTurn`, eliminando los turnos posteriores. `old` no se toca
 * hasta que todo el paso nuevo ha tenido éxito.
 */
export async function rollbackTo(
  deps: RollbackDeps,
  sessionId: string,
  toTurn: number,
  old: LiveGame,
  opts: RestoreOptions,
): Promise<RollbackOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) return { ok: false, reason: "not_found", notices: [] };
  const failureTurn = session.activeTurn;

  const save = await deps.repos.saves.findByTurn(sessionId, toTurn);
  if (!save) {
    return fail("save_missing", failureTurn);
  }
  const bytes = new Uint8Array(save.data.buffer.subarray(0, save.data.length()));

  let fresh: LiveGame;
  try {
    fresh = await startFromSave(opts, sessionId, toTurn, bytes);
  } catch {
    return fail("restore_failed", failureTurn);
  }

  const now = resolveNow(deps);
  try {
    await runInTransaction(deps.client, async (tx) => {
      await truncateHistory(deps.repos, sessionId, toTurn, tx);
      await deps.repos.playSessions.advanceVersion(
        sessionId,
        session.version,
        { activeTurn: toTurn, lastActivityAt: now() },
        tx,
      );
    });
  } catch {
    await fresh.interpreter.kill();
    return fail("persist_failed", failureTurn);
  }

  await old.interpreter.kill();
  return { ok: true, live: fresh, turnNumber: toTurn, notices: [] };
}

function fail(
  reason: Extract<RollbackOutcome, { ok: false }>["reason"],
  activeTurn: number,
): RollbackOutcome {
  return { ok: false, reason, notices: [notice("rollback_failed", "error", activeTurn)] };
}

/**
 * Edita la entrada del turno k (k ≥ 1): rollback al save de k-1 y la entrada editada como turno k.
 * Las deps son las del orquestador completo (`TurnDeps`): la reejecución estiliza igual que un
 * turno normal (fix-edit-turn-parity, D1). `input` es el comando reejecutado y `originalInput` la
 * entrada del jugador registrada en el turno (por defecto, el comando).
 */
export async function editTurn(
  deps: TurnDeps,
  sessionId: string,
  k: number,
  input: string,
  old: LiveGame,
  opts: RestoreOptions,
  originalInput?: string,
): Promise<
  | {
      readonly ok: true;
      readonly live: LiveGame;
      readonly turn: TurnOutcome;
      readonly notices: readonly Notice[];
    }
  | Extract<RollbackOutcome, { ok: false }>
> {
  if (k < 1) return { ok: false, reason: "turn_zero", notices: [] };
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) return { ok: false, reason: "not_found", notices: [] };
  if (k > session.activeTurn) return { ok: false, reason: "no_such_turn", notices: [] };

  const rolled = await rollbackTo(deps, sessionId, k - 1, old, opts);
  if (!rolled.ok) return rolled;
  const turn = await runTurn(deps, sessionId, input, rolled.live, originalInput);
  return { ok: true, live: rolled.live, turn, notices: rolled.notices };
}

/** /deshacer: vuelve al save del turno anterior. En el turno 0 no hace nada. */
export async function undoLastTurn(
  deps: RollbackDeps,
  sessionId: string,
  old: LiveGame,
  opts: RestoreOptions,
): Promise<RollbackOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) return { ok: false, reason: "not_found", notices: [] };
  if (session.activeTurn <= 0) {
    return {
      ok: false,
      reason: "nothing_to_undo",
      notices: [notice("nothing_to_undo", "info", session.activeTurn)],
    };
  }
  return rollbackTo(deps, sessionId, session.activeTurn - 1, old, opts);
}
