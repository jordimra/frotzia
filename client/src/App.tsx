import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  api,
  ApiError,
  setCsrfToken,
  type GameItem,
  type Me,
  type MySettings,
  type SessionSummary,
} from "./api.js";
import { Conversation, messageFor } from "./components/Conversation.js";
import { AdminDialog } from "./components/AdminDialog.js";
import { ConfirmDialog } from "./components/ConfirmDialog.js";
import { GameList } from "./components/GameList.js";
import { Login } from "./components/Login.js";
import { NewGameDialog, type NewGameOptions } from "./components/NewGameDialog.js";
import { LibraryDialog } from "./components/LibraryDialog.js";
import { SearchDialog } from "./components/SearchDialog.js";
import { MenuPopover } from "./components/MenuPopover.js";
import { SettingsDialog } from "./components/SettingsDialog.js";
import {
  removeSessionStreaming,
  setLastNewGameOptions,
  setSessionLastSeen,
  setSessionStreaming,
} from "./session-prefs.js";
import { dictFor, type Dict } from "./i18n.js";
import { APP_VERSION, BUILD_ID } from "./build-info.js";
import frotziaLogo from "./assets/frotzia.svg";

type View = { readonly kind: "list" } | { readonly kind: "conversation"; readonly id: string };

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

/** Códigos que el servidor devuelve en ?authError= tras un fallo del login (add-local-dev-onboarding). */
function authErrorText(code: string | null, dict: Dict): string | null {
  switch (code) {
    case "invalid_state":
      return dict.authErrorInvalidState;
    case "provider_error":
      return dict.authErrorProviderError;
    case "provider_disabled":
      return dict.authErrorProviderDisabled;
    default:
      return null;
  }
}

/**
 * Nombre del fichero exportado de una partida: `<título>_<yyyyMMdd_hhmmss>.qzl` — el título como
 * prefijo y la última actividad (marca de tiempo local) como sufijo. El título se sanea de los
 * caracteres no válidos en nombres de fichero; si queda vacío, se conserva el nombre del servidor.
 */
function exportFilename(session: SessionSummary | undefined, serverName: string): string {
  // Sanea el título: fuera los caracteres prohibidos en nombres de fichero y los saltos de
  // línea/tabulaciones (colapsados a un espacio); el trim descarta los espacios sobrantes.
  const title = (session?.title ?? "")
    .replaceAll(/[\\/:*?"<>|\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const ext = serverName.slice(serverName.lastIndexOf("."));
  if (!title || session === undefined) return serverName;
  const d = new Date(session.lastActivityAt);
  const pad = (n: number): string => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `${title}_${stamp}${ext}`;
}

/** Lee ?authError= una sola vez y lo retira de la URL para que no vuelva a mostrarse al recargar. */
function takeAuthErrorFromUrl(): string | null {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("authError");
  if (code !== null) {
    url.searchParams.delete("authError");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  return code;
}

/** Icono de panel lateral (mostrar/ocultar). */
function PanelIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}

/** Icono de nueva partida (suma; minisidebar del panel colapsado). */
function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** Icono de ajustes (engranaje). */
function GearIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

/** Icono de administración (escudo). */
function AdminIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

/** Icono de cierre de sesión (salida). */
function LogoutIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

/** Icono de búsqueda (lupa; acceso rápido del panel, activo desde add-global-search). */
function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  );
}

/** Icono de biblioteca (libro; acceso rápido deshabilitado, redesign-main-layout D7). */
function LibraryIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

/** Icono de usuario (avatar de la sección de usuario, redesign-main-layout D6). */
function UserIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

/** Nombre mostrado en la sección de usuario (patrón userLabel del panel admin, D6). */
function userLabel(me: Me): string {
  return me.name || me.email || me.provider;
}

export function App() {
  // undefined: cargando; null: sin sesión.
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [serverDown, setServerDown] = useState(false);
  const [loginMethods, setLoginMethods] = useState<readonly string[] | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: "list" });
  const [sessions, setSessions] = useState<readonly SessionSummary[]>([]);
  const [games, setGames] = useState<readonly GameItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** Título de la partida abierta; se muestra en la cabecera superior (fix-new-game-startup). */
  const [activeTitle, setActiveTitle] = useState<string | null>(null);
  /**
   * Panel lateral visible. En pantallas anchas (md, 768 px) empieza abierto y se puede ocultar;
   * en estrechas empieza cerrado y se muestra como superposición.
   */
  const [navOpen, setNavOpen] = useState(() => window.innerWidth >= 768);
  /** Diálogo de ajustes abierto (add-runtime-settings-dialog, D8). */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Diálogo de administración abierto (add-admin-panel); solo accesible para administradores. */
  const [adminOpen, setAdminOpen] = useState(false);
  /** Partida con turno en curso: su fila del panel muestra spinner (redesign-main-layout, D5). */
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Menú de la sección de usuario abierto (D6). */
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userBtnRef = useRef<HTMLButtonElement>(null);
  /** Ancla del menú de usuario en el minisidebar del panel colapsado (redesign-main-layout D6). */
  const railUserBtnRef = useRef<HTMLButtonElement>(null);
  /**
   * Si hay algún menú abierto (fila de partida o sección de usuario): Escape por capas
   * (add-keyboard-shortcuts, D2) se decide con estado visible en App, no con el DOM en el
   * momento del evento (que puede haberse actualizado ya al burbujear a window).
   */
  const rowMenuOpenRef = useRef(false);
  const userMenuOpenRef = useRef(false);
  useEffect(() => {
    userMenuOpenRef.current = userMenuOpen;
  }, [userMenuOpen]);
  // Al reabrir el panel el menú de usuario del riel (abierto con el panel colapsado) no debe
  // aparecer montado en el botón del panel: se cierra con la expansión.
  useEffect(() => {
    if (navOpen) setUserMenuOpen(false);
  }, [navOpen]);
  /** GameList informa de su menú de fila con este callback estable. */
  const handleRowMenuChange = useCallback((open: boolean): void => {
    rowMenuOpenRef.current = open;
  }, []);
  /**
   * Modal de búsqueda global abierto (move-search-to-modal): el campo, los filtros y los
   * resultados viven dentro de SearchDialog; aquí solo se conoce si está abierto.
   */
  const [searchOpen, setSearchOpen] = useState(false);
  /**
   * «Nueva partida» abierto desde el panel: sin preselección desde un resultado de búsqueda
   * (add-global-search, D4) o con el juego elegido en la biblioteca (add-game-library, D3).
   */
  const [newGameOpts, setNewGameOpts] = useState<{ initialGameId?: string } | null>(null);
  /** Diálogo de la biblioteca de juegos abierto (add-game-library). */
  const [libraryOpen, setLibraryOpen] = useState(false);
  /** Aviso informativo (no error) mostrado bajo la cabecera, p. ej. la restauración de un save. */
  const [info, setInfo] = useState<string | null>(null);
  /** Save externo elegido para importar: partida destino y bytes (add-save-export-import, D4). */
  const [pendingRestore, setPendingRestore] = useState<{
    id: string;
    bytes: Uint8Array<ArrayBuffer>;
  } | null>(null);
  /** Partida a la que pertenece el selector de fichero abierto para restaurar. */
  const restoreTargetRef = useRef<string | null>(null);
  /** Selector de fichero oculto del flujo de restauración (add-save-export-import, D4). */
  const restoreFileRef = useRef<HTMLInputElement>(null);
  /** Nonce de recarga de la conversación abierta: un import sustituye su historial y la recarga. */
  const [reloadNonce, setReloadNonce] = useState(0);

  const dict = dictFor(me?.uiLanguage ?? "en");

  /** Carga la sesión; sin sesión (401) pide los métodos de login; cualquier otro fallo es servidor caído. */
  const bootstrap = useCallback(async (): Promise<void> => {
    setServerDown(false);
    try {
      const m = await api.me();
      setCsrfToken(m.csrfToken);
      setMe(m);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setServerDown(true);
        return;
      }
      setMe(null);
      try {
        const res = await api.authProviders();
        setLoginMethods(res.methods);
      } catch {
        setServerDown(true);
      }
    }
  }, []);

  useEffect(() => {
    setAuthError(takeAuthErrorFromUrl());
    void bootstrap();
  }, [bootstrap]);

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
   * Espejo de `view` para `loadList` (identidad estable): al refrescarse el listado se marca la
   * partida abierta como visitada, de modo que la actividad recibida estando dentro de la
   * conversación cuenta como leída y no deja punto azul al salir (polish-conversation-ui).
   */
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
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
    const open = viewRef.current;
    if (open.kind === "conversation") setSessionLastSeen(open.id, Date.now());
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
      setError(dict.errorGeneric);
    } finally {
      loadMoreGuardRef.current = false;
      setLoadingMoreSessions(false);
    }
  }, [dict, setHasMore]);

  /** Callback estable para el centinela del panel (GameList lo recrea solo al cambiar). */
  const handleLoadMore = useCallback((): void => {
    void loadMoreSessions();
  }, [loadMoreSessions]);

  useEffect(() => {
    if (me) loadList().catch(() => setError(dictFor(me.uiLanguage).errorGeneric));
  }, [me, loadList]);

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

  // Atajos de teclado globales (add-keyboard-shortcuts, D1/D2): Ctrl/Cmd+K o «/» abren la
  // búsqueda y colocan el foco en su campo (autoFocus del modal); Escape cierra el campo de
  // búsqueda salvo que haya un menú abierto (los menús y los diálogos gestionan su propio
  // Escape). Los atajos se ignoran mientras se escribe en un campo de texto, salvo Escape.
  useEffect(() => {
    if (me === undefined || me === null) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        // Capa superior: con un menú abierto (fila o usuario) este gestiona su propio Escape.
        if (rowMenuOpenRef.current || userMenuOpenRef.current) return;
        setSearchOpen(false);
        return;
      }
      const target = e.target;
      const inTextField =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      // Diálogo o menú abierto: la capa superior gestiona las teclas; App no interfiere.
      if (inTextField || document.querySelector('[role="dialog"], [role="menu"]') !== null) return;
      const opensSearch =
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || e.key === "/";
      if (!opensSearch) return;
      e.preventDefault();
      setSearchOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [me, searchOpen]);

  if (me === undefined) {
    return serverDown ? (
      <Login
        methods={null}
        serverDown
        error={null}
        dict={dictFor("en")}
        onRetry={() => void bootstrap()}
        onDevLogin={() => undefined}
      />
    ) : (
      <p role="status">…</p>
    );
  }
  if (me === null) {
    return (
      <Login
        methods={loginMethods}
        serverDown={serverDown}
        error={authErrorText(authError, dictFor("en")) ?? loginError}
        dict={dictFor("en")}
        onRetry={() => void bootstrap()}
        onDevLogin={(name) => {
          setLoginError(null);
          api
            .devLogin(name)
            .then(() => bootstrap())
            .catch(() => setLoginError(dictFor("en").errorGeneric));
        }}
      />
    );
  }

  /**
   * Crea la partida con los ajustes iniciales del diálogo (D3): idioma y normalización en el cuerpo
   * de creación, estilización vía settings y streaming en localStorage. El POST responde de
   * inmediato y la preparación (intro y primer guardado) corre en segundo plano (D1): la
   * conversación se abre en cuanto existe la partida y ajustes/lista se refrescan sin bloquear la
   * apertura.
   */
  async function createGame(gameId: string, options: NewGameOptions): Promise<void> {
    let createdId: string;
    try {
      createdId = (
        await api.createSession(
          gameId,
          options.playerLanguage,
          options.gameLanguage,
          options.normalizationEnabled,
        )
      ).id;
    } catch (err) {
      setError(messageFor(dict, err));
      return;
    }
    setSessionStreaming(createdId, options.streaming);
    setLastNewGameOptions(options);
    // La partida creada se marca como visitada: su punto de no leído no aparece al abrirla (D5).
    setSessionLastSeen(createdId, Date.now());
    setActiveTitle(games.find((g) => g.id === gameId)?.title ?? gameId);
    setView({ kind: "conversation", id: createdId });
    void (async () => {
      let settingsSaved = true;
      try {
        await api.updateSettings(createdId, { stylingEnabled: options.stylingEnabled });
      } catch {
        settingsSaved = false;
      }
      try {
        await loadList();
      } catch {
        // La lista se refrescará en la próxima carga; la partida ya está abierta.
      }
      if (!settingsSaved) setError(dict.settingsNotSaved);
    })();
  }

  async function deleteGame(id: string): Promise<void> {
    try {
      await api.deleteSession(id);
      removeSessionStreaming(id);
      // La borrada se retira del acumulado de inmediato: el refresco solo pide la primera página
      // y una partida de una página posterior no volvería a él (add-session-infinite-scroll, D4).
      setSessions((prev) => prev.filter((s) => s.id !== id));
      loadedSessionsRef.current = Math.max(0, loadedSessionsRef.current - 1);
      // Si la borrada es la visualizada, se vuelve al estado vacío: la conversación no debe
      // quedar montada con un sessionId muerto (fix-delete-open-session-view).
      if (view.kind === "conversation" && view.id === id) {
        setView({ kind: "list" });
        setActiveTitle(null);
      }
      await loadList();
    } catch {
      setError(dict.errorGeneric);
    }
  }

  /** Guardado correcto del diálogo: refresca el idioma de la interfaz y cierra (D8). */
  function onSettingsSaved(settings: MySettings): void {
    setMe((m) => (m ? { ...m, uiLanguage: settings.uiLanguage } : m));
    setSettingsOpen(false);
  }

  /** Fija o desfija la partida y refresca el listado (redesign-main-layout, D3). */
  async function togglePin(id: string, pinned: boolean): Promise<void> {
    try {
      await api.updateSettings(id, { pinned });
      await loadList();
    } catch {
      setError(dict.errorGeneric);
    }
  }

  /**
   * Archiva o desarchiva la partida y refresca el listado (add-session-archive, D1/D2): el
   * refresco mueve la fila a su subsección y, si es la partida abierta, actualiza el modo de
   * solo lectura de la conversación (D3).
   */
  async function setArchived(id: string, archived: boolean): Promise<void> {
    try {
      await api.setSessionArchived(id, archived);
      await loadList();
    } catch {
      setError(dict.errorGeneric);
    }
  }

  /** Renombra la partida: si falla, la promesa se rechaza para que la fila conserve el título. */
  async function renameSession(id: string, title: string): Promise<void> {
    await api.renameSession(id, title);
    await loadList();
  }

  /** Descarga el último save de la partida como fichero (add-save-export-import, D4). */
  async function exportSave(id: string): Promise<void> {
    setInfo(null);
    try {
      const { bytes, filename } = await api.exportSessionSave(id);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = exportFilename(
        sessions.find((s) => s.id === id),
        filename,
      );
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError(dict.errorGeneric);
    }
  }

  /** Abre el selector de fichero del flujo de restauración para la partida indicada (D4). */
  function pickRestoreSave(id: string): void {
    restoreTargetRef.current = id;
    restoreFileRef.current?.click();
  }

  /** El fichero elegido pasa a la confirmación explícita; cancelar el selector no hace nada. */
  async function onRestoreFileChosen(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const target = restoreTargetRef.current;
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (target === null || file === undefined) return;
    setPendingRestore({ id: target, bytes: new Uint8Array(await file.arrayBuffer()) });
  }

  /**
   * Confirma la importación: el servidor reemplaza el historial por el save base y la partida
   * continúa desde él (D3). En éxito se avisa y, si es la partida abierta, se recarga la
   * conversación; un save inválido de la historia se comunica con `restoreSaveInvalid`.
   */
  async function confirmRestore(): Promise<void> {
    const pending = pendingRestore;
    setPendingRestore(null);
    if (pending === null) return;
    try {
      await api.importSessionSave(pending.id, pending.bytes);
      setInfo(dict.restoredNotice);
      await loadList();
      if (view.kind === "conversation" && view.id === pending.id) {
        setReloadNonce((n) => n + 1);
      }
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 400 ? dict.restoreSaveInvalid : dict.errorGeneric,
      );
    }
  }

  /** Abre una partida (panel lateral o búsqueda): la marca visitada y refresca el listado (D5). */
  function openSession(id: string, title?: string): void {
    setView({ kind: "conversation", id });
    setActiveTitle(title ?? sessions.find((s) => s.id === id)?.title ?? null);
    // Al visitar la partida se marca como vista: su punto de no leído desaparece (D5).
    setSessionLastSeen(id, Date.now());
    void loadList().catch(() => undefined);
    // En pantallas estrechas la superposición se cierra al elegir partida.
    if (window.innerWidth < 768) setNavOpen(false);
  }

  /** Abre la biblioteca (add-game-library, D9): en pantallas estrechas cierra el panel. */
  function openLibrary(): void {
    setLibraryOpen(true);
    if (window.innerWidth < 768) setNavOpen(false);
  }

  /** Estado ocupado de la conversación: marca la fila con spinner y refresca al terminar (D5). */
  function handleBusyChange(busy: boolean): void {
    const id = view.kind === "conversation" ? view.id : null;
    setBusyId(busy && id !== null ? id : null);
    if (!busy && id !== null) void loadList().catch(() => undefined);
  }

  async function logout(): Promise<void> {
    await api.logout();
    setMe(null);
    // El bootstrap no se vuelve a ejecutar, así que los métodos de login se piden aquí:
    // sin esto la pantalla de login se queda en «…» hasta una recarga completa (F5).
    try {
      const res = await api.authProviders();
      setLoginMethods(res.methods);
    } catch {
      setServerDown(true);
    }
  }

  /**
   * Contenido del menú de la sección de usuario (redesign-main-layout D6): se comparte entre el
   * botón del panel y el del minisidebar colapsado; `close` cierra el menú al elegir acción.
   */
  function userMenuItems(close: () => void): ReactNode {
    return (
      <>
        {/* `me` está garantizado no nulo en el render (los estados previos regresan antes), pero
            el closure no hereda el narrowing: se consulta de forma segura. */}
        {me?.isAdmin === true && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setAdminOpen(true);
              close();
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
          >
            <AdminIcon />
            {dict.admin}
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setSettingsOpen(true);
            close();
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
        >
          <GearIcon />
          {dict.settings}
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            close();
            void logout();
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
        >
          <LogoutIcon />
          {dict.logout}
        </button>
      </>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-white text-zinc-900">
      <nav
        aria-label={dict.games}
        inert={!navOpen}
        className={`fixed inset-y-0 left-0 z-30 flex w-[min(85vw,340px)] shrink-0 flex-col overflow-hidden border-r border-zinc-200 bg-zinc-50 transition-[transform,width] duration-300 ease-in-out md:static md:z-auto md:translate-x-0 ${
          navOpen ? "translate-x-0 md:w-[340px]" : "-translate-x-full md:w-0 md:border-r-0"
        }`}
      >
        <div className="flex h-full w-full flex-col gap-4 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <h1 className="text-lg font-semibold tracking-tight">frotzia</h1>
              {/* Versión y build en tenue y letra pequeña: el build es la marca temporal del
                  bundle inyectada en tiempo de compilación (client/vite.config.ts) y se muestra
                  en la zona horaria local (client/src/build-info.ts). */}
              <span className="text-xs font-normal text-zinc-400">
                v{APP_VERSION}
                {BUILD_ID !== null ? ` · build ${BUILD_ID}` : ""}
              </span>
            </div>
            {/* Acceso rápido (move-search-to-modal: «Buscar» abre el modal de búsqueda) junto al
                control del panel; «Biblioteca» se renderiza debajo de «Nueva partida». */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={dict.search}
                aria-expanded={searchOpen}
                title={dict.search}
                onClick={() => setSearchOpen((v) => !v)}
                className={`rounded-md p-1.5 ${
                  searchOpen
                    ? "bg-zinc-100 text-zinc-800"
                    : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                }`}
              >
                <SearchIcon />
              </button>
              <button
                type="button"
                aria-label={dict.games}
                aria-expanded={navOpen}
                title={dict.games}
                onClick={() => setNavOpen(false)}
                className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
              >
                <PanelIcon />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <GameList
              dict={dict}
              sessions={sessions}
              games={games}
              activeId={view.kind === "conversation" ? view.id : null}
              busyId={busyId}
              onOpen={(id) => openSession(id)}
              onCreate={createGame}
              onDelete={(id) => void deleteGame(id)}
              onTogglePin={(id, pinned) => void togglePin(id, pinned)}
              onArchive={(id) => void setArchived(id, true)}
              onUnarchive={(id) => void setArchived(id, false)}
              onRename={(id, title) => renameSession(id, title)}
              onExportSave={(id) => void exportSave(id)}
              onRestoreSave={pickRestoreSave}
              onError={setError}
              onRowMenuChange={handleRowMenuChange}
              // La carga progresiva deja de pedir páginas cuando no quedan (add-session-
              // infinite-scroll, D3): sin hasMore no se pasa el callback y el centinela se retira.
              onLoadMore={hasMoreSessions ? handleLoadMore : undefined}
              loadingMore={loadingMoreSessions}
              belowNewGameAction={
                <button
                  type="button"
                  title={dict.library}
                  onClick={openLibrary}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
                >
                  <LibraryIcon />
                  {dict.library}
                </button>
              }
            />
          </div>
          {/* Sección de usuario (redesign-main-layout, D6): avatar, nombre y etiqueta de
              administrador; el menú con las acciones se abre sobre ella. */}
          <div className="relative shrink-0 border-t border-zinc-200 pt-2">
            <button
              ref={userBtnRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen((v) => !v)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-zinc-100"
            >
              <UserIcon />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm text-zinc-800">{userLabel(me)}</span>
                {me.isAdmin && (
                  <span className="truncate text-xs text-zinc-500">{dict.adminRoleAdmin}</span>
                )}
              </span>
            </button>
            {navOpen && userMenuOpen && userBtnRef.current !== null && (
              <MenuPopover
                anchor={userBtnRef.current}
                placement="top"
                onClose={() => setUserMenuOpen(false)}
              >
                {userMenuItems(() => setUserMenuOpen(false))}
              </MenuPopover>
            )}
          </div>
        </div>
      </nav>
      {/* Minisidebar del panel colapsado (escritorio): el toggle del panel encabeza el riel y,
          debajo, las acciones principales conservan su posición —«Nueva partida» y «Biblioteca»
          arriba, usuario abajo— como botones de solo icono. Bajo md el panel es una superposición
          y el riel no se muestra. */}
      {!navOpen && (
        <div className="hidden w-12 shrink-0 flex-col items-center gap-1 border-r border-zinc-200 bg-zinc-50 p-2 md:flex">
          <button
            type="button"
            aria-label={dict.games}
            aria-expanded={false}
            title={dict.games}
            onClick={() => setNavOpen(true)}
            className="rounded-md p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
          >
            <PanelIcon />
          </button>
          <button
            type="button"
            aria-label={dict.newGame}
            title={dict.newGame}
            onClick={() => setNewGameOpts({})}
            className="rounded-md p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
          >
            <PlusIcon />
          </button>
          <button
            type="button"
            aria-label={dict.library}
            title={dict.library}
            onClick={openLibrary}
            className="rounded-md p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
          >
            <LibraryIcon />
          </button>
          <span className="flex-1" />
          <button
            ref={railUserBtnRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={userMenuOpen}
            aria-label={userLabel(me)}
            title={userLabel(me)}
            onClick={() => setUserMenuOpen((v) => !v)}
            className={`rounded-md p-2 ${
              userMenuOpen
                ? "bg-zinc-100 text-zinc-800"
                : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
            }`}
          >
            <UserIcon />
          </button>
          {userMenuOpen && railUserBtnRef.current !== null && (
            <MenuPopover
              anchor={railUserBtnRef.current}
              placement="top"
              onClose={() => setUserMenuOpen(false)}
            >
              {userMenuItems(() => setUserMenuOpen(false))}
            </MenuPopover>
          )}
        </div>
      )}
      <div
        aria-hidden="true"
        className={`fixed inset-0 z-20 bg-black/50 transition-opacity duration-300 md:hidden ${
          navOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setNavOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Cabecera de la app solo en vista de lista, con el panel oculto y en móvil: en
            escritorio el minisidebar ya trae el toggle del panel, así que la cabecera se
            oculta a partir de md; en móvil el panel empieza cerrado y esta cabecera es su
            única vía de apertura. Con partida abierta la cabecera la renderiza la propia
            conversación (redesign-main-layout, D1). */}
        {view.kind === "list" && !navOpen && (
          <header className="flex items-center gap-3 border-b border-zinc-200 px-4 py-2 md:hidden">
            <button
              type="button"
              aria-label={dict.games}
              aria-expanded={false}
              title={dict.games}
              onClick={() => setNavOpen(true)}
              className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
            >
              <PanelIcon />
            </button>
          </header>
        )}
        {error !== null && (
          <p role="alert" className="m-0 bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {info !== null && (
          <p role="status" className="m-0 bg-zinc-50 px-4 py-2 text-sm text-zinc-700">
            {info}
          </p>
        )}
        <main className="flex min-h-0 flex-1 flex-col">
          {view.kind === "list" ? (
            <div className="m-auto flex flex-col items-center gap-3">
              {/* Logotipo (client/src/assets/frotzia.svg, importado como módulo) encima del
                  aviso de elección de partida. */}
              <img src={frotziaLogo} alt="" className="h-44 w-auto" />
              <p className="m-0 text-sm text-zinc-500">{dict.chooseGame}</p>
            </div>
          ) : (
            <Conversation
              // El nonce fuerza la remontura tras importar un save: el historial se reemplaza
              // (add-save-export-import, D3) y la conversación debe releerse del servidor.
              key={`${view.id}:${reloadNonce}`}
              dict={dict}
              sessionId={view.id}
              title={activeTitle}
              showNavToggle={!navOpen}
              onShowNav={() => setNavOpen(true)}
              onBusyChange={handleBusyChange}
              // Renombrado desde el lápiz de la cabecera (polish-conversation-ui): el listado
              // refrescado actualiza título y fila; ante error la Conversation conserva el título.
              onRenameTitle={(t) => renameSession(view.id, t)}
              // La partida abierta y archivada es de solo lectura (add-session-archive, D3);
              // el listado refrescado tras archivar/desarchivar actualiza el modo al instante.
              readOnly={sessions.find((s) => s.id === view.id)?.archived === true}
              // Si el juego de la partida abierta está deshabilitado, solo lectura con aviso
              // (disable-games-from-admin, D7); el listado refrescado lo refleja al instante.
              gameDisabled={sessions.find((s) => s.id === view.id)?.readOnly === true}
            />
          )}
        </main>
      </div>
      {settingsOpen && (
        <SettingsDialog
          dict={dict}
          onSaved={onSettingsSaved}
          onCancel={() => setSettingsOpen(false)}
        />
      )}
      {adminOpen && (
        <AdminDialog
          dict={dict}
          currentUserId={me.id}
          onCancel={() => setAdminOpen(false)}
          // Tras deshabilitar/habilitar un juego se refresca el listado: las filas del panel
          // lateral reflejan al instante el modo solo lectura (disable-games-from-admin, D7).
          onGamesChanged={() => void loadList().catch(() => undefined)}
        />
      )}
      {/* «Nueva partida» desde el panel: con el juego elegido, sea un resultado de búsqueda o la
          biblioteca (add-game-library, D3). */}
      {newGameOpts !== null && (
        <NewGameDialog
          dict={dict}
          games={games}
          initialGameId={newGameOpts.initialGameId}
          onCreate={(gameId, options) => {
            setNewGameOpts(null);
            void createGame(gameId, options);
          }}
          onCancel={() => setNewGameOpts(null)}
        />
      )}
      {libraryOpen && (
        <LibraryDialog
          dict={dict}
          games={games}
          onPlay={(gameId) => {
            setLibraryOpen(false);
            setNewGameOpts({ initialGameId: gameId });
          }}
          // Importación IFDB: el listado se refresca para que el juego aparezca en el catálogo.
          onImported={() => void loadList().catch(() => undefined)}
          onCancel={() => setLibraryOpen(false)}
        />
      )}
      {/* Modal de búsqueda global (move-search-to-modal): el panel conserva el listado detrás. */}
      {searchOpen && (
        <SearchDialog
          dict={dict}
          games={games}
          onOpenSession={(id, title) => {
            setSearchOpen(false);
            openSession(id, title);
          }}
          onPlayGame={(gameId) => {
            setSearchOpen(false);
            setNewGameOpts({ initialGameId: gameId });
          }}
          onClose={() => setSearchOpen(false)}
        />
      )}
      {/* Selector de fichero oculto de la restauración (add-save-export-import, D4): lo abre
          pickRestoreSave y su elección pasa por la confirmación explícita. */}
      <input
        ref={restoreFileRef}
        type="file"
        aria-hidden="true"
        tabIndex={-1}
        className="hidden"
        onChange={(e) => void onRestoreFileChosen(e)}
      />
      {pendingRestore !== null && (
        <ConfirmDialog
          dict={dict}
          title={dict.restoreSave}
          message={dict.restoreSaveWarning}
          onConfirm={() => void confirmRestore()}
          onCancel={() => setPendingRestore(null)}
        />
      )}
    </div>
  );
}
