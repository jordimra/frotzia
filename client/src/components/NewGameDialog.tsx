import { useEffect, useRef, useState } from "react";
import type { GameItem } from "../api.js";
import { getLastNewGameOptions } from "../session-prefs.js";
import { PLAYER_LANGUAGES, type Dict } from "../i18n.js";
import {
  GAME_LIST_HEADER_CLASS,
  GAME_ROW_BASE_CLASS,
  GAME_ROW_COLS_CLASS,
} from "./game-row-grid.js";
import { ModalShell } from "./ModalShell.js";

/**
 * Geometría del panel de «Nueva partida»: la misma del panel compartido pero con el ancho
 * reducido a 2/3 (max-w-4xl = 56rem → 37.5rem); el contenido gestiona su scroll interno.
 */
const NEW_GAME_PANEL_CLASS =
  "dialog flex h-[75dvh] w-full max-w-[37.5rem] flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-4 shadow-2xl md:p-5";

/** Ajustes iniciales elegidos en el diálogo de nueva partida (chat-styling-progress-and-game-settings, D3). */
export interface NewGameOptions {
  readonly playerLanguage: string;
  /** Idioma del juego de la partida (add-session-game-language); `auto` confía en el del juego. */
  readonly gameLanguage: string;
  readonly stylingEnabled: boolean;
  /** Normalización conversacional (add-input-normalization, D2); activada por defecto. */
  readonly normalizationEnabled: boolean;
  readonly streaming: boolean;
}

interface Props {
  readonly dict: Dict;
  /** Catálogo completo: la elección del juego ocurre dentro del diálogo (add-game-picker-to-new-game-dialog). */
  readonly games: readonly GameItem[];
  /** Cierra los botones y muestra el progreso mientras la partida se está creando. */
  readonly pending?: boolean;
  /**
   * Juego preseleccionado al abrir (add-game-library, D3; también al elegir un resultado de
   * búsqueda); sin él, la elección es libre.
   */
  readonly initialGameId?: string;
  readonly onCreate: (gameId: string, options: NewGameOptions) => void;
  readonly onCancel: () => void;
}

/**
 * Diálogo modal de creación de partida (fix-new-game-options-and-dialog-alignment): la lista de
 * juegos con filtro por título y orden conmutable A–Z/Z–A ocupa la zona intermedia con scroll; el
 * filtro queda fijo arriba y las opciones de configuración (idioma de escritura, idioma del juego,
 * estilización, normalización y streaming) fijas abajo en una rejilla de dos columnas con filas
 * que fluyen (etiqueta | control por columna), ambas fuera del scroll y siempre visibles. Al abrir con un juego preseleccionado (biblioteca o
 * búsqueda) la lista se desplaza hasta él para que su marca sea visible. Elegir un juego lo marca
 * en la lista y, si no admite guardado, muestra su aviso. Cada entrada informa de sus datos al
 * lado del título: versión y release de la cabecera Z y la descripción del manifiesto cuando se
 * declara. El panel de tamaño fijo y el portal proceden de ModalShell.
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
  const [normalizationEnabled, setNormalizationEnabled] = useState<boolean>(
    lastOptions?.normalizationEnabled ?? true,
  );
  const [streaming, setStreaming] = useState<boolean>(lastOptions?.streaming ?? false);

  const needle = filter.trim().toLowerCase();
  const visible = games
    .filter((g) => g.title.toLowerCase().includes(needle))
    .sort((a, b) => (sortAZ ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)));
  const selectedGame = games.find((g) => g.id === selectedGameId);

  /** Zona con scroll de la lista; sirve para llevar el juego seleccionado a la vista. */
  const listRef = useRef<HTMLDivElement>(null);
  // Al abrir con preselección (biblioteca o búsqueda, add-game-library D3) o al cambiar la
  // selección, la lista se desplaza hasta el juego elegido para que su marca se vea (con
  // «nearest» no se mueve si ya es visible). jsdom no implementa scrollIntoView, de ahí la
  // llamada opcional.
  useEffect(() => {
    if (selectedGameId === "") return;
    // Búsqueda por atributo (sin selectores escapados: los ids del catálogo son slugs, pero se
    // evita depender de CSS.escape, no disponible en todos los entornos).
    const entries = Array.from(listRef.current?.querySelectorAll("[data-game-id]") ?? []);
    const el = entries.find((b) => b.getAttribute("data-game-id") === selectedGameId);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [initialGameId, selectedGameId]);

  return (
    <ModalShell
      titleId="new-game-title"
      title={dict.newGame}
      // Panel al 2/3 del ancho compartido: la lista de juegos no justifica 56rem.
      panelClassName={NEW_GAME_PANEL_CLASS}
      // En creación el diálogo está bloqueado (como el botón de cancelación): Escape no cancela.
      onEscape={pending ? undefined : onCancel}
    >
      {/* Filtro fijo arriba: siempre visible, fuera del scroll de la lista. */}
      {games.length > 0 && (
        <div className="flex shrink-0 items-center gap-2">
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
      )}
      {/* La lista de juegos es la única zona con scroll del diálogo. */}
      <div ref={listRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {games.length === 0 ? (
          <p className="m-0 text-sm text-zinc-500">{dict.noStoriesAvailable}</p>
        ) : (
          <>
            {/* Cabecera de columnas (misma geometría compartida que las filas), fijada arriba
                  del scroll de la lista. */}
            <div className={`${GAME_LIST_HEADER_CLASS} ${GAME_ROW_COLS_CLASS}`}>
              <span>{dict.gameListColGame}</span>
              <span className="hidden md:block">{dict.gameListColVersion}</span>
              <span className="hidden md:block">{dict.libraryDescription}</span>
              <span aria-hidden="true" />
            </div>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {visible.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    data-game-id={g.id}
                    aria-pressed={g.id === selectedGameId}
                    onClick={() => setSelectedGameId(g.id)}
                    className={`${GAME_ROW_BASE_CLASS} ${GAME_ROW_COLS_CLASS} w-full text-left text-sm ${
                      g.id === selectedGameId
                        ? "bg-zinc-100 font-medium text-zinc-900"
                        : "text-zinc-700 hover:bg-zinc-100"
                    }`}
                  >
                    {/* Campos alineados entre filas con la geometría compartida (idéntica a la
                      Biblioteca): título, versión y release de la cabecera Z, descripción del
                      manifiesto y marca de selección en la columna final. */}
                    <span className="min-w-0 truncate">{g.title}</span>
                    <span className="hidden text-xs font-normal text-zinc-500 md:block">
                      v{g.version} · {dict.libraryRelease} {g.release}
                    </span>
                    <span className="hidden min-w-0 truncate text-xs font-normal text-zinc-500 md:block">
                      {g.description ?? ""}
                    </span>
                    <span className="flex items-center justify-end">
                      {g.id === selectedGameId && <CheckIcon />}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {/* Opciones fijas abajo (junto al aviso de no guardado y al progreso): siempre visibles,
          fuera del scroll de la lista. */}
      <div className="flex shrink-0 flex-col gap-2">
        {selectedGame !== undefined && !selectedGame.savesSupported && (
          <p className="notice notice-warning m-0 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {dict.noSaveConfirm}
          </p>
        )}
        {games.length > 0 && (
          /* Rejilla de opciones: dos columnas en pantallas anchas con filas que fluyen (5
             opciones: idioma de escritura | estilización / idioma del juego | normalización /
             streaming a la derecha, con los dos idiomas a la izquierda y sus desplegables
             —etiquetas de
             ancho fijo para que los dos select midan lo mismo—) y una columna en pantallas
             estrechas (add-responsive-ui, D4; add-input-normalization, D9). */
          <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2">
            <label className="flex min-w-0 items-center gap-2 text-sm text-zinc-700">
              <span className="w-36 shrink-0">{dict.playerLanguage}</span>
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
            <label className="flex min-w-0 items-center justify-between gap-2 text-sm text-zinc-700">
              <span>{dict.styling}</span>
              <input
                type="checkbox"
                className="shrink-0"
                checked={stylingEnabled}
                onChange={(e) => setStylingEnabled(e.target.checked)}
              />
            </label>
            <label className="flex min-w-0 items-center gap-2 text-sm text-zinc-700">
              <span className="w-36 shrink-0">{dict.gameLanguage}</span>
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
            <label className="flex min-w-0 items-center justify-between gap-2 text-sm text-zinc-700">
              <span>{dict.normalization}</span>
              <input
                type="checkbox"
                className="shrink-0"
                checked={normalizationEnabled}
                onChange={(e) => setNormalizationEnabled(e.target.checked)}
              />
            </label>
            {/* Streaming ocupa la segunda columna (derecha) de la tercera fila: `md:col-start-2`
                lo alinea con estilización y normalización; en una columna se apila como el resto. */}
            <label className="flex min-w-0 items-center justify-between gap-2 text-sm text-zinc-700 md:col-start-2">
              <span>{dict.streaming}</span>
              <input
                type="checkbox"
                className="shrink-0"
                checked={streaming}
                onChange={(e) => setStreaming(e.target.checked)}
              />
            </label>
          </div>
        )}
        {pending && (
          <p role="status" className="m-0 text-sm text-zinc-500">
            {dict.creatingGame}
          </p>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2">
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
              normalizationEnabled,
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
    </ModalShell>
  );
}

/** Icono de marca de selección (palomita): fila elegida en la lista. */
function CheckIcon() {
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
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
