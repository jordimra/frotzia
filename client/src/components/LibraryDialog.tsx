import { useEffect, useRef, useState } from "react";
import { api, type GameItem, type IfdbGame, type IfdbSearchResult } from "../api.js";
import type { Dict } from "../i18n.js";
import {
  GAME_LIST_HEADER_CLASS,
  GAME_ROW_BASE_CLASS,
  GAME_ROW_COLS_CLASS,
} from "./game-row-grid.js";
import { ModalShell, TWO_THIRDS_PANEL_CLASS } from "./ModalShell.js";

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
 * patrón que NewGameDialog). Cada entrada muestra los mismos campos que la lista de nueva
 * partida —título, versión/release y descripción— en una rejilla compartida con la que quedan
 * alineados entre filas, más un badge con el idioma conocido y un badge de no guardado cuando
 * aplica (D7); su acción de jugar es un icono que se revela al pasar el ratón o enfocar la fila.
 * Al seleccionar una fila (clic o Enter/Espacio), sus datos —versión de máquina Z, release,
 * descripción del manifiesto cuando existe, idioma y soporte de guardado— se muestran en un panel
 * fijo abajo del modal (sustituye a la antigua vista de detalle con «Volver», D5), cuya «x»
 * superior derecha cierra la ficha y deselecciona la fila. Desde
 * add-ifdb-download el diálogo tiene dos pestañas: el catálogo local y la búsqueda de juegos en
 * IFDB con descarga segura a través del servidor. El panel de tamaño fijo y el portal proceden de
 * ModalShell.
 */
export function LibraryDialog({ dict, games, onPlay, onImported, onCancel }: Props) {
  /** Pestaña activa (add-ifdb-download, D7). */
  const [tab, setTab] = useState<"catalog" | "ifdb">("catalog");
  const [filter, setFilter] = useState("");
  const [langFilter, setLangFilter] = useState("");
  const [sortAZ, setSortAZ] = useState(true);
  /** id del juego seleccionado; su ficha se muestra en el panel fijo de abajo (null: nada). */
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);

  const needle = filter.trim().toLowerCase();
  /** Códigos de idioma presentes en el catálogo, ordenados (D4); los de idioma nulo solo salen con «Todos». */
  const languages = [
    ...new Set(games.map((g) => g.gameLanguage).filter((l): l is string => l !== null)),
  ].sort();
  const visible = games
    .filter((g) => g.title.toLowerCase().includes(needle))
    .filter((g) => langFilter === "" || g.gameLanguage === langFilter)
    .sort((a, b) => (sortAZ ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)));

  /** Juego seleccionado: todos sus datos vienen del listado (no hay petición adicional). */
  const selectedGame = games.find((g) => g.id === selectedGameId);

  return (
    <ModalShell
      titleId="library-title"
      title={dict.library}
      onEscape={onCancel}
      // Panel al 2/3 del ancho compartido (mismo criterio que «Nueva partida»).
      panelClassName={TWO_THIRDS_PANEL_CLASS}
      // Pestañas catálogo/IFDB (add-ifdb-download): acompañan al título del modal (arriba a la
      // derecha) y conmutan el cuerpo del diálogo.
      titleAccessory={
        <div className="flex gap-1" role="group" aria-label={dict.library}>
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
      }
    >
      {/* Filtro fijo fuera del scroll de la lista: solo en la pestaña del catálogo con juegos. */}
      {tab === "catalog" && games.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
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
      )}
      {tab === "ifdb" ? (
        <IfdbPanel
          dict={dict}
          onImported={() => {
            // Éxito: la app refresca el listado y se vuelve al catálogo donde aparece el juego.
            onImported?.();
            setTab("catalog");
          }}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          {games.length === 0 ? (
            <p className="m-0 text-sm text-zinc-500">{dict.noStoriesAvailable}</p>
          ) : (
            <div className="flex flex-col">
              {/* Cabecera de columnas (misma geometría compartida que las filas), fijada arriba
                  del scroll de la lista. */}
              <div className={`${GAME_LIST_HEADER_CLASS} ${GAME_ROW_COLS_CLASS}`}>
                <span>{dict.gameListColGame}</span>
                <span className="hidden md:block">{dict.gameListColVersion}</span>
                <span className="hidden md:block">{dict.libraryDescription}</span>
                <span aria-hidden="true" />
              </div>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {visible.map((g) => {
                  const selected = selectedGameId === g.id;
                  return (
                    <li
                      key={g.id}
                      tabIndex={0}
                      onClick={() => setSelectedGameId(selected ? null : g.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedGameId(selected ? null : g.id);
                        }
                      }}
                      className={`group ${GAME_ROW_BASE_CLASS} ${GAME_ROW_COLS_CLASS} cursor-pointer ${
                        selected ? "bg-zinc-100" : "hover:bg-zinc-100/60"
                      }`}
                    >
                      {/* Misma rejilla de campos que el diálogo de nueva partida (alineación entre
                        filas): título con sus badges en la primera columna, versión/release y
                        descripción del manifiesto en columnas propias. */}
                      <span className="flex min-w-0 items-center gap-1.5 text-sm text-zinc-800">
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
                      <span className="hidden text-xs text-zinc-500 md:block">
                        v{g.version} · {dict.libraryRelease} {g.release}
                      </span>
                      <span className="hidden min-w-0 truncate text-xs text-zinc-500 md:block">
                        {g.description ?? ""}
                      </span>
                      {/* Acción de fila: icono SVG oculto por opacidad (sigue en el flow, sin
                        desplazar el listado) y revelado al pasar el ratón o enfocar la acción;
                        mismo patrón que las filas del sidebar. Jugar no selecciona la fila: el
                        clic se detiene. */}
                      <span className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 no-hover:opacity-100">
                        <button
                          type="button"
                          aria-label={`${dict.playGame}: ${g.title}`}
                          title={dict.playGame}
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlay(g.id);
                          }}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
                        >
                          <PlayIcon />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {visible.length === 0 && (
                <p className="m-0 mt-2 text-sm text-zinc-500">{dict.libraryNoResults}</p>
              )}
            </div>
          )}
        </div>
      )}
      {/* Ficha del juego seleccionado: panel fijo abajo del modal (sustituye a la antigua vista
            de detalle con «Volver»): versión y release de la cabecera Z, descripción del
            manifiesto cuando existe, idioma y soporte de guardado. Los datos vienen del
            listado; no hay petición adicional. Su «x» cierra la ficha y deselecciona la fila. */}
      {tab === "catalog" && selectedGame !== undefined && (
        <div className="relative shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2">
          <button
            type="button"
            aria-label={`${dict.close}: ${selectedGame.title}`}
            title={dict.close}
            onClick={() => setSelectedGameId(null)}
            className="absolute right-1.5 top-1.5 rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
          >
            <CloseIcon />
          </button>
          <p className="m-0 pr-7 text-sm font-medium text-zinc-900">{selectedGame.title}</p>
          <dl className="m-0 mt-1 flex flex-col gap-1 text-sm">
            <div className="flex gap-2">
              <dt className="w-40 shrink-0 text-zinc-500">{dict.libraryVersion}</dt>
              <dd className="m-0 text-zinc-900">{selectedGame.version}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-40 shrink-0 text-zinc-500">{dict.libraryRelease}</dt>
              <dd className="m-0 text-zinc-900">{selectedGame.release}</dd>
            </div>
            {selectedGame.description !== undefined && (
              <div className="flex gap-2">
                <dt className="w-40 shrink-0 text-zinc-500">{dict.libraryDescription}</dt>
                <dd className="m-0 max-h-24 overflow-y-auto text-zinc-900">
                  {selectedGame.description}
                </dd>
              </div>
            )}
            <div className="flex gap-2">
              <dt className="w-40 shrink-0 text-zinc-500">{dict.gameLanguage}</dt>
              <dd className="m-0 text-zinc-900">{selectedGame.gameLanguage ?? "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-40 shrink-0 text-zinc-500">{dict.settingsSave}</dt>
              <dd className="m-0 text-zinc-900">
                {selectedGame.savesSupported ? dict.adminYes : dict.adminNo}
              </dd>
            </div>
          </dl>
        </div>
      )}
      <div className="flex shrink-0 justify-end">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
        >
          {dict.close}
        </button>
      </div>
    </ModalShell>
  );
}

/**
 * Vista de búsqueda en IFDB (add-ifdb-download, redesign-ifdb-view): búsqueda con debounce de
 * 300 ms (mismo patrón que SearchDialog), resultados (título, autor, sistema) pulsables como en
 * el catálogo local y ficha del elegido en panel fijo abajo, con sus opciones de descarga y un
 * enlace externo a la página del juego en IFDB. Las opciones no descargables se muestran solo
 * como referencia externa.
 */
function IfdbPanel({ dict, onImported }: { readonly dict: Dict; readonly onImported: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<readonly IfdbSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  /** tuid de la fila seleccionada (ficha abierta abajo); null sin selección. */
  const [selectedTuid, setSelectedTuid] = useState<string | null>(null);
  const [game, setGame] = useState<IfdbGame | null>(null);
  /** Índice de la opción en descarga; null si no hay ninguna en curso. */
  const [downloading, setDownloading] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState(false);

  // Búsqueda con debounce y control de secuencia: las respuestas obsoletas se descartan. Una
  // consulta nueva deselecciona la fila (la ficha abierta quedaría huérfana de resultados).
  const seq = useRef(0);
  useEffect(() => {
    setSelectedTuid(null);
    setGame(null);
    setDownloadError(false);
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

  // La ficha se consulta a demanda de la selección; si falla se deselecciona la fila.
  useEffect(() => {
    if (selectedTuid === null) return;
    let cancelled = false;
    api
      .getIfdbGame(selectedTuid)
      .then((g) => {
        if (!cancelled) setGame(g);
      })
      .catch(() => {
        if (!cancelled) {
          setSelectedTuid(null);
          setGame(null);
          setDownloadError(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTuid]);

  /** Selecciona una fila de resultado; volver a pulsarla la deselecciona. */
  function toggleSelect(tuid: string): void {
    setSelectedTuid((cur) => (cur === tuid ? null : tuid));
    setGame(null);
    setDownloadError(false);
  }

  async function download(link: number): Promise<void> {
    if (selectedTuid === null) return;
    setDownloading(link);
    setDownloadError(false);
    try {
      await api.downloadIfdbGame(selectedTuid, link);
      onImported();
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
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
      {/* Resultados: la única zona con scroll del panel; la ficha va fija abajo (redesign-ifdb-view). */}
      <ul className="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-0">
        {results.map((r) => {
          const selected = selectedTuid === r.tuid;
          // Sublínea: solo lo declarado (author/sistema siempre string; año y valoración
          // pueden ser null y se omiten, sin dejar separadores huérfanos).
          const subline = [
            r.author,
            r.devsys,
            r.year,
            r.rating !== null ? `★ ${formatStars(r.rating)}` : null,
          ]
            .filter((s): s is string => s !== null && s !== "")
            .join(" · ");
          return (
            <li
              key={r.tuid}
              tabIndex={0}
              onClick={() => toggleSelect(r.tuid)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggleSelect(r.tuid);
                }
              }}
              className={`group flex cursor-pointer items-center gap-1 rounded-md ${
                selected ? "bg-zinc-100" : "hover:bg-zinc-100/60"
              }`}
            >
              <span className="flex min-w-0 flex-1 flex-col px-2 py-1.5">
                <span className="truncate text-sm text-zinc-800">{r.title}</span>
                <span className="truncate text-xs text-zinc-500">{subline}</span>
              </span>
              {/* Enlace a la página del juego en IFDB (pestaña nueva); no selecciona la fila. */}
              <a
                href={`https://ifdb.org/viewgame?id=${encodeURIComponent(r.tuid)}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${dict.ifdbViewOnIfdb}: ${r.title}`}
                title={dict.ifdbViewOnIfdb}
                onClick={(e) => e.stopPropagation()}
                className="flex shrink-0 items-center rounded p-1 text-zinc-400 opacity-0 hover:bg-zinc-200 hover:text-zinc-700 group-hover:opacity-100 group-focus-within:opacity-100 no-hover:opacity-100"
              >
                <ExternalLinkIcon />
              </a>
            </li>
          );
        })}
      </ul>
      {/* Ficha del juego seleccionado: panel fijo abajo del modal, misma geometría que la ficha
            del catálogo local; su «x» cierra la ficha y deselecciona la fila. */}
      {selectedTuid !== null && game !== null && (
        <div className="relative shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2">
          <button
            type="button"
            aria-label={`${dict.close}: ${game.title}`}
            title={dict.close}
            onClick={() => {
              setSelectedTuid(null);
              setGame(null);
              setDownloadError(false);
            }}
            className="absolute right-1.5 top-1.5 rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
          >
            <CloseIcon />
          </button>
          <div className="flex gap-3">
            {game.coverArtUrl !== null && (
              <img
                src={game.coverArtUrl}
                alt=""
                width={48}
                height={64}
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
                className="h-16 w-12 shrink-0 rounded object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="m-0 pr-7 text-sm font-medium text-zinc-900">{game.title}</p>
              <dl className="m-0 mt-1 flex flex-col gap-1 text-sm">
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
                {game.series !== null && (
                  <div className="flex gap-2">
                    <dt className="w-40 shrink-0 text-zinc-500">{dict.ifdbSeries}</dt>
                    <dd className="m-0 text-zinc-900">{game.series}</dd>
                  </div>
                )}
                {yearOf(game.firstPublished) !== null && (
                  <div className="flex gap-2">
                    <dt className="w-40 shrink-0 text-zinc-500">{dict.ifdbYear}</dt>
                    <dd className="m-0 text-zinc-900">{yearOf(game.firstPublished)}</dd>
                  </div>
                )}
                {game.genre !== null && (
                  <div className="flex gap-2">
                    <dt className="w-40 shrink-0 text-zinc-500">{dict.ifdbGenre}</dt>
                    <dd className="m-0 text-zinc-900">{game.genre}</dd>
                  </div>
                )}
                {game.language !== null && (
                  <div className="flex gap-2">
                    <dt className="w-40 shrink-0 text-zinc-500">{dict.ifdbLanguage}</dt>
                    <dd className="m-0 text-zinc-900">{languageName(game.language)}</dd>
                  </div>
                )}
                {game.tags.length > 0 && (
                  <div className="flex gap-2">
                    <dt className="w-40 shrink-0 text-zinc-500">{dict.ifdbTags}</dt>
                    <dd className="m-0 text-zinc-900">{game.tags.join(", ")}</dd>
                  </div>
                )}
                {game.rating !== null && (
                  <div className="flex gap-2">
                    <dt className="w-40 shrink-0 text-zinc-500">{dict.ifdbRating}</dt>
                    <dd className="m-0 text-zinc-900" title={dict.ifdbRatingsCount}>
                      ★ {formatStars(game.rating)}/5
                      {game.ratingCount > 0 ? ` (${String(game.ratingCount)})` : ""}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
          {game.description !== undefined && (
            <div className="mt-2">
              <p className="m-0 text-xs font-medium uppercase tracking-wide text-zinc-500">
                {dict.ifdbAbout}
              </p>
              <div className="mt-1 max-h-36 overflow-y-auto whitespace-pre-line text-sm text-zinc-800">
                {ifdbDescriptionToText(game.description)}
              </div>
            </div>
          )}
          {game.downloads.length > 0 && (
            <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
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
        </div>
      )}
    </div>
  );
}

/** Deriva el año de una fecha de IFDB («2022-05-11» o «2001»); null si no empieza por año. */
function yearOf(date: string | null): string | null {
  return date?.match(/^\d{4}/)?.[0] ?? null;
}

/** Formatea una valoración (escala 0–5) con como máximo un decimal: «4», «2.5». */
function formatStars(rating: number): string {
  return String(Math.round(rating * 10) / 10);
}

/** Nombre del idioma a partir de su código (locale del navegador); reserva al código crudo. */
function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Entidades con nombre que pueden aparecer en las descripciones de IFDB. */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/**
 * Decodifica entidades HTML en una sola pasada —lo decodificado no se vuelve a procesar—:
 * con nombre (conjunto acotado) o numérica decimal/hexadecimal con ceros iniciales
 * opcionales (`&#039;`, `&#x27`; la forma que emite IFDB es `&#039;`). Las no reconocidas
 * o inválidas se conservan tal cual, de modo que `&amp;#39;` no acaba en apóstrofo.
 */
function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#?[xX]?0*[0-9A-Za-z]+);/g, (match, body: string) => {
    if (!body.startsWith("#")) {
      return NAMED_ENTITIES[body] ?? match;
    }
    const isHex = body[1] === "x" || body[1] === "X";
    const digits = body.slice(isHex ? 2 : 1).replace(/^0+/, "");
    if (!/^[0-9A-Fa-f]+$/.test(digits)) return match;
    const cp = isHex ? parseInt(digits, 16) : Number(digits);
    if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff) return match;
    try {
      return String.fromCodePoint(cp);
    } catch {
      return match;
    }
  });
}

/**
 * Convierte la descripción HTML de IFDB en texto plano: los saltos (`<br>` y cierres de bloque)
 * se conservan como saltos de línea y el resto de etiquetas se elimina. Las entidades se
 * decodifican DESPUÉS de quitar las etiquetas, de modo que ningún HTML vuelve a procesarse.
 */
export function ifdbDescriptionToText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|ul|ol|h[1-6]|table|tr|blockquote)\s*>/gi, "\n")
      .replace(/<li[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Icono de cerrar (x): cierra la ficha del juego seleccionado (deselecciona la fila). */
function CloseIcon() {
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
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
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

/** Icono de enlace externo (cuadro con flecha): abre el juego en IFDB en una pestaña nueva. */
function ExternalLinkIcon() {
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
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}
