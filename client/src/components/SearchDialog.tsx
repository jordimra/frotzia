import { useEffect, useRef, useState } from "react";
import { api, type GameItem, type SessionSearchResult } from "../api.js";
import type { Dict } from "../i18n.js";
import { ModalShell } from "./ModalShell.js";

interface Props {
  readonly dict: Dict;
  readonly games: readonly GameItem[];
  /** Resultado de partida: cierra el modal y abre su conversación. */
  readonly onOpenSession: (id: string, title: string) => void;
  /** Resultado de juego: cierra el modal y abre «Nueva partida» sin preselección. */
  readonly onPlayGame: () => void;
  /** Cierra el modal (Escape, «Cancelar» o re-clic en «Buscar»). */
  readonly onClose: () => void;
}

/**
 * Modal de búsqueda global (move-search-to-modal): campo con foco, filtros [Todo, Juegos,
 * Partidas], juegos filtrados en cliente y partidas del endpoint con debounce de 300 ms y
 * extracto (comportamiento de add-global-search, ahora en superficie modal). El panel de tamaño
 * fijo y el portal proceden de ModalShell; el estado de la consulta vive dentro del modal: al
 * desmontar se descarta, así que reabrir empieza siempre vacío.
 */
export function SearchDialog({ dict, games, onOpenSession, onPlayGame, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "games" | "sessions">("all");
  /** Partidas coincidentes devueltas por el endpoint de búsqueda. */
  const [results, setResults] = useState<readonly SessionSearchResult[]>([]);
  /** La búsqueda de partidas está en curso (debounce pendiente o petición en vuelo). */
  const [loading, setLoading] = useState(false);

  // Búsqueda de partidas con debounce de 300 ms (add-global-search, D3): solo con consulta
  // activa y un filtro que no excluya juegos. Alternar «Todo» y «Partidas» no vuelve a
  // consultar (la consulta es la misma). Las respuestas obsoletas se descartan por secuencia:
  // el usuario puede seguir escribiendo mientras la petición anterior vuela.
  const seq = useRef(0);
  const excludesGames = filter === "games";
  useEffect(() => {
    const q = query.trim();
    if (q === "" || excludesGames) {
      seq.current += 1;
      setResults([]);
      setLoading(false);
      return;
    }
    const current = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .searchSessions(q)
        .then((res) => {
          if (seq.current !== current) return;
          setResults(res.results);
          setLoading(false);
        })
        .catch(() => {
          if (seq.current !== current) return;
          setResults([]);
          setLoading(false);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [query, excludesGames]);

  const needle = query.trim().toLowerCase();
  /** Juegos del catálogo cuyo título contiene la consulta (filtrado en cliente). */
  const matchingGames =
    needle === "" ? [] : games.filter((g) => g.title.toLowerCase().includes(needle));
  /** Mientras el filtro incluye partidas y la búsqueda vuela, no se anuncia «sin resultados». */
  const sessionsPending = filter !== "games" && loading;
  /** Aviso de «sin resultados» para el filtro activo. */
  const noResults =
    needle !== "" &&
    !sessionsPending &&
    (filter === "games"
      ? matchingGames.length === 0
      : filter === "sessions"
        ? results.length === 0
        : matchingGames.length === 0 && results.length === 0);

  return (
    <ModalShell titleId="search-title" title={dict.search}>
      <input
        type="search"
        aria-label={dict.search}
        placeholder={dict.searchPlaceholder}
        value={query}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
        className="shrink-0 w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 focus:outline-none"
      />
      {needle !== "" && (
        /* Filtros de resultados [Todo, Juegos, Partidas]. */
        <div className="flex shrink-0 gap-1" role="group" aria-label={dict.search}>
          {(
            [
              ["all", dict.searchTabAll],
              ["games", dict.searchTabGames],
              ["sessions", dict.searchTabSessions],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-md px-2 py-1 text-xs font-medium ${
                filter === value
                  ? "bg-zinc-200 text-zinc-900"
                  : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {filter !== "sessions" && matchingGames.length > 0 && (
          <section className="flex flex-col gap-1">
            <h3 className="m-0 px-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              {dict.searchTabGames}
            </h3>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {matchingGames.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={onPlayGame}
                    className="w-full truncate rounded-md px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
                  >
                    {g.title}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {filter !== "games" &&
          (loading ? (
            <p role="status" className="m-0 px-2 text-sm text-zinc-500">
              …
            </p>
          ) : results.length > 0 ? (
            <section className="flex flex-col gap-1">
              <h3 className="m-0 px-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                {dict.searchTabSessions}
              </h3>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {results.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => onOpenSession(r.id, r.title)}
                      className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-100"
                    >
                      <span className="truncate font-medium text-zinc-800">{r.title}</span>
                      {r.excerpt !== undefined && (
                        <span className="truncate text-xs text-zinc-500">{r.excerpt}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null)}
        {noResults && <p className="m-0 px-2 text-sm text-zinc-500">{dict.searchNoResults}</p>}
      </div>
      <div className="flex shrink-0 justify-end">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
        >
          {dict.cancel}
        </button>
      </div>
    </ModalShell>
  );
}
