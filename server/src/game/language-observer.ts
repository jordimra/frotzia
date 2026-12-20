import type { Repositories } from "../store/repositories.js";
import {
  updateGameLanguage,
  type DetectionThresholds,
  type GameLanguage,
} from "./game-language.js";

/** Tope del texto acumulado para detectar el idioma: basta para la detección y acota el documento. */
export const DETECTION_TEXT_CAP = 4_000;

/**
 * Acumula la salida cruda de un juego (introducción y turnos, también entre partidas) y reevalúa
 * su gameLanguage mientras esté pendiente con origen automático (game-catalog: detección y
 * reevaluación). Un juego confirmado o corregido a mano no se toca. Nunca lanza: un fallo de
 * detección no debe romper el turno. Devuelve si el código de idioma cambió (para que la ruta
 * pueda avisar al usuario de que el juego ya tiene idioma); los retornos tempranos y los fallos
 * dan `false`.
 */
export async function observeGameOutput(
  repos: Pick<Repositories, "games">,
  gameId: string,
  rawOutput: string,
  thresholds: DetectionThresholds,
): Promise<boolean> {
  try {
    const doc = await repos.games.findById(gameId);
    if (!doc) return false;
    if (doc.gameLanguage.source !== "auto" || doc.status === "confirmed") return false;

    const previous = doc.detectionText ?? "";
    const buffer =
      previous.length < DETECTION_TEXT_CAP
        ? (previous + rawOutput).slice(0, DETECTION_TEXT_CAP)
        : previous;
    const current: GameLanguage = {
      code: doc.gameLanguage.code,
      confidence: doc.gameLanguage.confidence,
      source: "auto",
      status: "pending",
    };
    const next = updateGameLanguage(current, buffer, thresholds);
    if (buffer === previous && next === current) return false;

    await repos.games.setDetection(gameId, {
      detectionText: buffer,
      gameLanguage: { code: next.code, confidence: next.confidence, source: next.source },
      status: next.status,
    });
    return next.code !== current.code;
  } catch {
    // Detección best-effort: el turno ya está persistido.
    return false;
  }
}
