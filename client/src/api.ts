import type { SseEvent } from "./sse.js";
import { splitSseEvents } from "./sse.js";

export interface Me {
  readonly id: string;
  readonly provider: string;
  readonly name: string;
  readonly email: string;
  readonly uiLanguage: string;
  readonly isAdmin: boolean;
  readonly csrfToken: string;
}

export interface GameItem {
  readonly id: string;
  readonly title: string;
  /** false si el juego no admite guardado: se juega sin saves. */
  readonly savesSupported: boolean;
  /** Versión de la máquina Z de la cabecera. */
  readonly version: number;
  /** Release de la cabecera. */
  readonly release: number;
  /** Descripción del manifiesto (add-game-library, D6); ausente si no se declara. */
  readonly description?: string;
  /**
   * Entradas de introducción curadas en el manifiesto (admin-game-intro-inputs); ausentes si no
   * se declaran. Cada entrada es una línea enviada al juego tras la introducción ("" = Enter).
   */
  readonly introInputs?: readonly string[];
  /** Idioma del juego fijado en BD; null si todavía no se conoce (add-admin-panel: sección Partidas). */
  readonly gameLanguage: string | null;
  /** Estado de la detección/fijación del idioma del juego. */
  readonly languageStatus: string;
  /** Verbo de guardar vigente del juego (administrable desde el panel). */
  readonly saveVerb: string;
  /**
   * true si el juego está deshabilitado (disable-games-from-admin). Solo presente en el listado
   * de administración (`GET /admin/games`): el catálogo público lo oculta.
   */
  readonly disabled?: boolean;
}

export interface SessionSummary {
  readonly id: string;
  readonly gameId: string;
  /** Título efectivo (redesign-main-layout, D4): el personalizado si existe, si no el del juego. */
  readonly title: string;
  readonly activeTurn: number;
  readonly lastActivityAt: string;
  /** true si la partida está fijada (subsección «Fijados» del panel lateral). */
  readonly pinned: boolean;
  /** true si la partida está archivada (subsección «Partidas archivadas», add-session-archive D2). */
  readonly archived: boolean;
  /** false si la partida terminó y no puede continuarse. */
  readonly continuable: boolean;
  /** true si el juego de la partida está deshabilitado: solo lectura (disable-games-from-admin). */
  readonly readOnly: boolean;
  /** false si el juego no admite guardado (disable-games-from-admin, D4): sin saves. */
  readonly savesSupported: boolean;
}

/** Coincidencia de búsqueda global (add-global-search): partida con título efectivo y extracto. */
export interface SessionSearchResult {
  readonly id: string;
  readonly gameId: string;
  readonly title: string;
  readonly lastActivityAt: string;
  /** Extracto del primer turno coincidente; ausente si solo coincidió el título. */
  readonly excerpt?: string;
}

/** Detalle de un juego del catálogo (add-game-library, D2): cabecera Z-machine y manifiesto. */
export interface GameDetail {
  readonly id: string;
  readonly title: string;
  /** Versión de la máquina Z de la cabecera. */
  readonly version: number;
  /** Release de la cabecera. */
  readonly release: number;
  /** Descripción del manifiesto (add-game-library, D6); ausente si no se declara. */
  readonly description?: string;
  readonly savesSupported: boolean;
  readonly gameLanguage: string | null;
}

export interface TurnView {
  readonly number: number;
  readonly input: string;
  /** Comando enviado a dfrotz; puede diferir de `input` (normalización, traducción). */
  readonly command: string;
  readonly rawOutput: string;
  readonly styledOutput: string | null;
  readonly fallbackReason: string | null;
}

/** Estado de la preparación de una partida (fix-new-game-startup-and-header-title, D1). */
export type SessionStatus = "creating" | "ready" | "failed";

export interface SessionDetail {
  readonly id: string;
  readonly gameId: string;
  readonly playerLanguage: string;
  /** Idioma del juego de la partida: `auto` o código ISO 639-1 (add-session-game-language). */
  readonly gameLanguage: string;
  /**
   * Idioma efectivo resuelto (show-effective-game-language-on-auto): el override de la partida si
   * no es `auto` y, si no, el del juego; `null` si todavía no se conoce.
   */
  readonly effectiveGameLanguage: string | null;
  readonly stylingEnabled: boolean;
  /** Normalización conversacional de la entrada (add-input-normalization, D2). */
  readonly normalizationEnabled: boolean;
  /** false si el juego no admite guardado: no hay edición ni rehidratación. */
  readonly savesSupported: boolean;
  /** true si el juego de la partida está deshabilitado: solo lectura (disable-games-from-admin). */
  readonly readOnly: boolean;
  /** true si la partida terminó y no admite más turnos. */
  readonly finished: boolean;
  readonly status: SessionStatus;
  /** Código identificable del fallo de preparación cuando `status` es `failed`. */
  readonly statusError?: string;
  readonly activeTurn: number;
  readonly turns: readonly TurnView[];
}

export interface NoticeView {
  readonly code: string;
  readonly severity: "info" | "warning" | "error";
  readonly activeTurn: number;
}

export interface TurnResult {
  readonly kind: "turn";
  readonly ok: boolean;
  readonly turnNumber: number;
  readonly rawOutput: string;
  readonly styledOutput: string | null;
  readonly fallbackReason: string | null;
  readonly notices: readonly NoticeView[];
}

/** Candidata de desambiguación: comando en el idioma del juego, texto en el del jugador. */
export interface AlternativeOption {
  readonly command: string;
  readonly display: string;
}

export interface ClarifyResult {
  readonly kind: "clarify";
  readonly alternatives: readonly AlternativeOption[];
}

export interface MetaResult {
  readonly kind: "meta";
  readonly command: string;
}

export type InputResult = TurnResult | ClarifyResult | MetaResult;

/** Resultado de la edición de un mensaje: el turno reejecutado y los avisos de la operación. */
export interface EditResult {
  readonly turn: TurnResult;
  readonly notices: readonly NoticeView[];
}

/**
 * Resultado de una edición: el turno reejecutado o la desambiguación de la entrada (la partida
 * no cambió y el usuario elige entre las alternativas como entrada normal).
 * fix-edit-input-translation, D4.
 */
export type EditOutcome = EditResult | ClarifyResult;

/**
 * Terminal de la intro (`final` del stream): la vista del turno 0 con sus avisos
 * (notify-detected-game-language: la detección puede fijar el idioma en el turno 0).
 */
export interface IntroFinal {
  readonly number: number;
  readonly input: string;
  readonly rawOutput: string;
  readonly styledOutput: string | null;
  readonly fallbackReason: string | null;
  readonly notices: readonly NoticeView[];
}

/** Proveedor LLM disponible en el diálogo de ajustes. */
export type LlmProviderKind = "openai" | "ollama";

/** Vista de ajustes del usuario (GET/PATCH /me/settings). La clave nunca se expone: solo `hasApiKey`. */
export interface MySettings {
  readonly uiLanguage: string;
  readonly llm: {
    readonly provider: LlmProviderKind;
    readonly baseUrl: string | null;
    readonly model: string | null;
    readonly timeoutMs: number;
    readonly hasApiKey: boolean;
  };
  readonly thresholds: {
    readonly gameLangMinTextChars: number;
    readonly gameLangConfidence: number;
    readonly inputTranslationConfidence: number;
  };
  readonly quotas: {
    readonly requestsPerMinute: number;
    readonly dailyTokenBudget: number;
  };
}

/**
 * Parche de ajustes: por campo, valor = guardar override, `null` = eliminar el override
 * (vuelve al valor del despliegue), ausente = sin cambios.
 */
export interface SettingsPatchPayload {
  readonly uiLanguage?: string;
  readonly llm?: {
    readonly provider?: LlmProviderKind | null;
    readonly baseUrl?: string | null;
    readonly model?: string | null;
    readonly apiKey?: string | null;
    readonly timeoutMs?: number | null;
  };
  readonly thresholds?: {
    readonly gameLangMinTextChars?: number | null;
    readonly gameLangConfidence?: number | null;
    readonly inputTranslationConfidence?: number | null;
  };
  readonly quotas?: {
    readonly requestsPerMinute?: number | null;
    readonly dailyTokenBudget?: number | null;
  };
}

/** Candidatos de la prueba de conexión: valores sin guardar, todos opcionales. */
export interface LlmTestCandidate {
  readonly provider?: LlmProviderKind;
  readonly baseUrl?: string;
  readonly model?: string;
  readonly apiKey?: string;
  readonly timeoutMs?: number;
}

/** Usuario en el panel de administración: estado efectivo de administrador y su origen. */
export interface AdminUser {
  readonly id: string;
  readonly provider: string;
  readonly name: string | null;
  readonly email: string | null;
  /** true si es administrador por flag en BD o por la allowlist de configuración. */
  readonly isAdmin: boolean;
  /** true si la allowlist le concede admin: no se degrada por BD. */
  readonly allowlisted: boolean;
}

/**
 * Sesión activa en el panel de administración. `id` es el tokenHash (unidireccional: no permite
 * autenticarse). El modelo de sesión no guarda dispositivo ni IP.
 */
export interface AdminSession {
  readonly id: string;
  readonly userId: string;
  readonly provider: string | null;
  readonly userName: string | null;
  readonly userEmail: string | null;
  readonly expiresAt: string;
}

/** Estado del sistema (GET /admin/status): solo lectura, sin secretos. */
export interface AdminStatus {
  readonly users: number;
  readonly games: number;
  readonly playSessions: number;
  readonly turns: number;
  readonly saves: number;
  readonly version: string;
  readonly llmConfigured: boolean;
}

/** Resultado de búsqueda en IFDB (add-ifdb-download): juego del catálogo comunitario. */
export interface IfdbSearchResult {
  readonly tuid: string;
  readonly title: string;
  readonly author: string;
  readonly devsys: string;
  /** Año de publicación; null si IFDB no lo declara (enrich-ifdb-data). */
  readonly year: string | null;
  /** Valoración en estrellas (0–5, enteros o medios); null sin valoraciones. */
  readonly rating: number | null;
}

/** Opción de descarga de una ficha de IFDB; `downloadable` lo decide la política del servidor. */
export interface IfdbDownloadOption {
  readonly title: string | null;
  readonly format: string | null;
  /** URL del fichero: se muestra como referencia externa cuando no es descargable. */
  readonly url: string;
  readonly downloadable: boolean;
}

/** Ficha de un juego de IFDB con sus opciones de descarga (proxy del servidor). */
export interface IfdbGame {
  readonly tuid: string;
  readonly title: string;
  readonly author: string;
  readonly format: string | null;
  /** Descripción bibliográfica; solo existe si IFDB la declara (admin-game-curation). */
  readonly description?: string | undefined;
  /** Serie, año de primera publicación, género e idioma; null si IFDB no los declara. */
  readonly series: string | null;
  readonly firstPublished: string | null;
  readonly genre: string | null;
  readonly language: string | null;
  /** Etiquetas del listado; vacía si no hay ninguna. */
  readonly tags: readonly string[];
  /** URL de la portada; null si el juego no tiene portada. */
  readonly coverArtUrl: string | null;
  /** Valoración en estrellas (0–5, enteros o medios); null sin valoraciones. */
  readonly rating: number | null;
  /** Número total de valoraciones; 0 si ninguna. */
  readonly ratingCount: number;
  readonly downloads: readonly IfdbDownloadOption[];
}

export type LlmTestReason =
  "not_configured" | "unreachable" | "timeout" | "http_error" | "invalid_response";

/**
 * Resultado de la prueba de conexión: éxito o fallo tipificado (sin secretos). `status` sólo
 * acompaña a `http_error` (D3 del cambio distinguish-llm-test-failures).
 */
export type LlmTestOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: Exclude<LlmTestReason, "http_error"> }
  | { readonly ok: false; readonly reason: "http_error"; readonly status: number };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

let csrfToken = "";

export function setCsrfToken(token: string): void {
  csrfToken = token;
}

/**
 * Extrae el error de una respuesta no OK: el campo `error` del cuerpo JSON, o el genérico
 * `http_error` si el cuerpo no es legible. Compartido por `request()`, los saves y los streams.
 */
async function readApiError(res: Response): Promise<ApiError> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return new ApiError(res.status, data.error ?? "http_error");
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET") headers["x-csrf-token"] = csrfToken;
  const res = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  if (!res.ok) throw await readApiError(res);
  return (await res.json().catch(() => ({}))) as T;
}

export const api = {
  me: () => request<Me>("GET", "/me"),
  /** Métodos de inicio de sesión activos (pública). */
  authProviders: () => request<{ methods: string[] }>("GET", "/auth/providers"),
  /** Login de desarrollo: solo existe si el servidor tiene DEV_LOGIN=true. */
  devLogin: (name: string) => request<void>("POST", "/auth/dev/login", { name }),
  setUiLanguage: (uiLanguage: string) =>
    request<{ uiLanguage: string }>("PATCH", "/me/language", { uiLanguage }),
  /** Ajustes efectivos del usuario (defaults del despliegue + sus overrides). */
  getMySettings: () => request<MySettings>("GET", "/me/settings"),
  updateMySettings: (payload: SettingsPatchPayload) =>
    request<MySettings>("PATCH", "/me/settings", payload),
  /**
   * Prueba de conexión LLM con candidatos sin guardar (fusionados sobre lo guardado). El cuerpo
   * envuelve los candidatos en el grupo `llm`, con la misma forma que el PATCH /me/settings.
   */
  testLlmConnection: (candidate?: LlmTestCandidate) =>
    request<LlmTestOutcome>(
      "POST",
      "/me/settings/llm/test",
      candidate !== undefined ? { llm: candidate } : {},
    ),
  logout: () => request<void>("POST", "/auth/logout"),
  listGames: () => request<{ games: GameItem[] }>("GET", "/games"),
  /** Listado de administración (disable-games-from-admin, D2): incluye deshabilitados con su flag. */
  listAdminGames: () => request<{ games: GameItem[] }>("GET", "/admin/games"),
  /** Detalle de un juego del catálogo (add-game-library, D2). */
  getGame: (gameId: string) => request<GameDetail>("GET", `/games/${encodeURIComponent(gameId)}`),
  /** Búsqueda de juegos en IFDB (add-ifdb-download): el servidor consulta la API pública. */
  searchIfdb: (q: string) =>
    request<{ results: IfdbSearchResult[] }>("GET", `/ifdb/search?q=${encodeURIComponent(q)}`),
  /** Ficha de un juego de IFDB con sus opciones de descarga. */
  getIfdbGame: (tuid: string) =>
    request<IfdbGame>("GET", `/ifdb/games/${encodeURIComponent(tuid)}`),
  /**
   * Descarga un juego de IFDB: `link` es el índice de la opción dentro de la ficha. El servidor
   * valida la política y devuelve el juego importado al catálogo.
   */
  downloadIfdbGame: (tuid: string, link: number) =>
    request<{ gameId: string; title: string }>("POST", "/ifdb/download", { tuid, link }),
  /**
   * Listado de partidas paginado (add-session-infinite-scroll, D1): sin parámetros el servidor
   * aplica el defecto (50) desde el primero.
   */
  listSessions: (page?: { limit?: number; offset?: number }) =>
    request<{ sessions: SessionSummary[] }>(
      "GET",
      `/sessions?limit=${page?.limit ?? 50}&offset=${page?.offset ?? 0}`,
    ),
  /** Búsqueda global de partidas por título o conversación (add-global-search, D2). */
  searchSessions: (q: string) =>
    request<{ results: SessionSearchResult[] }>(
      "GET",
      `/sessions/search?q=${encodeURIComponent(q)}`,
    ),
  /** Crea la partida: responde de inmediato; la preparación ocurre en segundo plano (D1). */
  createSession: (
    gameId: string,
    playerLanguage: string,
    gameLanguage: string,
    normalizationEnabled: boolean,
  ) =>
    request<{ id: string }>("POST", "/sessions", {
      gameId,
      playerLanguage,
      gameLanguage,
      normalizationEnabled,
    }),
  getSession: (id: string) => request<SessionDetail>("GET", `/sessions/${encodeURIComponent(id)}`),
  deleteSession: (id: string) => request<void>("DELETE", `/sessions/${encodeURIComponent(id)}`),
  updateSettings: (
    id: string,
    settings: {
      playerLanguage?: string;
      gameLanguage?: string;
      stylingEnabled?: boolean;
      normalizationEnabled?: boolean;
      pinned?: boolean;
    },
  ) => request<unknown>("PATCH", `/sessions/${encodeURIComponent(id)}/settings`, settings),
  /** Archiva o desarchiva la partida (add-session-archive, D1). */
  setSessionArchived: (id: string, archived: boolean) =>
    request<{ archived: boolean }>("PATCH", `/sessions/${encodeURIComponent(id)}/archive`, {
      archived,
    }),
  /** Cambia el título personalizado de la partida (redesign-main-layout, D4). */
  renameSession: (id: string, title: string) =>
    request<{ title: string }>("PATCH", `/sessions/${encodeURIComponent(id)}/title`, { title }),
  /**
   * Descarga el último save de la partida (add-save-export-import, D1): bytes crudos y el nombre
   * de fichero derivado de la Cabecera Content-Disposition.
   */
  exportSessionSave: async (
    id: string,
  ): Promise<{ bytes: Uint8Array<ArrayBuffer>; filename: string }> => {
    const res = await fetch(`/sessions/${encodeURIComponent(id)}/save`, {
      credentials: "same-origin",
    });
    if (!res.ok) throw await readApiError(res);
    const disposition = res.headers.get("content-disposition") ?? "";
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return {
      bytes: new Uint8Array(await res.arrayBuffer()),
      filename: match?.[1] ?? `${id}.qzl`,
    };
  },
  /**
   * Sube un save externo para la partida (add-save-export-import, D2): cuerpo crudo
   * application/octet-stream con las cabeceras de mutación habituales. Un save inválido de la
   * historia responde 400 con `invalid_save` y la partida no se modifica.
   */
  importSessionSave: async (id: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> => {
    const res = await fetch(`/sessions/${encodeURIComponent(id)}/save`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/octet-stream", "x-csrf-token": csrfToken },
      body: bytes,
    });
    if (!res.ok) throw await readApiError(res);
  },
  /** `resolved`: la entrada ya es un comando en el idioma del juego (elección de alternativa). */
  postTurn: (id: string, input: string, confirmed = false, resolved = false) =>
    request<InputResult>("POST", `/sessions/${encodeURIComponent(id)}/turns`, {
      input,
      confirmed,
      resolved,
    }),
  editTurn: (id: string, turnNumber: number, input: string) =>
    request<EditOutcome>("POST", `/sessions/${encodeURIComponent(id)}/turns/${turnNumber}/edit`, {
      input,
    }),
  /** Panel de administración (add-admin-panel): todos exigen rol de administrador. */
  listAdminUsers: () => request<{ users: AdminUser[] }>("GET", "/admin/users"),
  setUserAdmin: (id: string, isAdmin: boolean) =>
    request<AdminUser>("PATCH", `/admin/users/${encodeURIComponent(id)}/admin`, { isAdmin }),
  listAdminSessions: () => request<{ sessions: AdminSession[] }>("GET", "/admin/sessions"),
  revokeAdminSession: (id: string) =>
    request<void>("DELETE", `/admin/sessions/${encodeURIComponent(id)}`),
  revokeUserSessions: (userId: string) =>
    request<{ revoked: number }>("DELETE", `/admin/users/${encodeURIComponent(userId)}/sessions`),
  adminStatus: () => request<AdminStatus>("GET", "/admin/status"),
  /** Fija el gameLanguage manual y/o el saveVerb de un juego (endpoint vigente de game-routes). */
  updateGameAdmin: (gameId: string, patch: { gameLanguage?: string; saveVerb?: string }) =>
    request<{
      gameId: string;
      gameLanguage: { code: string | null; confidence: number; source: string };
      saveVerb: string;
    }>("PATCH", `/admin/games/${encodeURIComponent(gameId)}/language`, patch),
  /**
   * Fija la descripción de un juego en el manifiesto (admin-game-curation); `null` en la
   * respuesta significa que se quitó la declaración.
   */
  updateGameDescription: (gameId: string, description: string) =>
    request<{ gameId: string; description: string | null }>(
      "PATCH",
      `/admin/games/${encodeURIComponent(gameId)}/description`,
      { description },
    ),
  /**
   * Fija las entradas de introducción de un juego en el manifiesto (admin-game-intro-inputs);
   * `null` en la respuesta significa que se quitaron las declaraciones. Las entradas se envían
   * tal cual (sin recortar): cada una es una pulsación y la cadena vacía es Enter.
   */
  updateGameIntroInputs: (gameId: string, introInputs: readonly string[]) =>
    request<{ gameId: string; introInputs: readonly string[] | null }>(
      "PATCH",
      `/admin/games/${encodeURIComponent(gameId)}/intro-inputs`,
      { introInputs },
    ),
  /**
   * Deshabilita o habilita un juego (disable-games-from-admin, D1): el flag persiste en el
   * documento y el juego deshabilitado se oculta del catálogo público.
   */
  setGameDisabled: (gameId: string, disabled: boolean) =>
    request<{ gameId: string; disabled: boolean }>(
      "PATCH",
      `/admin/games/${encodeURIComponent(gameId)}/disabled`,
      { disabled },
    ),
};

/** Handlers de un stream SSE: el payload de `final` depende del endpoint. */
export interface FinalHandlers<T> {
  readonly onToken: (text: string) => void;
  readonly onFinal: (result: T) => void;
  readonly onError: (status: number, code: string) => void;
}

export type StreamHandlers = FinalHandlers<InputResult>;

/** Stream de edición: su `final` lleva `{ turn, notices }` o la desambiguación (fix-edit-turn-parity, D2). */
export type EditStreamHandlers = FinalHandlers<EditOutcome>;

/** Opciones del núcleo común de streams: cuerpo JSON, handlers y tratamiento de la respuesta no SSE. */
interface StreamRequestOptions<T> {
  /** Cuerpo JSON del POST; ausente implica GET sin cabeceras de mutación. */
  readonly body?: unknown;
  readonly handlers: FinalHandlers<T>;
  /** Qué hacer cuando la respuesta no es SSE (JSON como `final`, o error directo). */
  readonly parseFallback: (res: Response) => void | Promise<void>;
}

/**
 * Núcleo común de los tres streams SSE: POST con cuerpo JSON y cabeceras de mutación (o GET sin
 * cuerpo), rama `!res.ok` vía `readApiError` → `onError`, respuesta no SSE delegada en
 * `parseFallback` y cuerpo SSE a `pumpSse`.
 */
async function streamRequest<T>(path: string, options: StreamRequestOptions<T>): Promise<void> {
  const { body, handlers, parseFallback } = options;
  const headers: Record<string, string> = { accept: "text/event-stream" };
  if (body !== undefined) {
    headers["content-type"] = "application/json";
    headers["x-csrf-token"] = csrfToken;
  }
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const error = await readApiError(res);
    handlers.onError(error.status, error.code);
    return;
  }
  if (!res.headers.get("content-type")?.includes("text/event-stream") || !res.body) {
    await parseFallback(res);
    return;
  }
  await pumpSse(res, handlers);
}

/**
 * Envía una entrada con `stream: true` y entrega los eventos SSE según llegan.
 * Si el servidor responde JSON (p. ej. un meta-comando o un error antes de streaming),
 * entrega el resultado como `final`.
 */
export async function streamTurn(
  id: string,
  input: string,
  handlers: StreamHandlers,
  confirmed = false,
  resolved = false,
): Promise<void> {
  await streamRequest(`/sessions/${encodeURIComponent(id)}/turns`, {
    body: { input, confirmed, resolved, stream: true },
    handlers,
    parseFallback: async (res) => {
      handlers.onFinal((await res.json()) as InputResult);
    },
  });
}

/**
 * Envía una edición con `stream: true` y entrega los eventos SSE según llegan. Si el servidor
 * responde JSON (errores previos al streaming, p. ej. un turno no editable), entrega el
 * resultado como `final`.
 */
export async function streamEdit(
  id: string,
  turnNumber: number,
  input: string,
  handlers: EditStreamHandlers,
): Promise<void> {
  await streamRequest(`/sessions/${encodeURIComponent(id)}/turns/${turnNumber}/edit`, {
    body: { input, stream: true },
    handlers,
    parseFallback: async (res) => {
      handlers.onFinal((await res.json()) as EditOutcome);
    },
  });
}

/**
 * Se suscribe al stream de introducción de la partida (GET /sessions/:id/intro). Con `stream`
 * activo recibe los tokens de la estilización del turno 0; el terminal (`final` o `error`) llega
 * siempre, también si la preparación terminó antes de suscribirse (el servidor replayea el buffer).
 */
export async function streamIntro(
  id: string,
  stream: boolean,
  handlers: FinalHandlers<IntroFinal>,
): Promise<void> {
  await streamRequest(`/sessions/${encodeURIComponent(id)}/intro?stream=${stream ? "1" : "0"}`, {
    handlers,
    // La introducción solo tiene sentido como stream: una respuesta JSON ajena se reporta como
    // error de servidor (a diferencia de turn/edit, cuyo JSON ajeno es un `final` válido).
    parseFallback: async () => {
      handlers.onError(500, "http_error");
    },
  });
}

/** Consume el cuerpo SSE hasta el final y despacha los eventos. */
async function pumpSse<T>(res: Response, handlers: FinalHandlers<T>): Promise<void> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = splitSseEvents(buffer);
    buffer = parsed.rest;
    dispatch(parsed.events, handlers);
  }
  buffer += decoder.decode();
  dispatch(splitSseEvents(buffer + "\n\n").events, handlers);
}

function dispatch<T>(events: readonly SseEvent[], handlers: FinalHandlers<T>): void {
  for (const ev of events) {
    if (ev.event === "token") {
      const parsed = JSON.parse(ev.data) as { text: string };
      handlers.onToken(parsed.text);
    } else if (ev.event === "final" || ev.event === "turn") {
      if (ev.event === "final") handlers.onFinal(JSON.parse(ev.data) as T);
    } else if (ev.event === "error") {
      const parsed = JSON.parse(ev.data) as { status?: number; error?: string };
      handlers.onError(parsed.status ?? 500, parsed.error ?? "error");
    }
  }
}
