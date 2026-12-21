/**
 * Preferencias de chat en localStorage (chat-styling-progress-and-game-settings, D2).
 *
 * `playerLanguage` y `stylingEnabled` viven en el servidor por sessionId; `streaming` es una
 * preferencia solo del cliente, indexada por partida. Además se recuerdan los ajustes con los que
 * se creó la última partida (clave global) para prellenar el diálogo de nueva partida.
 * Todo el acceso se envuelve en try/catch: si el almacenamiento no está disponible o falla, se
 * asume el valor por defecto y nunca se propaga la excepción.
 */

const KEY_PREFIX = "frotzia:session:";
const LAST_NEW_GAME_KEY = "frotzia:new-game-options";

/** Ajustes iniciales de una partida nueva, con la misma forma que NewGameOptions. */
export interface LastNewGameOptions {
  readonly playerLanguage: string;
  /** Idioma del juego (add-session-game-language); los guardados heredados sin el campo se leen como `auto`. */
  readonly gameLanguage: string;
  readonly stylingEnabled: boolean;
  /** Normalización conversacional (add-input-normalization); los guardados heredados sin el campo se leen como `true`. */
  readonly normalizationEnabled: boolean;
  readonly streaming: boolean;
}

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

function lastSeenKey(sessionId: string): string {
  return `${KEY_PREFIX}${sessionId}:lastSeen`;
}

/**
 * Epoch ms de la última visita del usuario a la partida (redesign-main-layout, D5); `0` si no hay
 * registro o el almacenamiento falla. Al comparar con `lastActivityAt` del listado produce el
 * punto de actividad no vista.
 */
export function getSessionLastSeen(sessionId: string): number {
  try {
    const raw = window.localStorage.getItem(lastSeenKey(sessionId));
    const parsed = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

/** Guarda la última visita a la partida; si no se puede, lo ignora de forma segura. */
export function setSessionLastSeen(sessionId: string, atMs: number): void {
  try {
    window.localStorage.setItem(lastSeenKey(sessionId), String(Math.floor(atMs)));
  } catch {
    // Almacenamiento no disponible: la visita simplemente no se registra.
  }
}

/**
 * Ajustes usados al crear la última partida; `null` si no hay preferencia guardada, los datos
 * son inválidos o el almacenamiento falla.
 */
export function getLastNewGameOptions(): LastNewGameOptions | null {
  try {
    const raw = window.localStorage.getItem(LAST_NEW_GAME_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const value = parsed as Record<string, unknown>;
    if (
      typeof value.playerLanguage !== "string" ||
      typeof value.stylingEnabled !== "boolean" ||
      typeof value.streaming !== "boolean"
    )
      return null;
    return {
      playerLanguage: value.playerLanguage,
      // Heredados sin el campo (grabados antes de add-session-game-language): `auto`.
      gameLanguage: typeof value.gameLanguage === "string" ? value.gameLanguage : "auto",
      stylingEnabled: value.stylingEnabled,
      // Heredados sin el campo (grabados antes de add-input-normalization): activada.
      normalizationEnabled:
        typeof value.normalizationEnabled === "boolean" ? value.normalizationEnabled : true,
      streaming: value.streaming,
    };
  } catch {
    return null;
  }
}

/** Guarda los ajustes con los que se creó una partida; si no se puede, lo ignora de forma segura. */
export function setLastNewGameOptions(options: LastNewGameOptions): void {
  try {
    window.localStorage.setItem(LAST_NEW_GAME_KEY, JSON.stringify(options));
  } catch {
    // Almacenamiento no disponible: los ajustes simplemente no se persisten.
  }
}
