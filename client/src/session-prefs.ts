/**
 * Preferencias de chat por partida en localStorage (chat-styling-progress-and-game-settings, D2).
 *
 * `playerLanguage` y `stylingEnabled` viven en el servidor por sessionId; `streaming` es una
 * preferencia solo del cliente, indexada por partida. Todo el acceso se envuelve en try/catch:
 * si el almacenamiento no está disponible o falla, se asume el valor por defecto (`false`) y
 * nunca se propaga la excepción.
 */

const KEY_PREFIX = "frotzia:session:";

function storageKey(sessionId: string): string {
  return `${KEY_PREFIX}${sessionId}:streaming`;
}

/** Streaming guardado para la partida; `false` si no hay preferencia o el almacenamiento falla. */
export function getSessionStreaming(sessionId: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(sessionId)) === "1";
  } catch {
    return false;
  }
}

/** Guarda el estado de streaming de la partida; si no se puede, lo ignora de forma segura. */
export function setSessionStreaming(sessionId: string, enabled: boolean): void {
  try {
    window.localStorage.setItem(storageKey(sessionId), enabled ? "1" : "0");
  } catch {
    // Almacenamiento no disponible: la preferencia simplemente no se persiste.
  }
}

/** Elimina la preferencia de streaming de la partida (p. ej. al borrarla); nunca lanza. */
export function removeSessionStreaming(sessionId: string): void {
  try {
    window.localStorage.removeItem(storageKey(sessionId));
  } catch {
    // Almacenamiento no disponible: no hay nada que limpiar.
  }
}
