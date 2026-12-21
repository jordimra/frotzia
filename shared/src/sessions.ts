/**
 * Contratos de las partidas y sus turnos (listado, detalle, búsqueda, creación, ajustes, archivo,
 * título, saves y entrada del usuario). Las formas cubren tanto las respuestas JSON como los
 * terminales `final` de los streams SSE de turno, edición e introducción.
 */
import { z } from "zod";

/** Aviso al usuario: el código lo traduce el cliente; la severidad matiza su presentación. */
export const noticeViewSchema = z.object({
  code: z.string(),
  severity: z.enum(["info", "warning", "error"]),
  activeTurn: z.number(),
});

export type NoticeView = z.infer<typeof noticeViewSchema>;

/** Turno de la conversación tal como se persiste (GET /sessions/:id). */
export const turnViewSchema = z.object({
  number: z.number(),
  input: z.string(),
  /** Comando enviado a dfrotz; puede diferir de `input` (normalización, traducción). */
  command: z.string(),
  rawOutput: z.string(),
  styledOutput: z.string().nullable(),
  fallbackReason: z.string().nullable(),
});

export type TurnView = z.infer<typeof turnViewSchema>;

/** Estado de la preparación de una partida. */
export const sessionStatusSchema = z.enum(["creating", "ready", "failed"]);

export type SessionStatus = z.infer<typeof sessionStatusSchema>;

/** Resumen de partida (listado del panel lateral, paginado). */
export const sessionSummarySchema = z.object({
  id: z.string(),
  gameId: z.string(),
  /** Título efectivo: el personalizado si existe, si no el del juego. */
  title: z.string(),
  activeTurn: z.number(),
  /** Marca de la última actividad, serializada como ISO 8601. */
  lastActivityAt: z.string(),
  /** true si la partida está fijada (subsección «Fijados» del panel lateral). */
  pinned: z.boolean(),
  /** true si la partida está archivada (add-session-archive). */
  archived: z.boolean(),
  /** false si la partida terminó y no puede continuarse. */
  continuable: z.boolean(),
  /** true si el juego de la partida está deshabilitado: solo lectura. */
  readOnly: z.boolean(),
  /** false si el juego no admite guardado: sin saves. */
  savesSupported: z.boolean(),
});

export type SessionSummary = z.infer<typeof sessionSummarySchema>;

/** Coincidencia de búsqueda global: partida con título efectivo y extracto. */
export const sessionSearchResultSchema = z.object({
  id: z.string(),
  gameId: z.string(),
  title: z.string(),
  /** Marca de la última actividad, serializada como ISO 8601. */
  lastActivityAt: z.string(),
  /** Extracto del primer turno coincidente; ausente si solo coincidió el título. */
  excerpt: z.string().optional(),
});

export type SessionSearchResult = z.infer<typeof sessionSearchResultSchema>;

/** Detalle de una partida (GET /sessions/:id): metadatos, ajustes efectivos y conversación. */
export const sessionDetailSchema = z.object({
  id: z.string(),
  gameId: z.string(),
  playerLanguage: z.string(),
  /** Idioma del juego de la partida: `auto` o código ISO 639-1. */
  gameLanguage: z.string(),
  /**
   * Idioma efectivo resuelto: el override de la partida si no es `auto` y, si no, el del juego;
   * `null` si todavía no se conoce.
   */
  effectiveGameLanguage: z.string().nullable(),
  stylingEnabled: z.boolean(),
  /** Normalización conversacional de la entrada (add-input-normalization). */
  normalizationEnabled: z.boolean(),
  /** false si el juego no admite guardado: no hay edición ni rehidratación. */
  savesSupported: z.boolean(),
  /** true si el juego de la partida está deshabilitado: solo lectura. */
  readOnly: z.boolean(),
  /** true si la partida terminó y no admite más turnos. */
  finished: z.boolean(),
  status: sessionStatusSchema,
  /** Código identificable del fallo de preparación cuando `status` es `failed`. */
  statusError: z.string().optional(),
  activeTurn: z.number(),
  turns: z.array(turnViewSchema).readonly(),
});

export type SessionDetail = z.infer<typeof sessionDetailSchema>;

/** Respuesta de creación de partida (POST /sessions): la preparación corre en segundo plano. */
export const sessionCreatedSchema = z.object({
  id: z.string(),
  gameId: z.string(),
  playerLanguage: z.string(),
  gameLanguage: z.string(),
  stylingEnabled: z.boolean(),
  normalizationEnabled: z.boolean(),
  savesSupported: z.boolean(),
});

export type SessionCreated = z.infer<typeof sessionCreatedSchema>;

/**
 * Resultado del parche de ajustes de la partida (PATCH /sessions/:id/settings): valor vigente de
 * cada campo tocado. Ausente si la partida desapareció entre la validación y la relectura.
 */
export const sessionSettingsPatchSchema = z.object({
  playerLanguage: z.string().optional(),
  gameLanguage: z.string().nullable().optional(),
  stylingEnabled: z.boolean().optional(),
  normalizationEnabled: z.boolean().optional(),
  pinned: z.boolean().optional(),
});

export type SessionSettingsPatch = z.infer<typeof sessionSettingsPatchSchema>;

/** Resultado de archivar o desarchivar la partida (add-session-archive). */
export const archivedResultSchema = z.object({ archived: z.boolean() });

export type ArchivedResult = z.infer<typeof archivedResultSchema>;

/** Resultado de cambiar el título personalizado de la partida (redesign-main-layout). */
export const titleResultSchema = z.object({ title: z.string() });

export type TitleResult = z.infer<typeof titleResultSchema>;

/** Resultado de importar un save externo (add-save-export-import). */
export const saveImportResultSchema = z.object({ restored: z.literal(true) });

export type SaveImportResult = z.infer<typeof saveImportResultSchema>;

/** Listado de partidas paginado (add-session-infinite-scroll). */
export const sessionsListViewSchema = z.object({
  sessions: z.array(sessionSummarySchema),
});

export type SessionsListView = z.infer<typeof sessionsListViewSchema>;

/** Resultados de la búsqueda global de partidas (add-global-search). */
export const sessionSearchResultsSchema = z.object({
  results: z.array(sessionSearchResultSchema),
});

export type SessionSearchResultsView = z.infer<typeof sessionSearchResultsSchema>;

/**
 * Resultado de turno exitoso: el turno reejecutado o nuevo con sus avisos. Es la forma que el
 * cliente recibe en el `final` del stream y en el JSON 200; un turno fallido llega como error HTTP
 * (`turnFailureSchema`), nunca como `InputResult`.
 */
export const turnResultSchema = z.object({
  kind: z.literal("turn"),
  ok: z.literal(true),
  turnNumber: z.number(),
  rawOutput: z.string(),
  styledOutput: z.string().nullable(),
  fallbackReason: z.string().nullable(),
  notices: z.array(noticeViewSchema).readonly(),
});

export type TurnResult = z.infer<typeof turnResultSchema>;

/**
 * Cuerpo de un turno fallido (HTTP no 2xx): código identificable `error` (el cliente lo expone como
 * `ApiError.code`) y `reason` con la misma causa. No llega al cliente como resultado de entrada.
 */
export const turnFailureSchema = z.object({
  kind: z.literal("turn"),
  ok: z.literal(false),
  error: z.string(),
  reason: z.string(),
  notices: z.array(noticeViewSchema).readonly(),
});

export type TurnFailure = z.infer<typeof turnFailureSchema>;

/**
 * Cuerpo de error con avisos pendientes: el 410 del endpoint de turnos cuando la partida terminó
 * y el fallo de una edición (HTTP no 2xx). El cliente solo lee `error` (lo expone como
 * `ApiError.code`); `message` es para pantalla.
 */
export const errorNoticesSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  notices: z.array(noticeViewSchema).readonly(),
});

export type ErrorNotices = z.infer<typeof errorNoticesSchema>;

/** Candidata de desambiguación: comando en el idioma del juego, texto en el del jugador. */
export const alternativeOptionSchema = z.object({
  command: z.string(),
  display: z.string(),
});

export type AlternativeOption = z.infer<typeof alternativeOptionSchema>;

/** Desambiguación de la entrada: la partida no cambió y el usuario elige entre las alternativas. */
export const clarifyResultSchema = z.object({
  kind: z.literal("clarify"),
  alternatives: z.array(alternativeOptionSchema).readonly(),
});

export type ClarifyResult = z.infer<typeof clarifyResultSchema>;

/**
 * Resultado de meta-comando (save, undo, restart). `intro` solo acompaña a `restart` (salida del
 * juego tras reiniciar). `notices` viaja en todas las respuestas vigentes del servidor.
 */
export const metaResultSchema = z.object({
  kind: z.literal("meta"),
  command: z.string(),
  notices: z.array(noticeViewSchema).readonly().optional(),
  /** Salida del juego tras el reinicio; solo acompaña a `restart`. */
  intro: z.string().nullable().optional(),
});

export type MetaResult = z.infer<typeof metaResultSchema>;

/** Resultado de la entrada del usuario: turno, desambiguación o meta-comando. */
export const inputResultSchema = z.union([turnResultSchema, clarifyResultSchema, metaResultSchema]);

export type InputResult = z.infer<typeof inputResultSchema>;

/**
 * Cuerpo completo del endpoint de turnos (union de las formas 2xx y de los fallos tipados). El
 * cliente solo consume las ramas de éxito (`InputResult`); las de fallo se convierten en
 * `ApiError`.
 */
export const turnBodySchema = z.union([
  turnResultSchema,
  clarifyResultSchema,
  metaResultSchema,
  turnFailureSchema,
  errorNoticesSchema,
]);

export type TurnBody = z.infer<typeof turnBodySchema>;

/**
 * Turno reejecutado dentro del resultado de edición: el TurnResult de éxito. El servidor lo emite
 * sin `kind` ni `notices` (estos viajan a nivel de EditResult, fix-edit-turn-parity); se aceptan
 * como opcionales para no romper formas superset ya existentes en los mocks del cliente (D5).
 */
export const editTurnSchema = turnResultSchema.partial({ kind: true, notices: true });

export type EditTurn = z.infer<typeof editTurnSchema>;

/** Resultado de la edición de un mensaje: el turno reejecutado y los avisos de la operación. */
export const editResultSchema = z.object({
  turn: editTurnSchema,
  notices: z.array(noticeViewSchema).readonly(),
});

export type EditResult = z.infer<typeof editResultSchema>;

/**
 * Resultado de una edición: el turno reejecutado o la desambiguación de la entrada (la partida no
 * cambió y el usuario elige entre las alternativas como entrada normal, fix-edit-input-translation).
 */
export const editOutcomeSchema = z.union([editResultSchema, clarifyResultSchema]);

export type EditOutcome = z.infer<typeof editOutcomeSchema>;

/**
 * Terminal `final` del stream de introducción: vista del turno 0. La vía en vivo incluye `notices`
 * (p. ej. idioma detectado en el turno 0, notify-detected-game-language) y no `command`; la vía que
 * lee de BD incluye `command` y no `notices`.
 */
export const introFinalSchema = z.object({
  number: z.number(),
  input: z.string(),
  command: z.string().optional(),
  rawOutput: z.string(),
  styledOutput: z.string().nullable(),
  fallbackReason: z.string().nullable(),
  notices: z.array(noticeViewSchema).readonly().optional(),
});

export type IntroFinal = z.infer<typeof introFinalSchema>;
