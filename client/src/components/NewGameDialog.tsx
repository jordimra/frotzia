import { useState } from "react";
import { createPortal } from "react-dom";
import type { GameItem } from "../api.js";
import { getLastNewGameOptions } from "../session-prefs.js";
import { PLAYER_LANGUAGES, type Dict } from "../i18n.js";

/** Ajustes iniciales elegidos en el diálogo de nueva partida (chat-styling-progress-and-game-settings, D3). */
export interface NewGameOptions {
  readonly playerLanguage: string;
  /** Idioma del juego de la partida (add-session-game-language); `auto` confía en el del juego. */
  readonly gameLanguage: string;
  readonly stylingEnabled: boolean;
  readonly streaming: boolean;
}

interface Props {
  readonly dict: Dict;
  /** Catálogo completo: la elección del juego ocurre dentro del diálogo (add-game-picker-to-new-game-dialog). */
  readonly games: readonly GameItem[];
  /** Cierra los botones y muestra el progreso mientras la partida se está creando. */
  readonly pending?: boolean;
  /** Juego preseleccionado al abrir (add-game-library, D3); sin él, la elección es libre. */
  readonly initialGameId?: string;
  readonly onCreate: (gameId: string, options: NewGameOptions) => void;
  readonly onCancel: () => void;
}

/**
 * Diálogo modal de creación de partida (fix-new-game-options-and-dialog-alignment): lista de juegos
 * con filtro por título y orden conmutable A–Z/Z–A; las opciones de configuración (idioma de
 * escritura, idioma del juego, estilización y streaming) están siempre visibles y alineadas en una
 * columna de etiqueta fija. Elegir un juego lo marca en la lista y, si no admite guardado, muestra
 * su aviso. Se renderiza en document.body mediante portal (mismo patrón que ConfirmDialog) para
 * cubrir toda la ventana aunque el panel lateral esté inert.
 *
 * Los ajustes se recuerdan entre creaciones (última selección guardada en localStorage) y, mientras
 * `pending`, el diálogo queda bloqueado con un indicador de progreso: el POST de creación responde
 * de inmediato y la preparación de la partida (introducción y primer guardado) continúa en segundo
 * plano, informada en la conversación.
 */
export function NewGameDialog({
  dict,
  games,
  pending = false,
  initialGameId,
  onCreate,
  onCancel,
}: Props) {
  const [lastOptions] = useState(() => getLastNewGameOptions());
  // Preselección desde la biblioteca (add-game-library, D3): el juego llega ya elegido.
  const [selectedGameId, setSelectedGameId] = useState(initialGameId ?? "");
  const [filter, setFilter] = useState("");
  const [sortAZ, setSortAZ] = useState(true);
  const [playerLanguage, setPlayerLanguage] = useState<string>(
    lastOptions?.playerLanguage ?? "auto",
  );
  const [gameLanguage, setGameLanguage] = useState<string>(lastOptions?.gameLanguage ?? "auto");
  const [stylingEnabled, setStylingEnabled] = useState<boolean>(
    lastOptions?.stylingEnabled ?? true,
  );
  const [streaming, setStreaming] = useState<boolean>(lastOptions?.streaming ?? false);

  const needle = filter.trim().toLowerCase();
  const visible = games
    .filter((g) => g.title.toLowerCase().includes(needle))
    .sort((a, b) => (sortAZ ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)));
  const selectedGame = games.find((g) => g.id === selectedGameId);

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-game-title"
        className="dialog flex w-full max-w-md flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 shadow-2xl"
      >
        <h2 id="new-game-title" className="m-0 text-base font-semibold text-zinc-900">
          {dict.newGame}
        </h2>
        {games.length === 0 ? (
          <p className="m-0 text-sm text-zinc-500">{dict.noStoriesAvailable}</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <label className="min-w-0 flex-1">
                <span className="sr-only">{dict.gamesFilter}</span>
                <input
                  type="search"
                  placeholder={dict.gamesFilter}
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1.5 text-sm text-zinc-900"
                />
              </label>
              <button
                type="button"
                onClick={() => setSortAZ((v) => !v)}
                className="shrink-0 rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
              >
                {sortAZ ? dict.sortAZ : dict.sortZA}
              </button>
            </div>
            <ul className="m-0 flex max-h-64 list-none flex-col gap-1 overflow-y-auto p-0">
              {visible.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    aria-pressed={g.id === selectedGameId}
                    onClick={() => setSelectedGameId(g.id)}
                    className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${
                      g.id === selectedGameId
                        ? "bg-zinc-100 font-medium text-zinc-900"
                        : "text-zinc-700 hover:bg-zinc-100"
                    }`}
                  >
                    {g.title}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {selectedGame !== undefined && !selectedGame.savesSupported && (
          <p className="notice notice-warning m-0 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {dict.noSaveConfirm}
          </p>
        )}
        {games.length > 0 && (
          <>
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <span className="w-48 shrink-0">{dict.playerLanguage}</span>
              <select
                className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                value={playerLanguage}
                onChange={(e) => setPlayerLanguage(e.target.value)}
              >
                {PLAYER_LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <span className="w-48 shrink-0">{dict.gameLanguage}</span>
              <select
                className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
                value={gameLanguage}
                onChange={(e) => setGameLanguage(e.target.value)}
              >
                {PLAYER_LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <span className="w-48 shrink-0">{dict.styling}</span>
              <input
                type="checkbox"
                className="shrink-0"
                checked={stylingEnabled}
                onChange={(e) => setStylingEnabled(e.target.checked)}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <span className="w-48 shrink-0">{dict.streaming}</span>
              <input
                type="checkbox"
                className="shrink-0"
                checked={streaming}
                onChange={(e) => setStreaming(e.target.checked)}
              />
            </label>
          </>
        )}
        {pending && (
          <p role="status" className="m-0 text-sm text-zinc-500">
            {dict.creatingGame}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
          >
            {dict.cancel}
          </button>
          <button
            type="button"
            onClick={() => {
              if (selectedGame === undefined) return;
              onCreate(selectedGame.id, {
                playerLanguage,
                gameLanguage,
                stylingEnabled,
                streaming,
              });
            }}
            disabled={pending || selectedGame === undefined}
            aria-busy={pending}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
          >
            {dict.confirm}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
