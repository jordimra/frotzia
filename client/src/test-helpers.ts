/**
 * Ayudas compartidas por los tests del cliente (solo se importan desde `.test.ts[x]`; nunca del
 * código de producción). Sustituyen las fábricas de mock de API, las fixtures y el observer de
 * `IntersectionObserver` duplicados entre ficheros de test.
 */
import { afterEach, vi } from "vitest";
import type { GameItem, SessionSummary, TurnView } from "./api.js";

/** Sustituciones de métodos de `api` (o de exportaciones de primera clase) por mocks. */
type Overrides = Record<string, (...args: never[]) => unknown>;

/**
 * Construye el objeto de reemplazo del módulo `api.js` dentro de la fábrica de `vi.mock`:
 * conserva el módulo real y sustituye los métodos de `api` y las exportaciones de primera clase
 * indicados. Úsalo DENTRO de la fábrica importando este módulo dinámicamente con
 * `vi.importActual`: `vi.mock` se hoistea y la fábrica no puede depender de importaciones
 * estáticas del fichero de test.
 */
export async function mockApiMethods(
  apiOverrides: Overrides = {},
  topLevelOverrides: Overrides = {},
): Promise<Record<string, unknown>> {
  const actual = await vi.importActual<typeof import("./api.js")>("./api.js");
  return {
    ...actual,
    ...topLevelOverrides,
    api: { ...actual.api, ...apiOverrides },
  };
}

/** Fixture de juego del catálogo con valores por defecto razonables. */
export function makeGame(overrides: Partial<GameItem> = {}): GameItem {
  return {
    id: "zoo",
    title: "Zoo",
    savesSupported: true,
    version: 3,
    release: 8,
    gameLanguage: null,
    languageStatus: "pending",
    saveVerb: "save",
    ...overrides,
  };
}

/** Fixture de resumen de partida con valores por defecto razonables. */
export function makeSessionSummary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: "s1",
    gameId: "advent",
    title: "Partida 1",
    activeTurn: 1,
    lastActivityAt: "2026-01-01T00:00:00.000Z",
    pinned: false,
    archived: false,
    continuable: true,
    readOnly: false,
    savesSupported: true,
    ...overrides,
  };
}

/** Fixture de detalle de turno con valores por defecto razonables. */
export function makeTurnDetail(overrides: Partial<TurnView> = {}): TurnView {
  return {
    number: 0,
    input: "",
    command: "",
    rawOutput: "",
    styledOutput: null,
    fallbackReason: null,
    ...overrides,
  };
}

/** Mock de IntersectionObserver: los tests disparan la intersección del centinela a mano. */
export class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  private readonly cb: IntersectionObserverCallback;
  targets: Element[] = [];
  constructor(cb: IntersectionObserverCallback) {
    this.cb = cb;
    MockIntersectionObserver.instances.push(this);
  }
  observe(el: Element): void {
    this.targets.push(el);
  }
  unobserve(el: Element): void {
    this.targets = this.targets.filter((t) => t !== el);
  }
  disconnect(): void {
    this.targets.length = 0;
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  /** Simula que el usuario se desplaza cerca del final del listado. */
  intersect(): void {
    this.cb(
      this.targets.map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry),
      this as unknown as IntersectionObserver,
    );
  }
}

/**
 * Registra el observer global: vacía las instancias, sustituye `IntersectionObserver` por el mock
 * y limpia las instancias entre tests. Debe llamarse desde el cuerpo de un `describe` (registra
 * su propio `afterEach` en ese ámbito).
 */
export function stubIntersectionObserver(): void {
  MockIntersectionObserver.instances.length = 0;
  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
  afterEach(() => {
    MockIntersectionObserver.instances.length = 0;
  });
}
