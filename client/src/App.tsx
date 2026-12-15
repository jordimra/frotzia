import { useCallback, useEffect, useState } from "react";
import { api, setCsrfToken, type GameItem, type Me, type SessionSummary } from "./api.js";
import { Conversation } from "./components/Conversation.js";
import { GameList } from "./components/GameList.js";
import { Login } from "./components/Login.js";
import { dictFor, UI_LANGUAGES, type UiLanguage } from "./i18n.js";

type View = { readonly kind: "list" } | { readonly kind: "conversation"; readonly id: string };

export function App() {
  // undefined: cargando; null: sin sesión.
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [view, setView] = useState<View>({ kind: "list" });
  const [sessions, setSessions] = useState<readonly SessionSummary[]>([]);
  const [games, setGames] = useState<readonly GameItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const dict = dictFor(me?.uiLanguage ?? "en");

  useEffect(() => {
    api.me().then(
      (m) => {
        setCsrfToken(m.csrfToken);
        setMe(m);
      },
      () => setMe(null),
    );
  }, []);

  const loadList = useCallback(async (): Promise<void> => {
    const [s, g] = await Promise.all([api.listSessions(), api.listGames()]);
    setSessions(s.sessions);
    setGames(g.games);
  }, []);

  useEffect(() => {
    if (me) loadList().catch(() => setError(dictFor(me.uiLanguage).errorGeneric));
  }, [me, loadList]);

  if (me === undefined) return <p role="status">…</p>;
  if (me === null) return <Login dict={dictFor("en")} />;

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
