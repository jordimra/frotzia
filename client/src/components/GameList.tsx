import { useState } from "react";
import type { GameItem, SessionSummary } from "../api.js";
import type { Dict } from "../i18n.js";
import { ConfirmDialog } from "./ConfirmDialog.js";

/** Orden de la lista: última actividad descendente (no depende del orden que llegue del servidor). */
export function sortSessions(list: readonly SessionSummary[]): SessionSummary[] {
  return [...list].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
}

interface Props {
  readonly dict: Dict;
  readonly sessions: readonly SessionSummary[];
  readonly games: readonly GameItem[];
  readonly onOpen: (id: string) => void;
  readonly onCreate: (gameId: string) => void;
  readonly onDelete: (id: string) => void;
}

export function GameList({ dict, sessions, games, onOpen, onCreate, onDelete }: Props) {
  const [selected, setSelected] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const gameId = games.some((g) => g.id === selected) ? selected : (games[0]?.id ?? "");

  return (
    <section>
      <h2>{dict.games}</h2>
      {games.length === 0 ? (
        <p>{dict.noStoriesAvailable}</p>
      ) : (
      <div className="new-game">
        <label>
          {dict.newGame}
          <select value={gameId} onChange={(e) => setSelected(e.target.value)}>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!gameId} onClick={() => onCreate(gameId)}>
          {dict.newGame}
        </button>
      </div>
      )}
      {sessions.length === 0 ? (
        <p>{dict.noGames}</p>
      ) : (
        <ul className="sessions">
          {sortSessions(sessions).map((s) => (
            <li key={s.id}>
              <span className="title">{s.title || dict.untitled}</span>{" "}
              <time dateTime={s.lastActivityAt}>
                {dict.lastActivity}: {new Date(s.lastActivityAt).toLocaleString()}
              </time>{" "}
              <button type="button" onClick={() => onOpen(s.id)}>
                {dict.open}
              </button>{" "}
              <button type="button" onClick={() => setConfirming(s.id)}>
                {dict.delete}
              </button>
            </li>
          ))}
        </ul>
      )}
      {confirming !== null && (
        <ConfirmDialog
          dict={dict}
          title={dict.delete}
          message={dict.deleteWarning}
          onConfirm={() => {
            onDelete(confirming);
            setConfirming(null);
          }}
          onCancel={() => setConfirming(null)}
        />
      )}
    </section>
  );
}
