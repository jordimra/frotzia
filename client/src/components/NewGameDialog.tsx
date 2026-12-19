import { useState } from "react";
import { createPortal } from "react-dom";
import type { GameItem } from "../api.js";
import { PLAYER_LANGUAGES, type Dict } from "../i18n.js";

/** Ajustes iniciales elegidos en el diálogo de nueva partida (chat-styling-progress-and-game-settings, D3). */
export interface NewGameOptions {
  readonly playerLanguage: string;
  readonly stylingEnabled: boolean;
  readonly streaming: boolean;
}

interface Props {
  readonly dict: Dict;
  readonly game: GameItem;
  readonly onCreate: (options: NewGameOptions) => void;
  readonly onCancel: () => void;
}

/**
 * Diálogo modal de configuración inicial de una partida nueva: idioma de escritura, estilización
 * y streaming. Se renderiza en document.body mediante portal (mismo patrón que ConfirmDialog) para
 * cubrir toda la ventana aunque el panel lateral esté inert. Si el juego no admite guardado, el
 * aviso se integra en el propio diálogo en lugar de encadenar una segunda confirmación.
 */
export function NewGameDialog({ dict, game, onCreate, onCancel }: Props) {
  const [playerLanguage, setPlayerLanguage] = useState<string>("auto");
  const [stylingEnabled, setStylingEnabled] = useState(true);
  const [streaming, setStreaming] = useState(false);

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-game-title"
        className="dialog flex w-full max-w-md flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 shadow-2xl"
      >
        <h2 id="new-game-title" className="m-0 text-base font-semibold text-zinc-900">
          {dict.newGame} — {game.title}
        </h2>
        {!game.savesSupported && (
          <p className="notice notice-warning m-0 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {dict.noSaveConfirm}
          </p>
        )}
        <label className="flex items-center gap-2 text-sm text-zinc-700">
          {dict.playerLanguage}
          <select
            className="rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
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
          <input
            type="checkbox"
            checked={stylingEnabled}
            onChange={(e) => setStylingEnabled(e.target.checked)}
          />
          {dict.styling}
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-700">
          <input
            type="checkbox"
            checked={streaming}
            onChange={(e) => setStreaming(e.target.checked)}
          />
          {dict.streaming}
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
          >
            {dict.cancel}
          </button>
          <button
            type="button"
            onClick={() => onCreate({ playerLanguage, stylingEnabled, streaming })}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700"
          >
            {dict.confirm}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
