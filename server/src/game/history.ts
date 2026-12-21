/**
 * Invariantes compartidos del historial de la partida (refactor-game-turn-reset): truncado de
 * turnos + saves e inserción del turno base 0 con su save. El avance versionado lo hace el
 * llamador con `playSessions.advanceVersion` (guarda optimista compartida).
 *
 * Ejemplo de uso (reinicio completo):
 *
 *   await runInTransaction(client, async (tx) => {
 *     await truncateHistory(repos, sessionId, -1, tx);
 *     await insertBaseTurn(repos, sessionId, { rawOutput, saveBytes, now }, tx);
 *     await repos.playSessions.advanceVersion(sessionId, version, { activeTurn: 0, lastActivityAt: now() }, tx);
 *   });
 *
 * Equivalencia del reset completo: `truncateHistory(-1)` borra con `> -1`, equivalente al
 * `deleteMany` anterior porque los números de turno y de save son siempre ≥ 0 (verificado por
 * repositories.integration y save-cycle.integration).
 */
import type { ClientSession } from "mongodb";
import type { Repositories } from "../store/repositories.js";

/** Trunca el historial: borra los turnos y los saves con número mayor que `afterNumber`. */
export async function truncateHistory(
  repos: Repositories,
  sessionId: string,
  afterNumber: number,
  tx: ClientSession,
): Promise<void> {
  await repos.turns.deleteAfter(sessionId, afterNumber, tx);
  await repos.saves.deleteAfter(sessionId, afterNumber, tx);
}

/**
 * Inserta el turno base 0 (sin entrada) con su save si hay bytes, y devuelve el id del save
 * (undefined en los juegos sin guardado). `now` se resuelve por escritura, con la misma
 * semántica de las llamadas inline anteriores.
 */
export async function insertBaseTurn(
  repos: Repositories,
  sessionId: string,
  p: { rawOutput: string; saveBytes: Uint8Array | null; now: () => Date },
  tx: ClientSession,
): Promise<string | undefined> {
  let saveId: string | undefined;
  if (p.saveBytes !== null) {
    saveId = await repos.saves.insert(
      { playSessionId: sessionId, turnNumber: 0, data: p.saveBytes, createdAt: p.now() },
      tx,
    );
  }
  await repos.turns.insert(
    {
      playSessionId: sessionId,
      number: 0,
      input: "",
      command: "",
      rawOutput: p.rawOutput,
      ...(saveId !== undefined ? { saveId } : {}),
      createdAt: p.now(),
    },
    tx,
  );
  return saveId;
}
