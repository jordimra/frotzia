import type { SseEvent } from "./sse.js";
import { splitSseEvents } from "./sse.js";
import type {
  AdminSession,
  AdminStatus,
  AdminUser,
  EditOutcome,
  GameDetail,
  GameItem,
  IfdbGame,
  IfdbSearchResultsView,
  InputResult,
  IntroFinal,
  LlmTestCandidate,
  LlmTestOutcome,
  MeView as Me,
  SessionDetail,
  SessionSearchResult,
  SessionSummary,
  SettingsPatchPayload,
  SettingsView as MySettings,
} from "@frotzia/shared";

/**
 * El cliente consume los contratos compartidos (add-shared-api-contracts, D1): `api.ts` reexporta
 * los tipos bajo los nombres históricos, de modo que el grafo de importaciones y los tests no
 * cambian. Solo se usan tipos (`import type` / `export type`): no hay validación en runtime de
 * producción y el bundle del cliente no incluye `@frotzia/shared`.
 */
export type { MeView as Me } from "@frotzia/shared";
export type { SettingsView as MySettings } from "@frotzia/shared";
export type {
  AdminSession,
  AdminStatus,
  AdminUser,
  AlternativeOption,
  ClarifyResult,
  EditOutcome,
  EditResult,
  GameDetail,
  GameItem,
  IfdbDownloadOption,
  IfdbGame,
  IfdbSearchResult,
  InputResult,
  IntroFinal,
  LlmProviderKind,
  LlmTestCandidate,
  LlmTestOutcome,
  LlmTestReason,
  MetaResult,
  NoticeView,
  SessionDetail,
  SessionSearchResult,
  SessionStatus,
  SessionSummary,
  SettingsPatchPayload,
  TurnResult,
  TurnView,
} from "@frotzia/shared";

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
    request<IfdbSearchResultsView>("GET", `/ifdb/search?q=${encodeURIComponent(q)}`),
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
