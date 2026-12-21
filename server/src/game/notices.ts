/**
 * Avisos al usuario (D13). Cada respuesta de turno, rollback, reinicio, borrado o rehidratación
 * incluye notices[] con código, severidad y turno activo. El cliente traduce el código.
 */
export type NoticeCode =
  | "save_failed"
  | "persist_failed"
  | "turn_timeout"
  | "process_exited"
  | "turn_failed"
  | "resumed_from_turn"
  | "rollback_failed"
  | "restart_failed"
  | "delete_failed"
  | "nothing_to_undo"
  | "raw_output"
  | "game_language_detected"
  | "input_not_normalized"
  | "saved";

export type NoticeSeverity = "info" | "warning" | "error";

export interface Notice {
  readonly code: NoticeCode;
  readonly severity: NoticeSeverity;
  readonly activeTurn: number;
}

export function notice(code: NoticeCode, severity: NoticeSeverity, activeTurn: number): Notice {
  return { code, severity, activeTurn };
}
