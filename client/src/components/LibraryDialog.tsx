import { useEffect, useRef, useState } from "react";
import {
  api,
  type GameDetail,
  type GameItem,
  type IfdbGame,
  type IfdbSearchResult,
} from "../api.js";
import type { Dict } from "../i18n.js";
import { ModalShell } from "./ModalShell.js";

interface Props {
  readonly dict: Dict;
  readonly games: readonly GameItem[];
  /** «Jugar» en un juego: cierra la biblioteca y abre la creación con ese juego (D3). */
  readonly onPlay: (gameId: string) => void;
  /** Juego importado desde IFDB: la app refresca el listado (add-ifdb-download, D7). */
  readonly onImported?: () => void;
  readonly onCancel: () => void;
}

/**
 * Diálogo de la biblioteca de juegos (add-game-library): catálogo navegable con filtro por título,
 * filtro por idioma (códigos presentes en el catálogo, D4) y conmutador de orden A–Z/Z–A (mismo
 * patrón que NewGameDialog). Cada entrada muestra su título, un badge con el idioma conocido y un
 * badge de no guardado cuando aplica (D7); sus acciones (detalle y jugar) son iconos que se
 * revelan al pasar el ratón o enfocar la fila. La vista de detalle es conmutable dentro del mismo
 * diálogo (D5): versión de máquina Z, release, descripción del manifiesto cuando existe, idioma y
 * soporte de guardado. Desde add-ifdb-download el diálogo tiene dos pestañas: el catálogo local y
 * la búsqueda de juegos en IFDB con descarga segura a través del servidor. El panel de tamaño fijo
 * y el portal proceden de ModalShell.
 */
export function LibraryDialog({ dict, games, onPlay, onImported, onCancel }: Props) {
  /** Pestaña activa (add-ifdb-download, D7). */
  const [tab, setTab] = useState<"catalog" | "ifdb">("catalog");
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

  return (
    <ModalShell titleId="library-title" title={dict.library} onEscape={onCancel}>
      {/* Pestañas catálogo/IFDB (add-ifdb-download): conmutan el cuerpo del diálogo. */}
      <div className="flex shrink-0 gap-1" role="group" aria-label={dict.library}>
        {(
          [
            ["catalog", dict.libraryTabCatalog],
            ["ifdb", dict.libraryTabIfdb],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={
              tab === id
                ? "rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-50"
                : "rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
            }
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
        {tab === "ifdb" ? (
          <IfdbPanel
            dict={dict}
            onImported={() => {
              // Éxito: la app refresca el listado y se vuelve al catálogo donde aparece el juego.
              onImported?.();
              setTab("catalog");
            }}
          />
        ) : games.length === 0 ? (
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
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {visible.map((g) => (
                <li
                  key={g.id}
                  className="group flex items-center gap-1 rounded-md pr-1 hover:bg-zinc-100/60"
                >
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
                  {/* Acciones de fila: iconos SVG ocultos por opacidad (siguen en el flow, sin
                      desplazar el listado) y revelados al pasar el ratón o enfocar una acción;
                      mismo patrón que las filas del sidebar. */}
                  <span className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                    <button
                      type="button"
                      aria-label={`${dict.gameDetails}: ${g.title}`}
                      title={dict.gameDetails}
                      onClick={() => setDetailGameId(g.id)}
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
                    >
                      <DetailsIcon />
                    </button>
                    <button
                      type="button"
                      aria-label={`${dict.playGame}: ${g.title}`}
                      title={dict.playGame}
                      onClick={() => onPlay(g.id)}
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
                    >
                      <PlayIcon />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            {visible.length === 0 && (
              <p className="m-0 text-sm text-zinc-500">{dict.libraryNoResults}</p>
            )}
          </>
        )}
      </div>
      <div className="flex shrink-0 justify-end">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
        >
          {dict.cancel}
        </button>
      </div>
    </ModalShell>
  );
}

/**
 * Vista de búsqueda en IFDB (add-ifdb-download): búsqueda con debounce de 300 ms (mismo patrón
 * que SearchDialog), resultados (título, autor, sistema), ficha conmutable con sus opciones de
 * descarga y descarga segura a través del servidor. Las opciones no descargables se muestran solo
 * como referencia externa.
 */
function IfdbPanel({ dict, onImported }: { readonly dict: Dict; readonly onImported: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<readonly IfdbSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  /** tuid de la ficha abierta; null muestra los resultados. */
  const [openTuid, setOpenTuid] = useState<string | null>(null);
  const [game, setGame] = useState<IfdbGame | null>(null);
  /** Índice de la opción en descarga; null si no hay ninguna en curso. */
  const [downloading, setDownloading] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState(false);

  // Búsqueda con debounce y control de secuencia: las respuestas obsoletas se descartan.
  const seq = useRef(0);
  useEffect(() => {
    const q = query.trim();
    if (q === "") {
      seq.current += 1;
      setResults([]);
      setSearching(false);
      setSearchError(false);
      return;
    }
    const current = ++seq.current;
    setSearching(true);
    const timer = setTimeout(() => {
      api
        .searchIfdb(q)
        .then((res) => {
          if (seq.current !== current) return;
          setResults(res.results);
          setSearchError(false);
          setSearching(false);
        })
        .catch(() => {
          if (seq.current !== current) return;
          setResults([]);
          setSearchError(true);
          setSearching(false);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // La ficha se consulta a demanda; si falla se vuelve a los resultados.
  useEffect(() => {
    if (openTuid === null) return;
    let cancelled = false;
    api
      .getIfdbGame(openTuid)
      .then((g) => {
        if (!cancelled) setGame(g);
      })
      .catch(() => {
        if (!cancelled) {
          setOpenTuid(null);
          setGame(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [openTuid]);

  async function download(link: number): Promise<void> {
    if (openTuid === null) return;
    setDownloading(link);
    setDownloadError(false);
    try {
      await api.downloadIfdbGame(openTuid, link);
      onImported();
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(null);
    }
  }

  if (openTuid !== null && game !== null) {
    return (
      <div className="flex flex-col gap-3">
        <h3 className="m-0 text-sm font-semibold text-zinc-900">{game.title}</h3>
        <dl className="m-0 flex flex-col gap-1 text-sm">
          {game.author !== "" && (
            <div className="flex gap-2">
              <dt className="w-40 shrink-0 text-zinc-500">{dict.ifdbAuthor}</dt>
              <dd className="m-0 text-zinc-900">{game.author}</dd>
            </div>
          )}
          {game.format !== null && (
            <div className="flex gap-2">
              <dt className="w-40 shrink-0 text-zinc-500">{dict.ifdbSystem}</dt>
              <dd className="m-0 text-zinc-900">{game.format}</dd>
            </div>
          )}
        </dl>
        {game.downloads.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {game.downloads.map((d, i) => (
              <li key={`${d.url}-${String(i)}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-800">
                  {d.title ?? d.url}
                </span>
                {d.downloadable ? (
                  <button
                    type="button"
                    disabled={downloading !== null}
                    aria-label={`${dict.ifdbDownload}: ${d.title ?? d.url}`}
                    onClick={() => void download(i)}
                    className="shrink-0 rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
                  >
                    {downloading === i ? dict.ifdbDownloading : dict.ifdbDownload}
                  </button>
                ) : (
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-100"
                  >
                    {dict.ifdbExternalLink}
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
        {downloadError && (
          <p role="alert" className="m-0 text-sm text-red-700">
            {dict.ifdbDownloadError}
          </p>
        )}
        <div>
          <button
            type="button"
            onClick={() => {
              setOpenTuid(null);
              setGame(null);
              setDownloadError(false);
            }}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
          >
            {dict.back}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <label>
        <span className="sr-only">{dict.ifdbSearchPlaceholder}</span>
        <input
          type="search"
          placeholder={dict.ifdbSearchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1.5 text-sm text-zinc-900"
        />
      </label>
      {searchError && (
        <p role="alert" className="m-0 text-sm text-red-700">
          {dict.ifdbSearchError}
        </p>
      )}
      {searching && (
        <p role="status" className="m-0 text-sm text-zinc-500">
          …
        </p>
      )}
      {!searching && !searchError && query.trim() !== "" && results.length === 0 && (
        <p className="m-0 text-sm text-zinc-500">{dict.ifdbNoResults}</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {results.map((r) => (
          <li key={r.tuid} className="flex items-center gap-1">
            <span className="flex min-w-0 flex-1 flex-col px-2 py-1.5">
              <span className="truncate text-sm text-zinc-800">{r.title}</span>
              <span className="truncate text-xs text-zinc-500">
                {[r.author, r.devsys].filter((s) => s !== "").join(" · ")}
              </span>
            </span>
            <button
              type="button"
              aria-label={`${dict.gameDetails}: ${r.title}`}
              onClick={() => {
                setOpenTuid(r.tuid);
                setGame(null);
                setDownloadError(false);
              }}
              className="shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-100"
            >
              {dict.gameDetails}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Icono de detalle (ojo): acción de fila del catálogo. */
function DetailsIcon() {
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
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Icono de jugar (triángulo): acción de fila del catálogo. */
function PlayIcon() {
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
      <path d="M6 4.5v15l13-7.5-13-7.5Z" />
    </svg>
  );
}
