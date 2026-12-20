import { useState } from "react";
import type { GameItem, SessionSummary } from "../api.js";
import type { Dict } from "../i18n.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { NewGameDialog, type NewGameOptions } from "./NewGameDialog.js";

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
  /** Crea la partida; el diálogo queda bloqueado hasta que la promesa se resuelve. */
  readonly onCreate: (gameId: string, options: NewGameOptions) => Promise<void> | void;
  readonly onDelete: (id: string) => void;
}

/**
 * Panel lateral de partidas (rediseno-interfaz-chat, D3): botón «Nueva partida» y listado.
 * Pulsar la fila abre la partida; el borrado es un icono que solo se ve al pasar el ratón o al
 * enfocarlo con teclado (el botón sigue existiendo para lectores de pantalla).
 *
 * Las partidas que no pueden continuarse llevan un candado y el título atenuado. «Nueva partida»
 * abre siempre el diálogo de creación (NewGameDialog), donde se elige el juego de la lista completa
 * y se configuran idioma, estilización y streaming (add-game-picker-to-new-game-dialog); el
 * diálogo permanece bloqueado con un indicador de progreso hasta que la creación termina.
 */
export function GameList({ dict, sessions, games, activeId, onOpen, onCreate, onDelete }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  return (
    <section className="flex flex-col gap-4">
      {games.length === 0 && <p className="text-sm text-zinc-500">{dict.noStoriesAvailable}</p>}
      <button
        type="button"
        onClick={() => setDialogOpen(true)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
      >
        <PlusIcon />
        {dict.newGame}
      </button>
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
                  <span className={`title truncate font-medium ${locked ? "text-zinc-400" : ""}`}>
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
      {dialogOpen && (
        <NewGameDialog
          dict={dict}
          games={games}
          pending={creating}
          onCreate={(gameId, options) => {
            setCreating(true);
            const done = (): void => {
              setCreating(false);
              setDialogOpen(false);
            };
            // onCreate se invoca de forma sincrónica; solo el cierre del diálogo se aplaza
            // hasta que la creación termina (éxito o fallo).
            let result: Promise<void> | void;
            try {
              result = onCreate(gameId, options);
            } catch {
              done();
              return;
            }
            void Promise.resolve(result).then(done, done);
          }}
          onCancel={() => {
            // Durante la creación el diálogo está bloqueado: no se puede cancelar.
            if (!creating) setDialogOpen(false);
          }}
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
