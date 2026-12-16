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
  /** Partida abierta en la conversación; se marca en el panel con aria-current. */
  readonly activeId?: string | null;
  readonly onOpen: (id: string) => void;
  readonly onCreate: (gameId: string) => void;
  readonly onDelete: (id: string) => void;
}

/** Panel lateral de partidas (rediseno-interfaz-chat, D3): selector de juego, crear, listado y borrar. */
export function GameList({ dict, sessions, games, activeId, onOpen, onCreate, onDelete }: Props) {
  const [selected, setSelected] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const gameId = games.some((g) => g.id === selected) ? selected : (games[0]?.id ?? "");

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">{dict.games}</h2>
      {games.length === 0 ? (
        <p className="text-sm text-zinc-400">{dict.noStoriesAvailable}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm text-zinc-300">
            {dict.newGame}
            <select
              className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-100"
              value={gameId}
              onChange={(e) => setSelected(e.target.value)}
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!gameId}
            onClick={() => onCreate(gameId)}
            className="rounded-md bg-zinc-100 px-3 py-1.5 text-sm font-medium text-zinc-900 hover:bg-white disabled:opacity-50"
          >
            {dict.newGame}
          </button>
        </div>
      )}
      {sessions.length === 0 ? (
        <p className="text-sm text-zinc-400">{dict.noGames}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {sortSessions(sessions).map((s) => {
            const active = s.id === activeId;
            return (
              <li
                key={s.id}
                aria-current={active ? "true" : undefined}
                className={`flex flex-col gap-1 rounded-md px-2 py-2 text-sm ${
                  active ? "bg-zinc-800 text-zinc-50" : "text-zinc-300 hover:bg-zinc-800/60"
                }`}
              >
                <span className="title truncate font-medium">{s.title || dict.untitled}</span>
                <time className="text-xs text-zinc-500" dateTime={s.lastActivityAt}>
                  {dict.lastActivity}: {new Date(s.lastActivityAt).toLocaleString()}
                </time>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onOpen(s.id)}
                    className="text-xs text-zinc-200 underline-offset-2 hover:underline"
                  >
                    {dict.open}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(s.id)}
                    className="text-xs text-red-400 underline-offset-2 hover:underline"
                  >
                    {dict.delete}
                  </button>
                </div>
              </li>
            );
          })}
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
