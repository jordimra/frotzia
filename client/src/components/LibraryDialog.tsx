import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api, type GameDetail, type GameItem } from "../api.js";
import type { Dict } from "../i18n.js";

interface Props {
  readonly dict: Dict;
  readonly games: readonly GameItem[];
  /** «Jugar» en un juego: cierra la biblioteca y abre la creación con ese juego (D3). */
  readonly onPlay: (gameId: string) => void;
  readonly onCancel: () => void;
}

/**
 * Diálogo de la biblioteca de juegos (add-game-library): catálogo navegable con filtro por título,
 * filtro por idioma (códigos presentes en el catálogo, D4) y conmutador de orden A–Z/Z–A (mismo
 * patrón que NewGameDialog). Cada entrada muestra su título, un badge con el idioma conocido y un
 * badge de no guardado cuando aplica (D7). La vista de detalle es conmutable dentro del mismo
 * diálogo (D5): versión de máquina Z, release, descripción del manifiesto cuando existe, idioma y
 * soporte de guardado. Se renderiza en document.body mediante portal (mismo patrón que
 * NewGameDialog) para cubrir toda la ventana aunque el panel lateral esté inert.
 */
export function LibraryDialog({ dict, games, onPlay, onCancel }: Props) {
  const [filter, setFilter] = useState("");
  const [langFilter, setLangFilter] = useState("");
  const [sortAZ, setSortAZ] = useState(true);
  /** id del juego en vista de detalle; null muestra la lista (D5). */
  const [detailGameId, setDetailGameId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GameDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // El detalle se consulta a demanda (D2): al pedirlo se obtiene GET /games/:id. Si falla, se
  // vuelve a la lista: el listado no depende de esta petición.
  useEffect(() => {
    if (detailGameId === null) return;
    let cancelled = false;
    setDetailLoading(true);
    api
      .getGame(detailGameId)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setDetailLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setDetailGameId(null);
        setDetail(null);
        setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detailGameId]);

  function backToList(): void {
    setDetailGameId(null);
    setDetail(null);
    setDetailLoading(false);
  }

  const needle = filter.trim().toLowerCase();
  /** Códigos de idioma presentes en el catálogo, ordenados (D4); los de idioma nulo solo salen con «Todos». */
  const languages = [
    ...new Set(games.map((g) => g.gameLanguage).filter((l): l is string => l !== null)),
  ].sort();
  const visible = games
    .filter((g) => g.title.toLowerCase().includes(needle))
    .filter((g) => langFilter === "" || g.gameLanguage === langFilter)
    .sort((a, b) => (sortAZ ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)));

  const detailItem = detailGameId !== null ? games.find((g) => g.id === detailGameId) : undefined;

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-title"
        className="dialog flex w-full max-w-md flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 shadow-2xl"
      >
        <h2 id="library-title" className="m-0 text-base font-semibold text-zinc-900">
          {dict.library}
        </h2>
        {games.length === 0 ? (
          <p className="m-0 text-sm text-zinc-500">{dict.noStoriesAvailable}</p>
        ) : detailGameId !== null ? (
          /* Vista de detalle (D5): sustituye a la lista hasta volver. */
          <div className="flex flex-col gap-3">
            <h3 className="m-0 text-sm font-semibold text-zinc-900">
              {detail?.title ?? detailItem?.title ?? detailGameId}
            </h3>
            {detailLoading ? (
              <p role="status" className="m-0 text-sm text-zinc-500">
                …
              </p>
            ) : detail !== null ? (
              <dl className="m-0 flex flex-col gap-1 text-sm">
                <div className="flex gap-2">
                  <dt className="w-40 shrink-0 text-zinc-500">{dict.libraryVersion}</dt>
                  <dd className="m-0 text-zinc-900">{detail.version}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-40 shrink-0 text-zinc-500">{dict.libraryRelease}</dt>
                  <dd className="m-0 text-zinc-900">{detail.release}</dd>
                </div>
                {detail.description !== undefined && (
                  <div className="flex gap-2">
                    <dt className="w-40 shrink-0 text-zinc-500">{dict.libraryDescription}</dt>
                    <dd className="m-0 text-zinc-900">{detail.description}</dd>
                  </div>
                )}
                <div className="flex gap-2">
                  <dt className="w-40 shrink-0 text-zinc-500">{dict.gameLanguage}</dt>
                  <dd className="m-0 text-zinc-900">{detail.gameLanguage ?? "—"}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-40 shrink-0 text-zinc-500">{dict.settingsSave}</dt>
                  <dd className="m-0 text-zinc-900">
                    {detail.savesSupported ? dict.adminYes : dict.adminNo}
                  </dd>
                </div>
              </dl>
            ) : null}
            <div className="flex justify-between gap-2">
              <button
                type="button"
                onClick={backToList}
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
              >
                {dict.back}
              </button>
              <button
                type="button"
                disabled={detailLoading || detail === null}
                onClick={() => onPlay(detailGameId)}
                className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
              >
                {dict.playGame}
              </button>
            </div>
          </div>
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
              <label>
                <span className="sr-only">{dict.gameLanguage}</span>
                <select
                  value={langFilter}
                  onChange={(e) => setLangFilter(e.target.value)}
                  className="rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1.5 text-sm text-zinc-900"
                >
                  <option value="">{dict.languageFilterAll}</option>
                  {languages.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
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
                <li key={g.id} className="flex items-center gap-1">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-sm text-zinc-800">
                    <span className="truncate">{g.title}</span>
                    {g.gameLanguage !== null && (
                      <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
                        {g.gameLanguage}
                      </span>
                    )}
                    {!g.savesSupported && (
                      <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">
                        {dict.noSaveBadge}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={`${dict.gameDetails}: ${g.title}`}
                    onClick={() => setDetailGameId(g.id)}
                    className="shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-100"
                  >
                    {dict.gameDetails}
                  </button>
                  <button
                    type="button"
                    aria-label={`${dict.playGame}: ${g.title}`}
                    onClick={() => onPlay(g.id)}
                    className="shrink-0 rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-50 hover:bg-zinc-700"
                  >
                    {dict.playGame}
                  </button>
                </li>
              ))}
            </ul>
            {visible.length === 0 && (
              <p className="m-0 text-sm text-zinc-500">{dict.libraryNoResults}</p>
            )}
          </>
        )}
        <div className="flex justify-end">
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
