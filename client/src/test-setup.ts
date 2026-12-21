import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

/**
 * Setup de Vitest (solo tests).
 *
 * Node 22+ define `localStorage` como un acceso experimental que devuelve `undefined` sin
 * `--localstorage-file`, y sombra el `localStorage` de jsdom. Instalamos un `Storage` en
 * memoria para que los tests vean el mismo comportamiento que un navegador real.
 */
class MemoryStorage implements Storage {
  #map = new Map<string, string>();

  get length(): number {
    return this.#map.size;
  }

  clear(): void {
    this.#map.clear();
  }

  getItem(key: string): string | null {
    return this.#map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.#map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.#map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.#map.set(key, String(value));
  }
}

Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  writable: true,
  value: new MemoryStorage(),
});

/**
 * Limpieza global entre tests: desmonta lo renderizado y vacía el historial de llamadas de los
 * mocks. `vi.clearAllMocks` no borra implementaciones (`vi.fn(impl)` y `mockResolvedValue`
 * sobreviven); para eso están los `mockReset`/`restoreAllMocks` locales de cada suite.
 */
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
