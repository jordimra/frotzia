/**
 * Tests unitarios de `useDebouncedQuery` (centralize-client-ui-boilerplate): el debounce de
 * 300 ms no consulta antes de tiempo y las respuestas obsoletas se descartan por secuencia.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDebouncedQuery } from "./use-debounced-query.js";

describe("useDebouncedQuery", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("no consulta antes de 300 ms y lo hace después", async () => {
    vi.useFakeTimers();
    const search = vi.fn(async (q: string) => ({ results: [`r:${q}`] }));
    const { result } = renderHook(({ query }) => useDebouncedQuery(query, search), {
      initialProps: { query: "lamp" },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(search).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(search).toHaveBeenCalledWith("lamp");
    expect(result.current.results).toEqual(["r:lamp"]);
    expect(result.current.loading).toBe(false);
  });

  it("descarta respuestas obsoletas por secuencia", async () => {
    vi.useFakeTimers();
    let resolveFirst: ((v: { results: readonly string[] }) => void) | undefined;
    const searched: string[] = [];
    const search = vi.fn((q: string) => {
      searched.push(q);
      if (q === "a")
        return new Promise<{ results: readonly string[] }>((r) => {
          resolveFirst = r;
        });
      return Promise.resolve({ results: [`r:${q}`] });
    });
    const { result, rerender } = renderHook(({ query }) => useDebouncedQuery(query, search), {
      initialProps: { query: "a" },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(searched).toEqual(["a"]);
    rerender({ query: "ab" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(searched).toEqual(["a", "ab"]);
    expect(result.current.results).toEqual(["r:ab"]);
    // La respuesta obsoleta de «a» llega tarde: no debe pisar los resultados vigentes.
    await act(async () => {
      resolveFirst?.({ results: ["stale"] });
    });
    expect(result.current.results).toEqual(["r:ab"]);
  });

  it("consulta vacía o deshabilitada limpia resultados sin consultar", async () => {
    vi.useFakeTimers();
    const search = vi.fn(async (q: string) => ({ results: [`r:${q}`] }));
    const { result, rerender } = renderHook(
      ({ query, enabled }) => useDebouncedQuery(query, search, { enabled }),
      { initialProps: { query: "lamp", enabled: true } },
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(result.current.results).toEqual(["r:lamp"]);
    rerender({ query: "lamp", enabled: false });
    expect(result.current.results).toEqual([]);
    expect(result.current.loading).toBe(false);
    rerender({ query: "  ", enabled: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(search).toHaveBeenCalledTimes(1);
  });
});
