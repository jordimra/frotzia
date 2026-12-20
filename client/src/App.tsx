import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  ApiError,
  setCsrfToken,
  type GameItem,
  type Me,
  type MySettings,
  type SessionSearchResult,
  type SessionSummary,
} from "./api.js";
import { Conversation, messageFor } from "./components/Conversation.js";
import { AdminDialog } from "./components/AdminDialog.js";
import { GameList } from "./components/GameList.js";
import { Login } from "./components/Login.js";
import { NewGameDialog, type NewGameOptions } from "./components/NewGameDialog.js";
import { LibraryDialog } from "./components/LibraryDialog.js";
import { MenuPopover } from "./components/MenuPopover.js";
import { SettingsDialog } from "./components/SettingsDialog.js";
import {
  removeSessionStreaming,
  setLastNewGameOptions,
  setSessionLastSeen,
  setSessionStreaming,
} from "./session-prefs.js";
import { dictFor, type Dict } from "./i18n.js";

type View = { readonly kind: "list" } | { readonly kind: "conversation"; readonly id: string };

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
      width="18"
      height="18"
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

/** Icono de ajustes (engranaje). */
function GearIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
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
      width="18"
      height="18"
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
      width="18"
      height="18"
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
      width="18"
      height="18"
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
      width="18"
      height="18"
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
  /**
   * Búsqueda global del panel (add-global-search, D1/D3): campo activo, consulta vigente y
   * filtro de resultados [Todo, Juegos, Partidas].
   */
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFilter, setSearchFilter] = useState<"all" | "games" | "sessions">("all");
  /** Partidas coincidentes devueltas por el endpoint de búsqueda (D2). */
  const [searchResults, setSearchResults] = useState<readonly SessionSearchResult[]>([]);
  /** La búsqueda de partidas está en curso (debounce pendiente o petición en vuelo). */
  const [searchLoading, setSearchLoading] = useState(false);
  /**
   * «Nueva partida» abierto desde el panel: sin preselección desde un resultado de búsqueda
   * (add-global-search, D4) o con el juego elegido en la biblioteca (add-game-library, D3).
   */
  const [newGameOpts, setNewGameOpts] = useState<{ initialGameId?: string } | null>(null);
  /** Diálogo de la biblioteca de juegos abierto (add-game-library). */
  const [libraryOpen, setLibraryOpen] = useState(false);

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

  const loadList = useCallback(async (): Promise<void> => {
    const [s, g] = await Promise.all([api.listSessions(), api.listGames()]);
    setSessions(s.sessions);
    setGames(g.games);
  }, []);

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

  // Búsqueda de partidas con debounce de 300 ms (add-global-search, D3): solo con el panel
  // abierto, consulta activa y un filtro que no excluya juegos. Alternar «Todo» y «Partidas»
  // no vuelve a consultar (la consulta es la misma). Las respuestas obsoletas se descartan por
  // secuencia: el usuario puede seguir escribiendo mientras la petición anterior vuela.
  const searchSeq = useRef(0);
  const searchExcludesGames = searchFilter === "games";
  useEffect(() => {
    const q = searchQuery.trim();
    if (!searchOpen || q === "" || searchExcludesGames) {
      searchSeq.current += 1;
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }
    const seq = ++searchSeq.current;
    setSearchLoading(true);
    const timer = setTimeout(() => {
      api
        .searchSessions(q)
        .then((res) => {
          if (searchSeq.current !== seq) return;
          setSearchResults(res.results);
          setSearchLoading(false);
        })
        .catch(() => {
          if (searchSeq.current !== seq) return;
          setSearchResults([]);
          setSearchLoading(false);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery, searchExcludesGames]);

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
   * Crea la partida con los ajustes iniciales del diálogo (D3): idioma en el servidor, estilización
   * vía settings y streaming en localStorage. El POST responde de inmediato y la preparación
   * (intro y primer guardado) corre en segundo plano (D1): la conversación se abre en cuanto existe
   * la partida y ajustes/lista se refrescan sin bloquear la apertura.
   */
  async function createGame(gameId: string, options: NewGameOptions): Promise<void> {
    let createdId: string;
    try {
      createdId = (await api.createSession(gameId, options.playerLanguage, options.gameLanguage))
        .id;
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

  /** Renombra la partida: si falla, la promesa se rechaza para que la fila conserve el título. */
  async function renameSession(id: string, title: string): Promise<void> {
    await api.renameSession(id, title);
    await loadList();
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

  /** Cierra la búsqueda y limpia su consulta (Escape o re-clic en «Buscar», add-global-search D1). */
  function closeSearch(): void {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchFilter("all");
  }

  /** Abre la biblioteca (add-game-library, D9): en pantallas estrechas cierra el panel. */
  function openLibrary(): void {
    setLibraryOpen(true);
    if (window.innerWidth < 768) setNavOpen(false);
  }

  /** Consulta activa de búsqueda en minúsculas (base del filtrado de juegos, patrón de NewGameDialog). */
  const searchNeedle = searchQuery.trim().toLowerCase();
  /** Juegos del catálogo cuyo título contiene la consulta (filtrado en cliente, D3). */
  const matchingGames =
    searchNeedle === "" ? [] : games.filter((g) => g.title.toLowerCase().includes(searchNeedle));
  /** Mientras el filtro incluye partidas y la búsqueda vuela, no se anuncia «sin resultados». */
  const searchSessionsPending = searchFilter !== "games" && searchLoading;
  /** Aviso de «sin resultados» para el filtro activo (add-global-search, tarea 3.3). */
  const searchNoResults =
    searchNeedle !== "" &&
    !searchSessionsPending &&
    (searchFilter === "games"
      ? matchingGames.length === 0
      : searchFilter === "sessions"
        ? searchResults.length === 0
        : matchingGames.length === 0 && searchResults.length === 0);

  /** Estado ocupado de la conversación: marca la fila con spinner y refresca al terminar (D5). */
  function handleBusyChange(busy: boolean): void {
    const id = view.kind === "conversation" ? view.id : null;
    setBusyId(busy && id !== null ? id : null);
    if (!busy && id !== null) void loadList().catch(() => undefined);
  }

  async function logout(): Promise<void> {
    await api.logout();
    setMe(null);
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-white text-zinc-900">
      <nav
        aria-label={dict.games}
        inert={!navOpen}
        className={`fixed inset-y-0 left-0 z-30 flex w-[340px] shrink-0 flex-col overflow-hidden border-r border-zinc-200 bg-zinc-50 transition-[transform,width] duration-300 ease-in-out md:static md:z-auto md:translate-x-0 ${
          navOpen ? "translate-x-0 md:w-[340px]" : "-translate-x-full md:w-0 md:border-r-0"
        }`}
      >
        <div className="flex h-full w-[340px] flex-col gap-4 p-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-semibold tracking-tight">frotzia</h1>
            {/* Acceso rápido (add-global-search: «Buscar» activo con campo en el panel) junto al
                control del panel; «Biblioteca» se renderiza debajo de «Nueva partida». */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={dict.search}
                aria-expanded={searchOpen}
                title={dict.search}
                onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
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
            {searchOpen ? (
              /* Vista de búsqueda del panel (add-global-search, D1): sustituye al listado con la
                 consulta activa; Escape o re-clic en «Buscar» restauran el listado. */
              <div className="flex flex-col gap-2">
                <input
                  type="search"
                  aria-label={dict.search}
                  placeholder={dict.searchPlaceholder}
                  value={searchQuery}
                  autoFocus
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") closeSearch();
                  }}
                  className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 focus:outline-none"
                />
                {searchNeedle !== "" && (
                  <>
                    {/* Filtros de resultados [Todo, Juegos, Partidas] (D3). */}
                    <div className="flex gap-1" role="group" aria-label={dict.search}>
                      {(
                        [
                          ["all", dict.searchTabAll],
                          ["games", dict.searchTabGames],
                          ["sessions", dict.searchTabSessions],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={searchFilter === value}
                          onClick={() => setSearchFilter(value)}
                          className={`rounded-md px-2 py-1 text-xs font-medium ${
                            searchFilter === value
                              ? "bg-zinc-200 text-zinc-900"
                              : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-col gap-3">
                      {searchFilter !== "sessions" && matchingGames.length > 0 && (
                        <section className="flex flex-col gap-1">
                          <h2 className="m-0 px-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                            {dict.searchTabGames}
                          </h2>
                          <ul className="m-0 flex list-none flex-col gap-1 p-0">
                            {matchingGames.map((g) => (
                              <li key={g.id}>
                                <button
                                  type="button"
                                  onClick={() => setNewGameOpts({})}
                                  className="w-full truncate rounded-md px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
                                >
                                  {g.title}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {searchFilter !== "games" &&
                        (searchLoading ? (
                          <p role="status" className="m-0 px-2 text-sm text-zinc-500">
                            …
                          </p>
                        ) : searchResults.length > 0 ? (
                          <section className="flex flex-col gap-1">
                            <h2 className="m-0 px-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                              {dict.searchTabSessions}
                            </h2>
                            <ul className="m-0 flex list-none flex-col gap-1 p-0">
                              {searchResults.map((r) => (
                                <li key={r.id}>
                                  <button
                                    type="button"
                                    onClick={() => openSession(r.id, r.title)}
                                    className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-100"
                                  >
                                    <span className="truncate font-medium text-zinc-800">
                                      {r.title}
                                    </span>
                                    {r.excerpt !== undefined && (
                                      <span className="truncate text-xs text-zinc-500">
                                        {r.excerpt}
                                      </span>
                                    )}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </section>
                        ) : null)}
                      {searchNoResults && (
                        <p className="m-0 px-2 text-sm text-zinc-500">{dict.searchNoResults}</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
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
                onRename={(id, title) => renameSession(id, title)}
                onError={setError}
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
            )}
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
            {userMenuOpen && userBtnRef.current !== null && (
              <MenuPopover
                anchor={userBtnRef.current}
                placement="top"
                onClose={() => setUserMenuOpen(false)}
              >
                {me.isAdmin && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAdminOpen(true);
                      setUserMenuOpen(false);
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
                    setUserMenuOpen(false);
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
                    setUserMenuOpen(false);
                    void logout();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
                >
                  <LogoutIcon />
                  {dict.logout}
                </button>
              </MenuPopover>
            )}
          </div>
        </div>
      </nav>
      <div
        aria-hidden="true"
        className={`fixed inset-0 z-20 bg-black/50 transition-opacity duration-300 md:hidden ${
          navOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setNavOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Cabecera de la app solo en vista de lista y con el panel oculto: con partida abierta
            la cabecera la renderiza la propia conversación (redesign-main-layout, D1). */}
        {view.kind === "list" && !navOpen && (
          <header className="flex items-center gap-3 border-b border-zinc-200 px-4 py-2">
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
        <main className="flex min-h-0 flex-1 flex-col">
          {view.kind === "list" ? (
            <p className="m-auto text-sm text-zinc-500">{dict.chooseGame}</p>
          ) : (
            <Conversation
              key={view.id}
              dict={dict}
              sessionId={view.id}
              title={activeTitle}
              showNavToggle={!navOpen}
              onShowNav={() => setNavOpen(true)}
              onBusyChange={handleBusyChange}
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
        <AdminDialog dict={dict} currentUserId={me.id} onCancel={() => setAdminOpen(false)} />
      )}
      {/* «Nueva partida» desde el panel: resultado de búsqueda sin preselección o juego elegido
          en la biblioteca (add-game-library, D3). */}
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
          onCancel={() => setLibraryOpen(false)}
        />
      )}
    </div>
  );
}
