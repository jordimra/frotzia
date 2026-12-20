import { useState } from "react";
import type { GameItem, SessionSummary } from "../api.js";
import type { Dict } from "../i18n.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { MoreGamesDialog } from "./MoreGamesDialog.js";
import { NewGameDialog, type NewGameOptions } from "./NewGameDialog.js";

/** Juegos que caben en el selector en línea; el resto se eligen en el diálogo «Más juegos…». */
const MAX_INLINE_GAMES = 10;

/** Valor sentinel de la opción «Más juegos…» del selector; no puede coincidir con un id real. */
const MORE_GAMES_OPTION = "__more_games__";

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
 * Panel lateral de partidas (rediseno-interfaz-chat, D3): selector de juego, crear y listado.
 * Pulsar la fila abre la partida; el borrado es un icono que solo se ve al pasar el ratón o al
 * enfocarlo con teclado (el botón sigue existiendo para lectores de pantalla).
 *
 * Las partidas que no pueden continuarse llevan un candado y el título atenuado. Crear una
 * partida abre el diálogo de configuración inicial (NewGameDialog), que integra el aviso de
 * juegos sin guardado cuando corresponde; el diálogo permanece bloqueado con un indicador de
 * progreso hasta que la creación termina.
 *
 * Con más de MAX_INLINE_GAMES juegos el selector se colapsa a los primeros más una opción
 * «Más juegos…» que abre MoreGamesDialog (add-configurable-games-folder, D8).
 */
export function GameList({ dict, sessions, games, activeId, onOpen, onCreate, onDelete }: Props) {
  const [selected, setSelected] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [dialogGameId, setDialogGameId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const collapsed = games.length > MAX_INLINE_GAMES;
  const inlineGames = collapsed ? games.slice(0, MAX_INLINE_GAMES) : games;
  const gameId = games.some((g) => g.id === selected) ? selected : (games[0]?.id ?? "");
  const selectedGame = games.find((g) => g.id === gameId);
  const dialogGame = games.find((g) => g.id === dialogGameId);
  // Si la selección quedó fuera del tramo en línea (elegida en el diálogo), se añade al selector
  // para que el select no quede vacío.
  const selectedOutOfLine =
    collapsed && !inlineGames.some((g) => g.id === gameId) ? selectedGame : undefined;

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
              onChange={(e) => {
                if (e.target.value === MORE_GAMES_OPTION) {
                  // La opción «Más juegos…» no cambia la selección: abre el diálogo completo.
                  setMoreOpen(true);
                  return;
                }
                setSelected(e.target.value);
              }}
            >
              {inlineGames.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
              {selectedOutOfLine !== undefined && (
                <option key={selectedOutOfLine.id} value={selectedOutOfLine.id}>
                  {selectedOutOfLine.title}
                </option>
              )}
              {collapsed && <option value={MORE_GAMES_OPTION}>{dict.moreGames}</option>}
            </select>
          </label>
          <button
            type="button"
            aria-label={dict.newGame}
            title={selectedGame && !selectedGame.savesSupported ? dict.noSaveWarning : dict.newGame}
            disabled={!gameId}
            onClick={() => setDialogGameId(gameId)}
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
            // Sin juego disponible la partida tampoco es continuable, pero la marca del panel
            // distingue la causa (add-configurable-games-folder): nada de candado de finalizada.
            const unavailable = s.gameAvailable === false;
            const locked = !unavailable && s.continuable === false;
            const dimTitle = locked || unavailable;
            return (
              <li
                key={s.id}
                aria-current={active ? "true" : undefined}
                className={`group flex items-center gap-1 rounded-md pr-1 text-sm ${
                  active ? "bg-zinc-100 text-zinc-900" : "text-zinc-700 hover:bg-zinc-100/60"
                }`}
              >
                {unavailable && (
                  <span
                    role="img"
                    aria-label={dict.gameUnavailableMark}
                    title={dict.gameUnavailableMark}
                    className="ml-1 shrink-0 text-zinc-400"
                  >
                    <GameUnavailableIcon />
                  </span>
                )}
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
                  <span className={`title truncate font-medium ${dimTitle ? "text-zinc-400" : ""}`}>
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
      {moreOpen && (
        <MoreGamesDialog
          dict={dict}
          games={games}
          onSelect={(id) => {
            setSelected(id);
            setMoreOpen(false);
          }}
          onCancel={() => setMoreOpen(false)}
        />
      )}
      {dialogGame !== undefined && dialogGameId !== null && (
        <NewGameDialog
          dict={dict}
          game={dialogGame}
          pending={creating}
          onCreate={(options) => {
            setCreating(true);
            const done = (): void => {
              setCreating(false);
              setDialogGameId(null);
            };
            // onCreate se invoca de forma sincrónica; solo el cierre del diálogo se aplaza
            // hasta que la creación termina (éxito o fallo).
            let result: Promise<void> | void;
            try {
              result = onCreate(dialogGameId, options);
            } catch {
              done();
              return;
            }
            void Promise.resolve(result).then(done, done);
          }}
          onCancel={() => {
            // Durante la creación el diálogo está bloqueado: no se puede cancelar.
            if (!creating) setDialogGameId(null);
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

/** Marca de partida sin juego disponible: círculo tachado, distinto del candado de finalizada. */
function GameUnavailableIcon() {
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
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </svg>
  );
}
