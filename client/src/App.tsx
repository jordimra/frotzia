import { useCallback, useEffect, useState } from "react";
import { api, ApiError, setCsrfToken, type GameItem, type Me, type SessionSummary } from "./api.js";
import { Conversation } from "./components/Conversation.js";
import { GameList } from "./components/GameList.js";
import { Login } from "./components/Login.js";
import { dictFor, UI_LANGUAGES, type Dict, type UiLanguage } from "./i18n.js";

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

  async function createGame(gameId: string): Promise<void> {
    try {
      const created = await api.createSession(gameId, "auto");
      setView({ kind: "conversation", id: created.id });
      await loadList();
    } catch {
      setError(dict.errorGeneric);
    }
  }

  async function deleteGame(id: string): Promise<void> {
    try {
      await api.deleteSession(id);
      await loadList();
    } catch {
      setError(dict.errorGeneric);
    }
  }

  async function changeUiLanguage(lang: UiLanguage): Promise<void> {
    await api.setUiLanguage(lang);
    setMe((m) => (m ? { ...m, uiLanguage: lang } : m));
  }

  async function logout(): Promise<void> {
    await api.logout();
    setMe(null);
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>frotzia</h1>
        <label>
          {dict.uiLanguage}{" "}
          <select
            value={me.uiLanguage}
            onChange={(e) => void changeUiLanguage(e.target.value as UiLanguage)}
          >
            {UI_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>{" "}
        <button type="button" onClick={() => void logout()}>
          {dict.logout}
        </button>
      </header>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <main>
        {view.kind === "list" ? (
          <GameList
            dict={dict}
            sessions={sessions}
            games={games}
            onOpen={(id) => setView({ kind: "conversation", id })}
            onCreate={(gameId) => void createGame(gameId)}
            onDelete={(id) => void deleteGame(id)}
          />
        ) : (
          <Conversation
            key={view.id}
            dict={dict}
            sessionId={view.id}
            onBack={() => {
              setView({ kind: "list" });
              void loadList();
            }}
          />
        )}
      </main>
    </div>
  );
}
