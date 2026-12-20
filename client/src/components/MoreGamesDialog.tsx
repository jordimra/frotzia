import { useState } from "react";
import { createPortal } from "react-dom";
import type { GameItem } from "../api.js";
import type { Dict } from "../i18n.js";

interface Props {
  readonly dict: Dict;
  readonly games: readonly GameItem[];
  /** Fija la selección y cierra el diálogo. */
  readonly onSelect: (gameId: string) => void;
  readonly onCancel: () => void;
}

/**
 * Diálogo «Más juegos…» (add-configurable-games-folder, D8): lista completa del selector cuando
 * hay más juegos de los que caben en línea. Se renderiza en document.body mediante portal (mismo
 * patrón que ConfirmDialog/NewGameDialog). Ordenable por título A–Z/Z–A y filtrable por texto sin
 * distinción de mayúsculas; elegir un juego fija la selección y cierra el diálogo.
 */
export function MoreGamesDialog({ dict, games, onSelect, onCancel }: Props) {
  const [filter, setFilter] = useState("");
  const [sortAZ, setSortAZ] = useState(true);

  const needle = filter.trim().toLowerCase();
  const visible = games
    .filter((g) => g.title.toLowerCase().includes(needle))
    .sort((a, b) => (sortAZ ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)));

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="more-games-title"
        className="dialog flex w-full max-w-md flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 shadow-2xl"
      >
        <h2 id="more-games-title" className="m-0 text-base font-semibold text-zinc-900">
          {dict.moreGames}
        </h2>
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
                onClick={() => onSelect(g.id)}
                className="w-full rounded-md px-2 py-1.5 text-left text-sm text-zinc-700 hover:bg-zinc-100"
              >
                {g.title}
              </button>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
          >
            {dict.cancel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
