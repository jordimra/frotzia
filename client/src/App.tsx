import { useCallback, useEffect, useState } from "react";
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
import { GameList } from "./components/GameList.js";
import { Login } from "./components/Login.js";
import type { NewGameOptions } from "./components/NewGameDialog.js";
import { SettingsDialog } from "./components/SettingsDialog.js";
import {
  removeSessionStreaming,
  setLastNewGameOptions,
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

  async function logout(): Promise<void> {
    await api.logout();
    setMe(null);
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-white text-zinc-900">
      <nav
        aria-label={dict.games}
        inert={!navOpen}
        className={`fixed inset-y-0 left-0 z-30 flex w-72 shrink-0 flex-col overflow-hidden border-r border-zinc-200 bg-zinc-50 transition-[transform,width] duration-300 ease-in-out md:static md:z-auto md:translate-x-0 ${
          navOpen ? "translate-x-0 md:w-72" : "-translate-x-full md:w-0 md:border-r-0"
        }`}
      >
        <div className="flex h-full w-72 flex-col gap-4 p-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-semibold tracking-tight">frotzia</h1>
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
          <div className="min-h-0 flex-1 overflow-y-auto">
            <GameList
              dict={dict}
              sessions={sessions}
              games={games}
              activeId={view.kind === "conversation" ? view.id : null}
              onOpen={(id) => {
                setView({ kind: "conversation", id });
                setActiveTitle(sessions.find((s) => s.id === id)?.title ?? null);
                // En pantallas estrechas la superposición se cierra al elegir partida.
                if (window.innerWidth < 768) setNavOpen(false);
              }}
              onCreate={createGame}
              onDelete={(id) => void deleteGame(id)}
            />
          </div>
          {/* Pie fijo del panel: Administración (solo admins), Ajustes y Cerrar sesión
              (add-runtime-settings-dialog D8, add-admin-panel). */}
          <div className="flex shrink-0 flex-col gap-2 border-t border-zinc-200 pt-3">
            {me.isAdmin && (
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
              >
                <AdminIcon />
                {dict.admin}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
            >
              <GearIcon />
              {dict.settings}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
            >
              <LogoutIcon />
              {dict.logout}
            </button>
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
        <header className="flex flex-wrap items-center gap-3 border-b border-zinc-200 px-4 py-2">
          {!navOpen && (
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
          )}
          {view.kind === "conversation" && activeTitle !== null && (
            <span className="app-title truncate text-sm font-medium text-zinc-800">
              {activeTitle}
            </span>
          )}
        </header>
        {error !== null && (
          <p role="alert" className="m-0 bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <main className="flex min-h-0 flex-1 flex-col">
          {view.kind === "list" ? (
            <p className="m-auto text-sm text-zinc-500">{dict.chooseGame}</p>
          ) : (
            <Conversation key={view.id} dict={dict} sessionId={view.id} />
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
    </div>
  );
}
