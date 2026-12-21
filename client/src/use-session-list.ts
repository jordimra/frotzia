/**
 * Listado de partidas (decompose-app-component): estado y paginación del panel (add-session-
 * infinite-scroll), guardas con refs, fusión de páginas y los disparadores de carga (sesión
 * autenticada y foco de ventana).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type GameItem, type Me, type SessionSummary } from "./api.js";
import type { Dict } from "./i18n.js";
import { setSessionLastSeen } from "./session-prefs.js";

/** Partidas por página del listado (add-session-infinite-scroll, D1; el servidor clampa a 1–100). */
const SESSIONS_PAGE_SIZE = 50;

/**
 * Fusiona una página del listado con lo ya cargado (add-session-infinite-scroll, D4): actualiza
 * las existentes por id, añade las nuevas y conserva el resto de páginas sin reiniciar el scroll.
 */
function mergeSessionsPage(
  prev: readonly SessionSummary[],
  page: readonly SessionSummary[],
): SessionSummary[] {
  const byId = new Map(page.map((s) => [s.id, s]));
  const known = new Set(prev.map((s) => s.id));
  return [...prev.map((s) => byId.get(s.id) ?? s), ...page.filter((s) => !known.has(s.id))];
}

export interface UseSessionListParams {
  /** undefined: cargando; null: sin sesión. El listado solo se carga con sesión. */
  readonly me: Me | null | undefined;
  readonly dict: Dict;
  /** Id de la conversación abierta (null en vista de lista): se marca visitada al refrescar. */
  readonly openSessionId: string | null;
  readonly onError: (message: string) => void;
}

export interface SessionList {
  readonly sessions: readonly SessionSummary[];
  readonly games: readonly GameItem[];
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly loadList: () => Promise<void>;
  readonly loadMoreSessions: () => Promise<void>;
  /** Retira una partida del acumulado local y ajusta el offset (borrado, sin re-fetch). */
  readonly forgetSession: (id: string) => void;
}

export function useSessionList({
  me,
  dict,
  openSessionId,
  onError,
}: UseSessionListParams): SessionList {
  const [sessions, setSessions] = useState<readonly SessionSummary[]>([]);
  const [games, setGames] = useState<readonly GameItem[]>([]);
  /** ¿Quedan páginas por cargar? Una página completa implica más (add-session-infinite-scroll, D3). */
  const [hasMoreSessions, setHasMoreSessions] = useState(false);
  /** Espejo de hasMoreSessions para que loadMoreSessions no cambie de identidad en cada página. */
  const hasMoreRef = useRef(false);
  /** Página siguiente en vuelo: el indicador «Cargando más...» la acompaña (D2). */
  const [loadingMoreSessions, setLoadingMoreSessions] = useState(false);
  /** Total de partidas solicitadas hasta ahora: sirve de offset de la página siguiente. */
  const loadedSessionsRef = useRef(0);
  /** Guarda de una petición «cargar más» a la vez (D2); se libera también en el fallo (D3). */
  const loadMoreGuardRef = useRef(false);

  /** Actualiza el estado y el espejo de «quedan páginas» a la vez. */
  const setHasMore = useCallback((value: boolean): void => {
    hasMoreRef.current = value;
    setHasMoreSessions(value);
  }, []);

  /**
   * Espejo de `openSessionId` para `loadList` (identidad estable): al refrescarse el listado se
   * marca la partida abierta como visitada, de modo que la actividad recibida estando dentro de la
   * conversación cuenta como leída y no deja punto azul al salir (polish-conversation-ui).
   */
  const openSessionIdRef = useRef(openSessionId);
  useEffect(() => {
    openSessionIdRef.current = openSessionId;
  });

  const loadList = useCallback(async (): Promise<void> => {
    // El refresco pide la primera página y la fusiona con el acumulado (D4): no reinicia el
    // scroll ni pierde las páginas ya cargadas.
    const [s, g] = await Promise.all([
      api.listSessions({ limit: SESSIONS_PAGE_SIZE, offset: 0 }),
      api.listGames(),
    ]);
    loadedSessionsRef.current = Math.max(loadedSessionsRef.current, s.sessions.length);
    // La actividad de la partida abierta se marca como vista antes de publicar el listado:
    // el render siguiente ya la tiene leída (polish-conversation-ui).
    const open = openSessionIdRef.current;
    if (open !== null) setSessionLastSeen(open, Date.now());
    setSessions((prev) => mergeSessionsPage(prev, s.sessions));
    setHasMore(s.sessions.length === SESSIONS_PAGE_SIZE);
    setGames(g.games);
  }, [setHasMore]);

  /**
   * Carga la página siguiente del listado cuando el centinela intersecta (D2). Si la petición
   * falla se informa con el error genérico y el centinela lo reintenta en la siguiente
   * intersección (D3).
   */
  const loadMoreSessions = useCallback(async (): Promise<void> => {
    if (loadMoreGuardRef.current || !hasMoreRef.current) return;
    loadMoreGuardRef.current = true;
    setLoadingMoreSessions(true);
    try {
      const page = await api.listSessions({
        limit: SESSIONS_PAGE_SIZE,
        offset: loadedSessionsRef.current,
      });
      loadedSessionsRef.current += page.sessions.length;
      setSessions((prev) => {
        const known = new Set(prev.map((s) => s.id));
        return [...prev, ...page.sessions.filter((s) => !known.has(s.id))];
      });
      setHasMore(page.sessions.length === SESSIONS_PAGE_SIZE);
    } catch {
      onError(dict.errorGeneric);
    } finally {
      loadMoreGuardRef.current = false;
      setLoadingMoreSessions(false);
    }
  }, [dict, onError, setHasMore]);

  /**
   * Retira una partida del acumulado sin re-fetch (borrado) y ajusta el offset de paginación:
   * la borrada se quita del acumulado de inmediato porque el refresco solo pide la primera
   * página y una partida de una página posterior no volvería a él (add-session-infinite-scroll, D4).
   */
  const forgetSession = useCallback((id: string): void => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    loadedSessionsRef.current = Math.max(0, loadedSessionsRef.current - 1);
  }, []);

  // Con sesión se carga el listado; el fallo se informa con el error genérico del idioma vigente.
  useEffect(() => {
    if (me) loadList().catch(() => onError(dict.errorGeneric));
  }, [me, loadList, dict, onError]);

  // Al recuperar el foco de la ventana se refresca el listado: la puntualidad del punto de
  // actividad no vista depende de estos refrescos (redesign-main-layout, D5).
  useEffect(() => {
    if (!me) return;
    const onFocus = (): void => {
      void loadList().catch(() => undefined);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [me, loadList]);

  return {
    sessions,
    games,
    hasMore: hasMoreSessions,
    loadingMore: loadingMoreSessions,
    loadList,
    loadMoreSessions,
    forgetSession,
  };
}
