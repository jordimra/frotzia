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

/**
 * Panel lateral de partidas (rediseno-interfaz-chat, D3): selector de juego, crear y listado.
 * Pulsar la fila abre la partida; el borrado es un icono que solo se ve al pasar el ratón o al
 * enfocarlo con teclado (el botón sigue existiendo para lectores de pantalla).
 *
 * Las partidas que no pueden continuarse llevan un candado y el título atenuado. Las partidas de
 * juegos sin guardado piden confirmación antes de crearse.
 */
export function GameList({ dict, sessions, games, activeId, onOpen, onCreate, onDelete }: Props) {
  const [selected, setSelected] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pendingNoSave, setPendingNoSave] = useState<string | null>(null);
  const gameId = games.some((g) => g.id === selected) ? selected : (games[0]?.id ?? "");
  const selectedGame = games.find((g) => g.id === gameId);

  /** Un juego sin guardado pide confirmación antes de crear la partida. */
  function requestCreate(id: string): void {
    const game = games.find((g) => g.id === id);
    if (game && !game.savesSupported) {
      setPendingNoSave(id);
      return;
    }
    onCreate(id);
  }

  return (
    <section className="flex flex-col gap-4">
      {games.length === 0 ? (
        <p className="text-sm text-zinc-500">{dict.noStoriesAvailable}</p>
      ) : (
        <div className="flex items-center gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{dict.newGame}</span>
            <select
              className="w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1.5 text-sm text-zinc-900"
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
            aria-label={dict.newGame}
            title={selectedGame && !selectedGame.savesSupported ? dict.noSaveWarning : dict.newGame}
            disabled={!gameId}
            onClick={() => requestCreate(gameId)}
            className="shrink-0 rounded-md bg-zinc-900 p-1.5 text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
          >
            <PlusIcon />
          </button>
        </div>
      )}
      {sessions.length === 0 ? (
        <p className="text-sm text-zinc-500">{dict.noGames}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {sortSessions(sessions).map((s) => {
            const active = s.id === activeId;
            const locked = s.continuable === false;
            return (
              <li
                key={s.id}
                aria-current={active ? "true" : undefined}
                className={`group flex items-center gap-1 rounded-md pr-1 text-sm ${
                  active ? "bg-zinc-100 text-zinc-900" : "text-zinc-700 hover:bg-zinc-100/60"
                }`}
              >
                {locked && (
                  <span
                    role="img"
                    aria-label={dict.lockedGame}
                    title={dict.lockedGame}
                    className="ml-1 shrink-0 text-zinc-400"
                  >
                    <LockIcon />
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onOpen(s.id)}
                  className="flex min-w-0 flex-1 flex-col gap-0.5 px-2 py-2 text-left"
                >
                  <span
                    className={`title truncate font-medium ${locked ? "text-zinc-400" : ""}`}
                  >
                    {s.title || dict.untitled}
                  </span>
                  <time className="text-xs text-zinc-400" dateTime={s.lastActivityAt}>
                    {dict.lastActivity}: {new Date(s.lastActivityAt).toLocaleString()}
                  </time>
                </button>
                <button
                  type="button"
                  aria-label={dict.delete}
                  title={dict.delete}
                  onClick={() => setConfirming(s.id)}
                  className="shrink-0 rounded p-1.5 text-zinc-400 opacity-0 hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <TrashIcon />
                </button>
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
      {pendingNoSave !== null && (
        <ConfirmDialog
          dict={dict}
          title={dict.newGame}
          message={dict.noSaveConfirm}
          onConfirm={() => {
            onCreate(pendingNoSave);
            setPendingNoSave(null);
          }}
          onCancel={() => setPendingNoSave(null)}
        />
      )}
    </section>
  );
}

function TrashIcon() {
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
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
    </svg>
  );
}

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

function LockIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
