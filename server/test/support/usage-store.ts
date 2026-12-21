/**
 * `UsageStore` en memoria (la misma interfaz que consume `LlmQuota`) con contadores accesibles.
 * Sustituye las reimplementaciones duplicadas en las suites de pruebas.
 */
import type { UsageStore } from "../../src/llm/quota.js";

export interface MemoryUsage extends UsageStore {
  tokens: number;
  requests: number;
}

/** Almacén con los contadores iniciales indicados (por defecto, 0 peticiones y 0 tokens). */
export function memoryUsage(initial?: { tokens?: number; requests?: number }): MemoryUsage {
  const store = { tokens: initial?.tokens ?? 0, requests: initial?.requests ?? 0 };
  return Object.assign(store, {
    async get() {
      return { requests: store.requests, tokens: store.tokens };
    },
    async add(_userId: string, _day: string, requests: number, tokens: number) {
      store.requests += requests;
      store.tokens += tokens;
    },
  });
}
