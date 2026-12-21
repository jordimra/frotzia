import { useEffect, useRef, useState } from "react";

/** Retardo del debounce de las consultas (300 ms, add-global-search D3). */
const DEBOUNCE_MS = 300;

export interface DebouncedQueryOptions {
  /** Si la consulta está activa: en falso (o consulta vacía tras trim) se limpian resultados. */
  readonly enabled?: boolean;
  /** Se ejecuta en cada cambio de consulta, antes de validarla (p. ej. deseleccionar una fila
   * cuya ficha quedaría huérfana de resultados). */
  readonly onQueryChange?: () => void;
}

/**
 * Debounce (300 ms) + descarte de respuestas obsoletas por secuencia para consultas de búsqueda
 * (SearchDialog y la pestaña IFDB de LibraryDialog). `search` y `onQueryChange` se leen por ref:
 * su identidad cambia en cada render y no debe reiniciar el debounce.
 */
export function useDebouncedQuery<TItem>(
  query: string,
  search: (q: string) => Promise<{ results: readonly TItem[] }>,
  options: DebouncedQueryOptions = {},
): { results: readonly TItem[]; loading: boolean; error: boolean } {
  const [results, setResults] = useState<readonly TItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  const callbacks = useRef({ search, onQueryChange: options.onQueryChange });
  callbacks.current = { search, onQueryChange: options.onQueryChange };
  const enabled = options.enabled ?? true;
  useEffect(() => {
    callbacks.current.onQueryChange?.();
    const q = query.trim();
    if (q === "" || !enabled) {
      seq.current += 1;
      setResults([]);
      setLoading(false);
      setError(false);
      return;
    }
    const current = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      callbacks.current
        .search(q)
        .then((res) => {
          if (seq.current !== current) return;
          setResults(res.results);
          setError(false);
          setLoading(false);
        })
        .catch(() => {
          if (seq.current !== current) return;
          setResults([]);
          setError(true);
          setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, enabled]);
  return { results, loading, error };
}
