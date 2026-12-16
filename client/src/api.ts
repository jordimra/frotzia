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
}

export interface SessionSummary {
  readonly id: string;
  readonly gameId: string;
  readonly title: string;
  readonly activeTurn: number;
  readonly lastActivityAt: string;
  /** false si la partida terminó y no puede continuarse. */
  readonly continuable: boolean;
}

export interface TurnView {
  readonly number: number;
  readonly input: string;
  readonly rawOutput: string;
  readonly styledOutput: string | null;
  readonly fallbackReason: string | null;
}

export interface SessionDetail {
  readonly id: string;
  readonly gameId: string;
  readonly playerLanguage: string;
  readonly stylingEnabled: boolean;
  /** false si el juego no admite guardado: no hay edición ni rehidratación. */
  readonly savesSupported: boolean;
  /** true si la partida terminó y no admite más turnos. */
  readonly finished: boolean;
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

export interface ClarifyResult {
  readonly kind: "clarify";
  readonly alternatives: readonly string[];
}

export interface MetaResult {
  readonly kind: "meta";
  readonly command: string;
}

export type InputResult = TurnResult | ClarifyResult | MetaResult;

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
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? "http_error");
  return data as T;
}

export const api = {
  me: () => request<Me>("GET", "/me"),
  /** Métodos de inicio de sesión activos (pública). */
  authProviders: () => request<{ methods: string[] }>("GET", "/auth/providers"),
  /** Login de desarrollo: solo existe si el servidor tiene DEV_LOGIN=true. */
  devLogin: (name: string) => request<void>("POST", "/auth/dev/login", { name }),
  setUiLanguage: (uiLanguage: string) =>
    request<{ uiLanguage: string }>("PATCH", "/me/language", { uiLanguage }),
  logout: () => request<void>("POST", "/auth/logout"),
  listGames: () => request<{ games: GameItem[] }>("GET", "/games"),
  listSessions: () => request<{ sessions: SessionSummary[] }>("GET", "/sessions"),
  createSession: (gameId: string, playerLanguage: string) =>
    request<{ id: string; intro: TurnResult }>("POST", "/sessions", { gameId, playerLanguage }),
  getSession: (id: string) => request<SessionDetail>("GET", `/sessions/${encodeURIComponent(id)}`),
  deleteSession: (id: string) => request<void>("DELETE", `/sessions/${encodeURIComponent(id)}`),
  updateSettings: (id: string, settings: { playerLanguage?: string; stylingEnabled?: boolean }) =>
    request<unknown>("PATCH", `/sessions/${encodeURIComponent(id)}/settings`, settings),
  postTurn: (id: string, input: string, confirmed = false) =>
    request<InputResult>("POST", `/sessions/${encodeURIComponent(id)}/turns`, { input, confirmed }),
  editTurn: (id: string, turnNumber: number, input: string) =>
    request<{ turn: TurnResult; notices: readonly NoticeView[] }>(
      "POST",
      `/sessions/${encodeURIComponent(id)}/turns/${turnNumber}/edit`,
      { input },
    ),
};

export interface StreamHandlers {
  readonly onToken: (text: string) => void;
  readonly onFinal: (result: InputResult) => void;
  readonly onError: (code: string) => void;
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
): Promise<void> {
  const res = await fetch(`/sessions/${encodeURIComponent(id)}/turns`, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": csrfToken,
      accept: "text/event-stream",
    },
    body: JSON.stringify({ input, confirmed, stream: true }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    handlers.onError(data.error ?? "http_error");
    return;
  }
  if (!res.headers.get("content-type")?.includes("text/event-stream") || !res.body) {
    handlers.onFinal((await res.json()) as InputResult);
    return;
  }
  const reader = res.body.getReader();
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

function dispatch(events: readonly SseEvent[], handlers: StreamHandlers): void {
  for (const ev of events) {
    if (ev.event === "token") {
      const parsed = JSON.parse(ev.data) as { text: string };
      handlers.onToken(parsed.text);
    } else if (ev.event === "final" || ev.event === "turn") {
      if (ev.event === "final") handlers.onFinal(JSON.parse(ev.data) as InputResult);
    } else if (ev.event === "error") {
      const parsed = JSON.parse(ev.data) as { error?: string };
      handlers.onError(parsed.error ?? "error");
    }
  }
}
