/**
 * Rutas de partidas (10.1) sin dfrotz: autenticación, aislamiento entre usuarios, listados,
 * ajustes, meta-comandos, traducción con cupo, borrado. Los turnos con proceso real van en
 * los tests gated por DFROTZ_PATH.
 */
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "../src/store/repositories.js";
import { MAX_INTRO_INPUTS } from "../src/game/discovery.js";
import { parseZHeader, type ZHeader } from "../src/game/zheader.js";
import { ProcessPool } from "../src/game/process-pool.js";
import { Interpreter } from "../src/game/interpreter.js";
import type { LiveGame } from "../src/game/turn-engine.js";
import { registerGameRoutes, type GameSlot } from "../src/web/game-routes.js";
import { IntroStreamRegistry, type IntroSubscriber } from "../src/web/intro-stream.js";
import { LlmQuota, LlmLimitError } from "../src/llm/quota.js";
import { LruCache } from "../src/style/lru.js";
import type {
  LlmProvider,
  StyleResult,
  TranslateContext,
  TranslationResult,
} from "../src/llm/provider.js";
import type { CatalogGame } from "../src/game/catalog.js";
import type { EffectiveSettings } from "../src/settings/index.js";
import { ORIGIN, TEST_SETUP_TIMEOUT_MS } from "./support/constants.js";
import { userWithSession } from "./support/auth-helpers.js";
import { memoryUsage } from "./support/usage-store.js";
import { cleanCollections, startTestStack, type TestStack } from "./support/test-stack.js";
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");

/** Configuración efectiva por defecto de estos tests (sin LLM ni overrides). */
const SETTINGS: EffectiveSettings = {
  llm: null,
  thresholds: {
    gameLangMinTextChars: 400,
    gameLangConfidence: 0.8,
    inputTranslationConfidence: 0.7,
  },
  quotas: { requestsPerMinute: 60, dailyTokenBudget: 1000 },
};

/** Salida en español suficiente para que la detección automática fije el idioma (≥ 400 chars). */
const SPANISH =
  "En el corazón del antiguo bosque, los árboles susurran secretos a quien sabe escuchar. " +
  "Un sendero de piedra serpentea entre helechos y musgo, llevando al viajero hacia una cabaña " +
  "abandonada cuya puerta entreabierta invita a entrar. Dentro, el polvo cubre una mesa de roble " +
  "y una lámpara de aceite espera ser encendida por una mano valiente. Las ventanas dejan pasar " +
  "una luz débil, y en las paredes hay dibujos de caballos que nadie recuerda haber pintado.";

/** Parsea las líneas de un stream pino en memoria capturado (add-structured-logging). */
function parseLogLines(lines: readonly string[]): Array<Record<string, unknown>> {
  return lines.map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe("rutas de partidas (integración, sin dfrotz)", () => {
  let stack: TestStack;
  let repos: Repositories;
  let catalog: CatalogGame[];
  let story: ZHeader;
  let translate: (input: string, ctx?: TranslateContext) => Promise<TranslationResult>;

  beforeAll(async () => {
    stack = await startTestStack({ dbName: "frotzia_routes_test" });
    repos = stack.repos;
    const parsed = parseZHeader(new Uint8Array(await readFile(ADVENT)));
    if (!parsed.ok) throw new Error("cabecera de Advent no válida");
    story = parsed.header;
    catalog = [
      {
        gameId: "advent",
        title: "Advent",
        absolutePath: ADVENT,
        header: parsed.header,
        introInputs: [],
        saves: true,
      },
    ];
    await repos.games.upsert({
      _id: "advent",
      storyPath: ADVENT,
      title: "Advent",
      header: {
        version: parsed.header.version,
        release: parsed.header.release,
        serial: parsed.header.serial,
        checksum: parsed.header.checksum,
      },
      gameLanguage: { code: "en", confidence: 1, source: "manual" },
      status: "confirmed",
      saveVerb: "save",
    });
  }, TEST_SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    translate = async () => {
      throw new Error("sin proveedor");
    };
    await cleanCollections(stack.db, [
      "users",
      "authSessions",
      "playSessions",
      "turns",
      "saves",
      "glossary",
      "settings",
    ]);
    // Aislamiento de disable-games-from-admin: el documento del catálogo sobrevive entre tests
    // (no se limpia arriba) y nadie debe heredar un advent deshabilitado.
    await repos.games.setDisabled("advent", false);
  });

  afterAll(async () => {
    await stack?.close();
  }, TEST_SETUP_TIMEOUT_MS);

  function buildApp(
    opts: {
      withStyling?: boolean;
      pool?: ProcessPool<GameSlot>;
      styleTurn?: (raw: string) => Promise<StyleResult>;
      /** Directorio de historias para la curaduría de descripciones; sin uso en el resto. */
      storiesDir?: string;
      reloadCatalog?: () => Promise<void>;
      /** Logger para probar el trazado (add-structured-logging); por defecto desactivado. */
      logger?: FastifyServerOptions["logger"];
      /** Configuración efectiva alternativa; por defecto SETTINGS. */
      settings?: EffectiveSettings;
    } = {},
  ): FastifyInstance {
    const app = Fastify({ logger: opts.logger ?? false });
    const quota = new LlmQuota({ usage: memoryUsage() });
    const authDeps = {
      repos,
      providers: {} as never,
      admins: [],
      ttlDays: 30,
      publicOrigin: ORIGIN,
    };
    registerGameRoutes(app, {
      client: stack.client,
      repos,
      pool:
        opts.pool ??
        new ProcessPool<GameSlot>({ maxGlobal: 5, maxPerUser: 2, idleTimeoutMs: 60_000 }),
      catalog,
      dfrotzPath: "/nonexistent/dfrotz",
      saveTmpDir: join(here, "..", ".tmp-routes"),
      storiesDir: opts.storiesDir ?? join(here, "..", ".tmp-routes-stories"),
      reloadCatalog: opts.reloadCatalog ?? (async () => undefined),
      limits: { turnTimeoutMs: 2000, turnQuiescenceMs: 300, maxOutputChars: 20_000 },
      maxInputChars: 300,
      settingsFor: async () => opts.settings ?? SETTINGS,
      translatorFor: (userId) =>
        quota.guard(
          userId,
          { translate: (input, ctx) => translate(input, ctx) } as Pick<LlmProvider, "translate">,
          SETTINGS.quotas,
        ),
      ...(opts.withStyling
        ? {
            stylingFor: () => ({
              provider: {
                styleTurn: opts.styleTurn ?? (async () => ({ text: "", mappings: [] })),
              },
              timeoutMs: 1000,
              cache: new LruCache<string, StyleResult>(10),
            }),
          }
        : {}),
      auth: authDeps,
    });
    return app;
  }

  async function seedSession(
    userId: string,
    opts: {
      id?: string;
      gameId?: string;
      playerLanguage?: string;
      lastActivityAt?: Date;
      turns?: number;
      status?: "creating" | "ready" | "failed";
      statusError?: string;
      stylingEnabled?: boolean;
      normalizationEnabled?: boolean;
      gameLanguage?: string;
      fallbackReason?: string;
    } = {},
  ) {
    const id = opts.id ?? randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId,
      gameId: opts.gameId ?? "advent",
      playerLanguage: opts.playerLanguage ?? "en",
      stylingEnabled: opts.stylingEnabled ?? false,
      ...(opts.normalizationEnabled !== undefined
        ? { normalizationEnabled: opts.normalizationEnabled }
        : {}),
      activeTurn: (opts.turns ?? 0) - 1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: opts.lastActivityAt ?? new Date(),
      ...(opts.status !== undefined ? { status: opts.status } : {}),
      ...(opts.statusError !== undefined ? { statusError: opts.statusError } : {}),
      ...(opts.gameLanguage !== undefined ? { gameLanguage: opts.gameLanguage } : {}),
    });
    for (let n = 0; n < (opts.turns ?? 0); n++) {
      await repos.turns.insert({
        playSessionId: id,
        number: n,
        input: n === 0 ? "" : `cmd${n}`,
        command: n === 0 ? "" : `cmd${n}`,
        rawOutput: `salida ${n}`,
        ...(opts.fallbackReason !== undefined ? { fallbackReason: opts.fallbackReason } : {}),
        createdAt: new Date(),
      });
    }
    return id;
  }

  const post = (
    app: FastifyInstance,
    url: string,
    u: { cookie: string; csrf: string },
    payload: unknown,
  ) =>
    app.inject({
      method: "POST",
      url,
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
      },
      payload: payload as Record<string, unknown>,
    });

  it("sin sesión responde 401 en catálogo y partidas", async () => {
    const app = buildApp();
    expect((await app.inject({ method: "GET", url: "/games" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/games/advent" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/sessions" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/sessions/search?q=x" })).statusCode).toBe(401);
  });

  it("el catálogo expone id, título, guardado, versión, idioma y verbo de guardar, nunca rutas del sistema de ficheros", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const res = await app.inject({ method: "GET", url: "/games", headers: { cookie: u.cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: story.version,
          release: story.release,
          gameLanguage: "en",
          languageStatus: "confirmed",
          saveVerb: "save",
        },
      ],
    });
    expect(res.body).not.toContain("Advent.z5");
  });

  it("el catálogo expone gameLanguage nulo y pendiente para el juego sin idioma", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    catalog.push({
      gameId: "nolang",
      title: "NoLang",
      absolutePath: ADVENT,
      header: story,
      introInputs: [],
      saves: true,
    });
    await repos.games.upsert({
      _id: "nolang",
      storyPath: ADVENT,
      title: "NoLang",
      header: {
        version: story.version,
        release: story.release,
        serial: story.serial,
        checksum: story.checksum,
      },
      gameLanguage: { code: null, confidence: 0, source: "auto" },
      status: "pending",
      saveVerb: "save",
    });
    try {
      const res = await app.inject({
        method: "GET",
        url: "/games",
        headers: { cookie: u.cookie },
      });
      const games = res.json().games as Array<{
        id: string;
        gameLanguage: string | null;
        languageStatus: string;
      }>;
      expect(games.find((g) => g.id === "nolang")).toMatchObject({
        gameLanguage: null,
        languageStatus: "pending",
      });
    } finally {
      catalog.pop();
    }
  });

  it("el listado añade la descripción del manifiesto solo cuando se declara", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    catalog.push({
      gameId: "desc",
      title: "Desc",
      absolutePath: ADVENT,
      header: story,
      introInputs: [],
      saves: true,
      description: "Una casa al final del camino.",
    });
    try {
      const res = await app.inject({
        method: "GET",
        url: "/games",
        headers: { cookie: u.cookie },
      });
      const games = res.json().games as Array<{ id: string; description?: string }>;
      expect(games.find((g) => g.id === "desc")).toMatchObject({
        description: "Una casa al final del camino.",
      });
      // Los juegos sin descripción declarada no incluyen la clave.
      expect(games.find((g) => g.id === "advent")).not.toHaveProperty("description");
    } finally {
      catalog.pop();
    }
  });

  // Detalle de juego (add-game-library): versión, release y descripción del manifiesto; nunca
  // rutas del sistema de ficheros ni serial/checksum de la cabecera.
  it("el detalle de un juego expone sus campos sin rutas ni serial/checksum", async () => {
    // El mapa de juegos se construye al registrar las rutas: la entrada va antes que buildApp().
    catalog.push({
      gameId: "detalle",
      title: "Detalle",
      absolutePath: ADVENT,
      header: story,
      introInputs: [],
      saves: false,
      description: "Una historia de prueba.",
    });
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    try {
      const res = await app.inject({
        method: "GET",
        url: "/games/detalle",
        headers: { cookie: u.cookie },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        id: "detalle",
        title: "Detalle",
        version: story.version,
        release: story.release,
        description: "Una historia de prueba.",
        savesSupported: false,
        gameLanguage: null,
      });
      expect(res.body).not.toContain("Advent.z5");
      expect(res.body).not.toContain(story.serial);
      expect(res.body).not.toContain("checksum");
    } finally {
      catalog.pop();
    }
  });

  it("el detalle de un juego sin descripción declarada no incluye el campo", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const res = await app.inject({
      method: "GET",
      url: "/games/advent",
      headers: { cookie: u.cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).not.toHaveProperty("description");
  });

  it("el detalle de un gameId desconocido responde 404", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const res = await app.inject({
      method: "GET",
      url: "/games/nope",
      headers: { cookie: u.cookie },
    });
    expect(res.statusCode).toBe(404);
  });

  // Paginación del listado (add-session-infinite-scroll, D1).

  it("GET /sessions pagina con limit/offset, mantiene el orden y clampa los valores", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const base = Date.parse("2026-01-01T00:00:00.000Z");
    const ids: string[] = [];
    for (let n = 0; n < 5; n++) {
      ids.push(await seedSession(u.id, { lastActivityAt: new Date(base + n * 60_000) }));
    }
    const get = async (qs: string): Promise<string[]> => {
      const res = await app.inject({
        method: "GET",
        url: `/sessions${qs}`,
        headers: { cookie: u.cookie },
      });
      expect(res.statusCode).toBe(200);
      return (res.json() as { sessions: Array<{ id: string }> }).sessions.map((s) => s.id);
    };

    // Sin parámetros: defecto 50, el listado completo en orden de actividad descendente.
    expect(await get("")).toEqual([...ids].reverse());
    // Las páginas no se solapan y cubren el listado en orden estable.
    expect(await get("?limit=2")).toEqual([ids[4], ids[3]]);
    expect(await get("?limit=2&offset=2")).toEqual([ids[2], ids[1]]);
    expect(await get("?limit=2&offset=4")).toEqual([ids[0]]);
    // Clamp: por encima del máximo se recorta al total; por debajo del mínimo, a 1; offset
    // negativo cae en 0.
    expect(await get("?limit=500")).toHaveLength(5);
    expect(await get("?limit=0")).toHaveLength(1);
    expect(await get("?limit=-3&offset=-7")).toEqual([ids[4]]);
  });

  // Exportación e importación de saves (add-save-export-import).

  /** Construye un save IFZS mínimo con IFhd coherente con la cabecera de Advent. */
  function buildAdventSave(
    opts: { release?: number; serial?: string; checksum?: number } = {},
  ): Buffer {
    const chunk = (id: string, data: Buffer): Buffer => {
      const head = Buffer.alloc(8);
      head.write(id, 0, "latin1");
      head.writeUInt32BE(data.length, 4);
      const pad = data.length % 2 === 1 ? Buffer.alloc(1) : Buffer.alloc(0);
      return Buffer.concat([head, data, pad]);
    };
    const ifhdData = Buffer.alloc(13);
    ifhdData.writeUInt16BE(opts.release ?? story.release, 0);
    ifhdData.write(opts.serial ?? story.serial, 2, "latin1");
    ifhdData.writeUInt16BE(opts.checksum ?? story.checksum, 8);
    ifhdData.writeUIntBE(0x4000, 10, 3);
    const body = Buffer.concat([
      Buffer.from("IFZS", "latin1"),
      chunk("IFhd", ifhdData),
      chunk("Stks", Buffer.from([1, 2, 3])),
    ]);
    const form = Buffer.alloc(8);
    form.write("FORM", 0, "latin1");
    form.writeUInt32BE(body.length, 4);
    return Buffer.concat([form, body]);
  }

  /** Partida con tres turnos (0 a 2) y un save distinguible por turno. */
  async function seedGameWithSaves(userId: string): Promise<string> {
    const id = await seedSession(userId, { turns: 3 });
    for (let n = 0; n <= 2; n++) {
      await repos.saves.insert({
        playSessionId: id,
        turnNumber: n,
        data: new Uint8Array([n + 10, n + 20, n + 30]),
        createdAt: new Date(),
      });
    }
    return id;
  }

  const postSave = (
    app: FastifyInstance,
    url: string,
    u: { cookie: string; csrf: string },
    payload: Buffer,
  ) =>
    app.inject({
      method: "POST",
      url,
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/octet-stream",
      },
      payload,
    });

  it("GET /sessions/:id/save sin sesión responde 401", async () => {
    const app = buildApp();
    const res = await app.inject({ method: "GET", url: `/sessions/${randomUUID()}/save` });
    expect(res.statusCode).toBe(401);
  });

  it("GET /sessions/:id/save sin save persistido responde 404", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = await seedSession(u.id);
    const res = await app.inject({
      method: "GET",
      url: `/sessions/${id}/save`,
      headers: { cookie: u.cookie },
    });
    expect(res.statusCode).toBe(404);
  });

  it("GET /sessions/:id/save de una partida ajena responde 404", async () => {
    const app = buildApp();
    const owner = await userWithSession(repos, "a");
    const other = await userWithSession(repos, "b");
    const id = await seedGameWithSaves(owner.id);
    const res = await app.inject({
      method: "GET",
      url: `/sessions/${id}/save`,
      headers: { cookie: other.cookie },
    });
    expect(res.statusCode).toBe(404);
  });

  it("GET /sessions/:id/save descarga el último save con bytes idénticos y nombre derivado", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = await seedGameWithSaves(u.id);
    const res = await app.inject({
      method: "GET",
      url: `/sessions/${id}/save`,
      headers: { cookie: u.cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/octet-stream");
    expect(res.headers["content-disposition"]).toBe(`attachment; filename="${id}-2.qzl"`);
    // Save del turno 2: bytes [2+10, 2+20, 2+30].
    expect([...res.rawPayload]).toEqual([12, 22, 32]);
  });

  it("POST /sessions/:id/save sin sesión responde 401", async () => {
    const app = buildApp();
    const res = await postSave(
      app,
      `/sessions/${randomUUID()}/save`,
      { cookie: "", csrf: "" },
      buildAdventSave(),
    );
    expect(res.statusCode).toBe(401);
  });

  it("POST /sessions/:id/save de una partida ajena responde 404 y no la modifica", async () => {
    const app = buildApp();
    const owner = await userWithSession(repos, "a");
    const other = await userWithSession(repos, "b");
    const id = await seedGameWithSaves(owner.id);
    const res = postSave(app, `/sessions/${id}/save`, other, buildAdventSave());
    expect((await res).statusCode).toBe(404);
    expect((await repos.turns.listBySession(id)).map((t) => t.number)).toEqual([0, 1, 2]);
  });

  it("POST /sessions/:id/save con fichero corrupto responde 400 y no modifica la partida", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = await seedGameWithSaves(u.id);
    const res = await postSave(app, `/sessions/${id}/save`, u, Buffer.from("esto no es un save"));
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: "invalid_save" });
    expect((await repos.turns.listBySession(id)).map((t) => t.number)).toEqual([0, 1, 2]);
    expect(await repos.saves.count()).toBe(3);
  });

  it("POST /sessions/:id/save con un save de otra historia responde 400", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = await seedGameWithSaves(u.id);
    const res = await postSave(
      app,
      `/sessions/${id}/save`,
      u,
      buildAdventSave({ serial: "999999" }),
    );
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: "invalid_save" });
    expect((await repos.turns.listBySession(id)).map((t) => t.number)).toEqual([0, 1, 2]);
  });

  it("POST /sessions/:id/save que excede el tamaño máximo responde 413", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = await seedGameWithSaves(u.id);
    const res = await postSave(app, `/sessions/${id}/save`, u, Buffer.alloc(16 * 1024 * 1024 + 1));
    expect(res.statusCode).toBe(413);
    expect((await repos.turns.listBySession(id)).map((t) => t.number)).toEqual([0, 1, 2]);
  });

  it("POST /sessions/:id/save válido reemplaza el historial por el save base del turno 0", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = await seedGameWithSaves(u.id);
    const imported = buildAdventSave();
    const res = await postSave(app, `/sessions/${id}/save`, u, imported);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ restored: true });
    const turns = await repos.turns.listBySession(id);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ number: 0, input: "" });
    expect(await repos.saves.count()).toBe(1);
    const base = await repos.saves.findByTurn(id, 0);
    expect(base).not.toBeNull();
    expect(Buffer.from(base!.data.buffer.subarray(0, base!.data.length()))).toEqual(imported);
    expect(await repos.playSessions.findById(id)).toMatchObject({ activeTurn: 0, version: 1 });
  });

  it("crear partida con juego desconocido o idioma no soportado responde 404 / 400", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    expect((await post(app, "/sessions", u, { gameId: "nope" })).statusCode).toBe(404);
    expect(
      (await post(app, "/sessions", u, { gameId: "advent", playerLanguage: "xx" })).statusCode,
    ).toBe(400);
  });

  it("crear partida responde 201 de inmediato y la preparación fallida la marca failed", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const res = await post(app, "/sessions", u, { gameId: "advent", playerLanguage: "en" });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { id: string };
    expect(body.id).toBeTruthy();
    // La respuesta ya no lleva la intro: la preparación corre en segundo plano (D1).
    expect(res.body).not.toContain("intro");
    // En este arnés dfrotz no existe: la tarea de preparación falla al lanzarlo (spawn_failed).
    let doc = await repos.playSessions.findById(body.id);
    for (let i = 0; i < 200 && doc?.status !== "failed"; i++) {
      await new Promise((r) => setTimeout(r, 25));
      doc = await repos.playSessions.findById(body.id);
    }
    expect(doc?.status).toBe("failed");
    expect(doc?.statusError).toBe("spawn_failed");
  });

  it("crear partida persiste el idioma del juego y el detalle lo expone", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const res = await post(app, "/sessions", u, {
      gameId: "advent",
      playerLanguage: "en",
      gameLanguage: "es",
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ gameLanguage: "es" });
    const id = (res.json() as { id: string }).id;
    expect((await repos.playSessions.findById(id))?.gameLanguage).toBe("es");
    const detail = await app.inject({
      method: "GET",
      url: `/sessions/${id}`,
      headers: { cookie: u.cookie },
    });
    expect(detail.json()).toMatchObject({ gameLanguage: "es" });
  });

  it("una partida heredada sin idioma del juego se lee como auto", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = await seedSession(u.id);
    const detail = await app.inject({
      method: "GET",
      url: `/sessions/${id}`,
      headers: { cookie: u.cookie },
    });
    expect(detail.json()).toMatchObject({ gameLanguage: "auto" });
  });

  it("el detalle expone el idioma efectivo de la partida", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    // `auto` con juego de idioma conocido (advent, en): el efectivo lo aporta el juego.
    const auto = await seedSession(u.id);
    // Override explícito: gana el override sobre el idioma del juego.
    const override = await seedSession(u.id, { gameLanguage: "es" });
    // Juego sin idioma determinado: efectivo nulo.
    catalog.push({
      gameId: "nolang",
      title: "NoLang",
      absolutePath: ADVENT,
      header: story,
      introInputs: [],
      saves: true,
    });
    await repos.games.upsert({
      _id: "nolang",
      storyPath: ADVENT,
      title: "NoLang",
      header: {
        version: story.version,
        release: story.release,
        serial: story.serial,
        checksum: story.checksum,
      },
      gameLanguage: { code: null, confidence: 0, source: "auto" },
      status: "pending",
      saveVerb: "save",
    });
    const noLang = await seedSession(u.id, { gameId: "nolang" });
    try {
      const detail = (id: string) =>
        app
          .inject({ method: "GET", url: `/sessions/${id}`, headers: { cookie: u.cookie } })
          .then((r) => r.json() as Record<string, unknown>);
      expect(await detail(auto)).toMatchObject({
        gameLanguage: "auto",
        effectiveGameLanguage: "en",
      });
      expect(await detail(override)).toMatchObject({
        gameLanguage: "es",
        effectiveGameLanguage: "es",
      });
      expect(await detail(noLang)).toMatchObject({
        gameLanguage: "auto",
        effectiveGameLanguage: null,
      });
    } finally {
      catalog.pop();
    }
  });

  it("el detalle informa el estado de preparación y el error de las fallidas", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const creating = await seedSession(a.id, { status: "creating" });
    const ready = await seedSession(a.id, { turns: 1 });
    const failed = await seedSession(a.id, {
      status: "failed",
      statusError: "intro_not_reached",
    });
    const detail = (id: string) =>
      app
        .inject({ method: "GET", url: `/sessions/${id}`, headers: { cookie: a.cookie } })
        .then((r) => r.json() as Record<string, unknown>);
    expect(await detail(creating)).toMatchObject({ status: "creating" });
    expect(await detail(creating)).not.toHaveProperty("statusError");
    expect(await detail(ready)).toMatchObject({ status: "ready" });
    expect(await detail(failed)).toMatchObject({
      status: "failed",
      statusError: "intro_not_reached",
    });
  });

  it("el stream de intro entrega el turno 0 persistido: trozos con streaming y final sin él", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { turns: 1, status: "ready" });
    const withStream = await app.inject({
      method: "GET",
      url: `/sessions/${id}/intro?stream=1`,
      headers: { cookie: a.cookie },
    });
    expect(withStream.statusCode).toBe(200);
    expect(withStream.headers["content-type"]).toContain("text/event-stream");
    // Sin tokens de estilización, stream=1 reproduce la salida en trozos antes del final.
    expect(withStream.body).toContain("event: token");
    expect(withStream.body).toContain("event: final");
    expect(withStream.body).toContain('"rawOutput":"salida 0"');
    const noStream = await app.inject({
      method: "GET",
      url: `/sessions/${id}/intro?stream=0`,
      headers: { cookie: a.cookie },
    });
    expect(noStream.body).toContain("event: final");
    expect(noStream.body).not.toContain("event: token");
  });

  it("el stream de intro de una partida fallida entrega el error de preparación", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, {
      status: "failed",
      statusError: "intro_not_reached",
    });
    const res = await app.inject({
      method: "GET",
      url: `/sessions/${id}/intro`,
      headers: { cookie: a.cookie },
    });
    expect(res.body).toContain("event: error");
    expect(res.body).toContain('"error":"intro_not_reached"');
    expect(res.body).toContain('"status":422');
  });

  it("la detección de idioma en la intro (turno 0) entrega el aviso game_language_detected en el final", async () => {
    // Juego con idioma auto pendiente: la detección sobre la salida de la intro cambia el código.
    catalog.push({
      gameId: "detect-intro",
      title: "DetectIntro",
      absolutePath: ADVENT,
      header: story,
      introInputs: [],
      saves: false,
    });
    await repos.games.upsert({
      _id: "detect-intro",
      storyPath: ADVENT,
      title: "DetectIntro",
      header: {
        version: story.version,
        release: story.release,
        serial: story.serial,
        checksum: story.checksum,
      },
      gameLanguage: { code: null, confidence: 0, source: "auto" },
      status: "pending",
      saveVerb: "save",
    });
    // La preparación se detiene hasta que el cliente se suscribe al stream en vivo: una ventana
    // temporizada no basta bajo carga (el final caería en la vía de base de datos, que no entrega
    // el aviso). El espía de `subscribe` libera el arranque del intérprete en cuanto hay suscripción.
    const originalSubscribe = IntroStreamRegistry.prototype.subscribe;
    let releaseStart: (() => void) | undefined;
    const startGate = new Promise<void>((resolve) => {
      releaseStart = resolve;
    });
    const subSpy = vi
      .spyOn(IntroStreamRegistry.prototype, "subscribe")
      .mockImplementation(function (this: IntroStreamRegistry, sid: string, sub: IntroSubscriber) {
        const result = originalSubscribe.call(this, sid, sub);
        releaseStart?.();
        return result;
      });
    const spy = vi.spyOn(Interpreter, "start").mockImplementation(async () => {
      await startGate;
      return {
        interpreter: fakeInterpreter(SPANISH),
        intro: { output: SPANISH, endReason: "prompt" as const, truncated: false },
      };
    });
    try {
      const app = buildApp({ pool: creatingFakePool() });
      const a = await userWithSession(repos, "a");
      const created = await post(app, "/sessions", a, { gameId: "detect-intro" });
      expect(created.statusCode).toBe(201);
      const sid = (created.json() as { id: string }).id;
      const intro = app.inject({
        method: "GET",
        url: `/sessions/${sid}/intro?stream=0`,
        headers: { cookie: a.cookie },
      });
      // La suscripción ocurre antes de soltar la preparación: el final sale del stream en vivo.
      await startGate;
      const res = await intro;
      expect(res.body).toContain("event: final");
      expect(res.body).not.toContain("event: error");
      expect(res.body).toContain('"code":"game_language_detected"');
      expect(res.body).toContain('"severity":"info"');
      // El idioma del juego ha cambiado de null a es: el documento lo refleja.
      const doc = await repos.games.findById("detect-intro");
      expect(doc?.gameLanguage.code).toBe("es");
    } finally {
      spy.mockRestore();
      subSpy.mockRestore();
      catalog.pop();
    }
  });

  it("un turno que provoca la detección entrega el aviso; si el código no cambia, no", async () => {
    // dos juegos auto pendientes: uno sin idioma (la detección lo fija) y otro ya en es
    const games: Array<{ gameId: string; code: string | null }> = [
      { gameId: "detect-turn", code: null },
      { gameId: "es-pending", code: "es" },
    ];
    for (const { gameId, code } of games) {
      catalog.push({
        gameId,
        title: gameId,
        absolutePath: ADVENT,
        header: story,
        introInputs: [],
        saves: false,
      });
      await repos.games.upsert({
        _id: gameId,
        storyPath: ADVENT,
        title: gameId,
        header: {
          version: story.version,
          release: story.release,
          serial: story.serial,
          checksum: story.checksum,
        },
        gameLanguage: { code, confidence: code === null ? 0 : 0.5, source: "auto" },
        status: "pending",
        saveVerb: "save",
      });
    }
    const live: LiveGame = {
      interpreter: fakeInterpreter(SPANISH),
      story,
      saveVerb: "save",
      saveDir: join(here, "..", ".tmp-routes"),
      // Sin ciclo de save: el turno se persiste solo con su salida.
      savesSupported: false,
    };
    const app = buildApp({ pool: fakePool(live) });
    const a = await userWithSession(repos, "a");
    try {
      const noticeCodes = (res: { json: () => unknown }): string[] =>
        ((res.json() as { notices?: Array<{ code: string }> }).notices ?? []).map((n) => n.code);
      // La detección cambia el código de null a es: el turno lleva el aviso.
      const s1 = await seedSession(a.id, { gameId: "detect-turn", turns: 1 });
      const res1 = await post(app, `/sessions/${s1}/turns`, a, { input: "north" });
      expect(res1.statusCode).toBe(200);
      expect(noticeCodes(res1)).toContain("game_language_detected");
      expect((await repos.games.findById("detect-turn"))?.gameLanguage.code).toBe("es");
      // El código ya era es: reevaluar no lo cambia y no hay aviso.
      const s2 = await seedSession(a.id, { gameId: "es-pending", playerLanguage: "es", turns: 1 });
      const res2 = await post(app, `/sessions/${s2}/turns`, a, { input: "north" });
      expect(res2.statusCode).toBe(200);
      expect(noticeCodes(res2)).not.toContain("game_language_detected");
    } finally {
      catalog.pop();
      catalog.pop();
    }
  });

  it("listado solo de partidas propias, la más reciente primero", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const b = await userWithSession(repos, "b");
    await seedSession(a.id, { lastActivityAt: new Date("2026-01-01") });
    const newer = await seedSession(a.id, { lastActivityAt: new Date("2026-06-01") });
    await seedSession(b.id);
    const res = await app.inject({
      method: "GET",
      url: "/sessions",
      headers: { cookie: a.cookie },
    });
    const ids = res.json().sessions.map((s: { id: string }) => s.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(newer);
  });

  it("búsqueda global: 200 con coincidencias por título, entrada y salida cruda", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const byTitle = await seedSession(a.id, { turns: 0 });
    await repos.playSessions.setCustomTitle(byTitle, "Aventura perdida");
    const byInput = await seedSession(a.id, { turns: 3 });
    const byOutput = await seedSession(a.id, { turns: 1 });
    await stack.db
      .collection("turns")
      .updateOne(
        { playSessionId: byOutput, number: 0 },
        { $set: { rawOutput: "You see a lamp here." } },
      );
    const get = (q: string) =>
      app.inject({
        method: "GET",
        url: `/sessions/search?q=${encodeURIComponent(q)}`,
        headers: { cookie: a.cookie },
      });

    const titleResults = (await get("aventura")).json().results as Array<Record<string, unknown>>;
    expect(titleResults).toHaveLength(1);
    expect(titleResults[0]).toMatchObject({ id: byTitle, title: "Aventura perdida" });
    // Solo coincidió el título: la respuesta no incluye extracto.
    expect(titleResults[0]?.excerpt).toBeUndefined();

    const inputResults = (await get("cmd2")).json().results as Array<Record<string, unknown>>;
    expect(inputResults).toHaveLength(1);
    expect(inputResults[0]).toMatchObject({ id: byInput });
    expect(String(inputResults[0]?.excerpt)).toContain("cmd2");

    const outputResults = (await get("lamp")).json().results as Array<Record<string, unknown>>;
    expect(outputResults).toHaveLength(1);
    expect(outputResults[0]).toMatchObject({ id: byOutput });
    expect(String(outputResults[0]?.excerpt)).toContain("lamp");
  });

  it("búsqueda global: 400 si la consulta falta, queda vacía tras trim o excede 80", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    for (const url of [
      "/sessions/search",
      "/sessions/search?q=",
      "/sessions/search?q=%20%20",
      `/sessions/search?q=${"a".repeat(81)}`,
    ]) {
      const res = await app.inject({ method: "GET", url, headers: { cookie: a.cookie } });
      expect(res.statusCode).toBe(400);
    }
    // Tras trim, 80 caracteres son válidos.
    const ok = await app.inject({
      method: "GET",
      url: `/sessions/search?q=${encodeURIComponent(`b${"c".repeat(79)}`)}`,
      headers: { cookie: a.cookie },
    });
    expect(ok.statusCode).toBe(200);
  });

  it("búsqueda global: aisla las partidas de otros usuarios", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const b = await userWithSession(repos, "b");
    const secret = await seedSession(b.id, { turns: 0 });
    await repos.playSessions.setCustomTitle(secret, "Zarpa secreta");
    const res = await app.inject({
      method: "GET",
      url: "/sessions/search?q=secreta",
      headers: { cookie: a.cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().results).toEqual([]);
  });

  it("partida ajena responde 404 igual que una inexistente", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const b = await userWithSession(repos, "b");
    const foreign = await seedSession(b.id, { turns: 1 });
    const foreignRes = await app.inject({
      method: "GET",
      url: `/sessions/${foreign}`,
      headers: { cookie: a.cookie },
    });
    const missingRes = await app.inject({
      method: "GET",
      url: `/sessions/${randomUUID()}`,
      headers: { cookie: a.cookie },
    });
    expect(foreignRes.statusCode).toBe(404);
    expect(foreignRes.body).toBe(missingRes.body);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/sessions/${foreign}`,
          headers: { cookie: a.cookie, origin: ORIGIN, "x-csrf-token": a.csrf },
        })
      ).statusCode,
    ).toBe(404);
    expect(await repos.playSessions.findById(foreign)).not.toBeNull();
  });

  it("detalle de la partida incluye los turnos en orden con estilización nula", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { turns: 3 });
    const res = await app.inject({
      method: "GET",
      url: `/sessions/${id}`,
      headers: { cookie: a.cookie },
    });
    const body = res.json();
    expect(body.turns.map((t: { number: number }) => t.number)).toEqual([0, 1, 2]);
    expect(body.turns[1]).toMatchObject({
      input: "cmd1",
      rawOutput: "salida 1",
      styledOutput: null,
      fallbackReason: null,
    });
  });

  // --- suppress-raw-notice-same-language: el aviso RAW solo con idiomas distintos ---
  // El usuario de prueba tiene uiLanguage "es" y Advent está confirmado en "en": sin override la
  // partida efectiva es "en" (distinto); con override "es" coincide con la interfaz.

  /** Pool de prueba sin procesos reales: la operación recibe un slot falso. */
  function fakePool(live: LiveGame): ProcessPool<GameSlot> {
    const slot: GameSlot = { live, pendingNotices: [], dispose: async () => undefined };
    return {
      run: async <R>(
        _sessionId: string,
        _userId: string,
        _create: () => Promise<GameSlot>,
        fn: (value: GameSlot) => Promise<R>,
      ): Promise<R> => fn(slot),
      remove: async () => undefined,
    } as unknown as ProcessPool<GameSlot>;
  }

  /** Pool de prueba que ejecuta el closure de creación: necesario para la preparación de la intro. */
  function creatingFakePool(): ProcessPool<GameSlot> {
    return {
      run: async <R>(
        _sessionId: string,
        _userId: string,
        create: () => Promise<GameSlot>,
        fn: (value: GameSlot) => Promise<R>,
      ): Promise<R> => fn(await create()),
      remove: async () => undefined,
    } as unknown as ProcessPool<GameSlot>;
  }

  /** Intérprete de prueba: toda entrada produce la misma salida. */
  function fakeInterpreter(output: string): Interpreter {
    return {
      send: async () => ({ output, endReason: "prompt" as const, truncated: false }),
    } as unknown as Interpreter;
  }

  it("detalle de la partida: mismo idioma entrega el fallback sin motivo; idiomas distintos lo conservan", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const same = await seedSession(a.id, {
      gameLanguage: "es",
      turns: 2,
      fallbackReason: "validation_failed",
    });
    const diff = await seedSession(a.id, {
      turns: 2,
      fallbackReason: "validation_failed",
    });
    const fallbackOf = async (id: string): Promise<string | null | undefined> => {
      const res = await app.inject({
        method: "GET",
        url: `/sessions/${id}`,
        headers: { cookie: a.cookie },
      });
      const body = res.json() as {
        turns: Array<{ number: number; fallbackReason: string | null }>;
      };
      return body.turns.find((t) => t.number === 1)?.fallbackReason;
    };
    expect(await fallbackOf(same)).toBeNull();
    expect(await fallbackOf(diff)).toBe("validation_failed");
  });

  it("terminal de intro desde BD: mismo idioma entrega el turno 0 sin motivo; idiomas distintos lo conservan", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const same = await seedSession(a.id, {
      gameLanguage: "es",
      turns: 1,
      status: "ready",
      fallbackReason: "validation_failed",
    });
    const diff = await seedSession(a.id, {
      turns: 1,
      status: "ready",
      fallbackReason: "validation_failed",
    });
    const introBody = async (id: string): Promise<string> =>
      (
        await app.inject({
          method: "GET",
          url: `/sessions/${id}/intro?stream=0`,
          headers: { cookie: a.cookie },
        })
      ).body;
    expect(await introBody(same)).toContain('"fallbackReason":null');
    expect(await introBody(diff)).toContain('"fallbackReason":"validation_failed"');
  });

  it("respuesta de turno: mismo idioma entrega la cruda sin motivo ni aviso; idiomas distintos, con ambos", async () => {
    const live: LiveGame = {
      interpreter: fakeInterpreter("Un pasillo oscuro."),
      story,
      saveVerb: "save",
      saveDir: join(here, "..", ".tmp-routes"),
      // Sin ciclo de save: el turno se persiste solo con su salida.
      savesSupported: false,
    };
    // Proveedor de estilización que falla: fallback determinista provider_unavailable.
    const styleTurn = async (): Promise<StyleResult> => {
      throw new Error("proveedor caído");
    };
    const app = buildApp({ withStyling: true, pool: fakePool(live), styleTurn });
    const a = await userWithSession(repos, "a");
    // playerLanguage igual al idioma efectivo en cada partida: la entrada se envía sin traducir.
    const same = await seedSession(a.id, {
      playerLanguage: "es",
      gameLanguage: "es",
      turns: 1,
      stylingEnabled: true,
    });
    const diff = await seedSession(a.id, { turns: 1, stylingEnabled: true });
    const sameRes = await post(app, `/sessions/${same}/turns`, a, { input: "north" });
    expect(sameRes.statusCode).toBe(200);
    expect(sameRes.json()).toMatchObject({ kind: "turn", ok: true, fallbackReason: null });
    expect(
      (sameRes.json() as { notices: Array<{ code: string }> }).notices.map((n) => n.code),
    ).not.toContain("raw_output");
    const diffRes = await post(app, `/sessions/${diff}/turns`, a, { input: "north" });
    expect(diffRes.json()).toMatchObject({ ok: true, fallbackReason: "provider_unavailable" });
    expect(
      (diffRes.json() as { notices: Array<{ code: string }> }).notices.map((n) => n.code),
    ).toContain("raw_output");
    // El motivo se conserva en la base de datos aunque la vista lo omita.
    const persisted = await stack.db
      .collection("turns")
      .findOne({ playSessionId: same, number: 1 });
    expect(persisted?.["fallbackReason"]).toBe("provider_unavailable");
  });

  const fakeLive = (): LiveGame => ({
    interpreter: fakeInterpreter("Un pasillo oscuro."),
    story,
    saveVerb: "save",
    saveDir: join(here, "..", ".tmp-routes"),
    // Sin ciclo de save: el turno se persiste solo con su salida.
    savesSupported: false,
  });

  const noticeCodes = (body: unknown): string[] =>
    (body as { notices: Array<{ code: string }> }).notices.map((n) => n.code);

  it("alta de partida: normalizationEnabled se acepta en el cuerpo y se expone en el detalle", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const res = await post(app, "/sessions", a, {
      gameId: "advent",
      playerLanguage: "en",
      normalizationEnabled: false,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ normalizationEnabled: false });
    const id = (res.json() as { id: string }).id;
    const detail = (
      await app.inject({
        method: "GET",
        url: `/sessions/${id}`,
        headers: { cookie: a.cookie },
      })
    ).json();
    expect(detail).toMatchObject({ normalizationEnabled: false });
  });

  it("ajustes: la normalización se cambia por PATCH sin comprobación de proveedor", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    const patch = (payload: unknown) =>
      app.inject({
        method: "PATCH",
        url: `/sessions/${id}/settings`,
        headers: {
          cookie: a.cookie,
          origin: ORIGIN,
          "x-csrf-token": a.csrf,
          "content-type": "application/json",
        },
        payload,
      });
    expect((await patch({ normalizationEnabled: false })).json()).toMatchObject({
      normalizationEnabled: false,
    });
    const detail = (
      await app.inject({
        method: "GET",
        url: `/sessions/${id}`,
        headers: { cookie: a.cookie },
      })
    ).json();
    expect(detail).toMatchObject({ normalizationEnabled: false });
    expect((await patch({ normalizationEnabled: true })).json()).toMatchObject({
      normalizationEnabled: true,
    });
  });

  it("normalización: la prosa mismo-idioma se normaliza y el turno conserva la entrada original", async () => {
    translate = async () => ({
      command: "north",
      sourceLanguage: "en",
      confidence: 0.95,
      ambiguous: false,
      alternatives: [],
    });
    const app = buildApp({ pool: fakePool(fakeLive()) });
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "en", turns: 1 });
    const res = await post(app, `/sessions/${id}/turns`, a, {
      input: "let's try to go north and see what happens",
    });
    expect(res.statusCode).toBe(200);
    expect(noticeCodes(res.json())).not.toContain("input_not_normalized");
    // El comando enviado es el normalizado; la entrada registrada es la del jugador.
    const persisted = await stack.db.collection("turns").findOne({ playSessionId: id, number: 1 });
    expect(persisted?.["command"]).toBe("north");
    expect(persisted?.["input"]).toBe("let's try to go north and see what happens");
    // El detalle de sesión expone ambos por turno.
    const detail = (
      await app.inject({
        method: "GET",
        url: `/sessions/${id}`,
        headers: { cookie: a.cookie },
      })
    ).json();
    expect(detail.turns[1]).toMatchObject({
      input: "let's try to go north and see what happens",
      command: "north",
    });
  });

  it("normalización: el fallback envía la entrada cruda y avisa en el turno", async () => {
    // El translate por defecto lanza Error("sin proveedor"): causa "failed" → fallback con aviso.
    const app = buildApp({ pool: fakePool(fakeLive()) });
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "en", turns: 1 });
    const res = await post(app, `/sessions/${id}/turns`, a, {
      input: "let's try to go north",
    });
    expect(res.statusCode).toBe(200);
    expect(noticeCodes(res.json())).toContain("input_not_normalized");
    const persisted = await stack.db.collection("turns").findOne({ playSessionId: id, number: 1 });
    expect(persisted?.["command"]).toBe("let's try to go north");
  });

  it("normalización: con el conmutador apagado la prosa se envía directa sin LLM", async () => {
    let called = 0;
    translate = async () => {
      called += 1;
      return {
        command: "north",
        sourceLanguage: "en",
        confidence: 0.95,
        ambiguous: false,
        alternatives: [],
      };
    };
    const app = buildApp({ pool: fakePool(fakeLive()) });
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, {
      playerLanguage: "en",
      turns: 1,
      normalizationEnabled: false,
    });
    const res = await post(app, `/sessions/${id}/turns`, a, {
      input: "let's try to go north",
    });
    expect(res.statusCode).toBe(200);
    expect(called).toBe(0);
    expect(noticeCodes(res.json())).not.toContain("input_not_normalized");
    const persisted = await stack.db.collection("turns").findOne({ playSessionId: id, number: 1 });
    expect(persisted?.["command"]).toBe("let's try to go north");
  });

  it("streaming de turno: mismo idioma entrega el final sin motivo ni aviso RAW", async () => {
    const live: LiveGame = {
      interpreter: fakeInterpreter("Un pasillo oscuro."),
      story,
      saveVerb: "save",
      saveDir: join(here, "..", ".tmp-routes"),
      savesSupported: false,
    };
    const styleTurn = async (): Promise<StyleResult> => {
      throw new Error("proveedor caído");
    };
    const app = buildApp({ withStyling: true, pool: fakePool(live), styleTurn });
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, {
      playerLanguage: "es",
      gameLanguage: "es",
      turns: 1,
      stylingEnabled: true,
    });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "north", stream: true });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('"fallbackReason":null');
    expect(res.body).not.toContain("raw_output");
  });

  it("ajustes: playerLanguage válido se guarda; estilización sin proveedor responde 409", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    const ok = await app.inject({
      method: "PATCH",
      url: `/sessions/${id}/settings`,
      headers: {
        cookie: a.cookie,
        origin: ORIGIN,
        "x-csrf-token": a.csrf,
        "content-type": "application/json",
      },
      payload: { playerLanguage: "es" },
    });
    expect(ok.json()).toMatchObject({ playerLanguage: "es" });
    const styling = await app.inject({
      method: "PATCH",
      url: `/sessions/${id}/settings`,
      headers: {
        cookie: a.cookie,
        origin: ORIGIN,
        "x-csrf-token": a.csrf,
        "content-type": "application/json",
      },
      payload: { stylingEnabled: true },
    });
    expect(styling.statusCode).toBe(409);
  });

  it("ajustes: gameLanguage válido se guarda; uno no soportado responde 400", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    const patch = (payload: unknown) =>
      app.inject({
        method: "PATCH",
        url: `/sessions/${id}/settings`,
        headers: {
          cookie: a.cookie,
          origin: ORIGIN,
          "x-csrf-token": a.csrf,
          "content-type": "application/json",
        },
        payload: payload as Record<string, unknown>,
      });
    const ok = await patch({ gameLanguage: "fr" });
    expect(ok.json()).toMatchObject({ gameLanguage: "fr" });
    expect((await repos.playSessions.findById(id))?.gameLanguage).toBe("fr");
    expect((await patch({ gameLanguage: "xx" })).statusCode).toBe(400);
  });

  it("ajustes: pinned se alterna y el listado informa el estado fijado", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    const patch = (payload: Record<string, unknown>) =>
      app.inject({
        method: "PATCH",
        url: `/sessions/${id}/settings`,
        headers: {
          cookie: a.cookie,
          origin: ORIGIN,
          "x-csrf-token": a.csrf,
          "content-type": "application/json",
        },
        payload,
      });
    expect((await patch({ pinned: true })).json()).toMatchObject({ pinned: true });
    expect((await repos.playSessions.findById(id))?.pinned).toBe(true);
    const list = await app.inject({
      method: "GET",
      url: "/sessions",
      headers: { cookie: a.cookie },
    });
    const sessions = (list.json() as { sessions: Array<{ id: string; pinned: boolean }> }).sessions;
    expect(sessions.find((s) => s.id === id)?.pinned).toBe(true);
    expect((await patch({ pinned: false })).json()).toMatchObject({ pinned: false });
    expect((await repos.playSessions.findById(id))?.pinned).toBe(false);
  });

  it("título: renombrar persiste el título personalizado y el listado lo refleja", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    const listTitles = async (): Promise<Array<{ id: string; title: string }>> => {
      const res = await app.inject({
        method: "GET",
        url: "/sessions",
        headers: { cookie: a.cookie },
      });
      return (res.json() as { sessions: Array<{ id: string; title: string }> }).sessions;
    };
    // Sin título personalizado el listado muestra el título del juego del catálogo.
    expect((await listTitles()).find((s) => s.id === id)?.title).toBe("Advent");
    const patchTitle = (title: unknown) =>
      app.inject({
        method: "PATCH",
        url: `/sessions/${id}/title`,
        headers: {
          cookie: a.cookie,
          origin: ORIGIN,
          "x-csrf-token": a.csrf,
          "content-type": "application/json",
        },
        payload: { title },
      });
    const ok = await patchTitle("  Mi aventura  ");
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ title: "Mi aventura" });
    expect((await repos.playSessions.findById(id))?.customTitle).toBe("Mi aventura");
    expect((await listTitles()).find((s) => s.id === id)?.title).toBe("Mi aventura");
  });

  it("archivo: se archiva y desarchiva; el listado informa el estado archivado", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    const patchArchive = (payload: Record<string, unknown>) =>
      app.inject({
        method: "PATCH",
        url: `/sessions/${id}/archive`,
        headers: {
          cookie: a.cookie,
          origin: ORIGIN,
          "x-csrf-token": a.csrf,
          "content-type": "application/json",
        },
        payload,
      });
    expect((await patchArchive({ archived: true })).json()).toMatchObject({ archived: true });
    expect((await repos.playSessions.findById(id))?.archived).toBe(true);
    const list = await app.inject({
      method: "GET",
      url: "/sessions",
      headers: { cookie: a.cookie },
    });
    const sessions = (list.json() as { sessions: Array<{ id: string; archived: boolean }> })
      .sessions;
    expect(sessions.find((s) => s.id === id)?.archived).toBe(true);
    expect((await patchArchive({ archived: false })).json()).toMatchObject({ archived: false });
    expect((await repos.playSessions.findById(id))?.archived).toBe(false);
  });

  it("archivo: body inválido responde 400 y la partida ajena 404 sin tocarla", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    const idB = await seedSession((await userWithSession(repos, "b")).id);
    const patchArchive = (url: string, payload: Record<string, unknown>) =>
      app.inject({
        method: "PATCH",
        url,
        headers: {
          cookie: a.cookie,
          origin: ORIGIN,
          "x-csrf-token": a.csrf,
          "content-type": "application/json",
        },
        payload,
      });
    expect((await patchArchive(`/sessions/${id}/archive`, { archived: "yes" })).statusCode).toBe(
      400,
    );
    expect((await patchArchive(`/sessions/${id}/archive`, {})).statusCode).toBe(400);
    expect((await patchArchive(`/sessions/${id}/archive`, { archived: true })).statusCode).toBe(
      200,
    );
    // La partida de otro usuario no es accesible.
    expect((await patchArchive(`/sessions/${idB}/archive`, { archived: true })).statusCode).toBe(
      404,
    );
    expect((await repos.playSessions.findById(idB))?.archived).toBeUndefined();
  });

  it("título: vacío o largo excesivo responden 400; la partida ajena responde 404", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const b = await userWithSession(repos, "b");
    const id = await seedSession(a.id);
    const idB = await seedSession(b.id);
    const patchTitle = (url: string, title: unknown, cookie: string, csrf: string) =>
      app.inject({
        method: "PATCH",
        url,
        headers: {
          cookie,
          origin: ORIGIN,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        payload: { title },
      });
    expect((await patchTitle(`/sessions/${id}/title`, "   ", a.cookie, a.csrf)).statusCode).toBe(
      400,
    );
    expect(
      (await patchTitle(`/sessions/${id}/title`, "x".repeat(81), a.cookie, a.csrf)).statusCode,
    ).toBe(400);
    // El límite superior (80 caracteres) sí es válido.
    expect(
      (await patchTitle(`/sessions/${id}/title`, "x".repeat(80), a.cookie, a.csrf)).statusCode,
    ).toBe(200);
    // La partida de otro usuario no es accesible.
    expect((await patchTitle(`/sessions/${idB}/title`, "ajena", a.cookie, a.csrf)).statusCode).toBe(
      404,
    );
    expect((await repos.playSessions.findById(idB))?.customTitle).toBeUndefined();
  });

  it("meta-comandos: desconocido 400; reinicio sin confirmar 409 sin tocar la partida", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { turns: 2 });
    expect((await post(app, `/sessions/${id}/turns`, a, { input: "/foo" })).statusCode).toBe(400);
    const restart = await post(app, `/sessions/${id}/turns`, a, { input: "/reiniciar" });
    expect(restart.statusCode).toBe(409);
    expect((await repos.playSessions.findById(id))?.activeTurn).toBe(1);
  });

  it("entrada con cupo LLM agotado responde 429 y no crea turno", async () => {
    const app = buildApp();
    // El traductor agotado simula el límite diario efectivo del usuario (llmUsage).
    translate = async () => {
      throw new LlmLimitError("budget_exhausted");
    };
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre el buzón" });
    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ error: "llm_limited" });
    expect(await stack.db.collection("turns").countDocuments({ playSessionId: id })).toBe(0);
  });

  it("traducción ambigua devuelve desambiguación sin turno", async () => {
    translate = async () => ({
      command: "open mailbox",
      sourceLanguage: "es",
      confidence: 0.2,
      ambiguous: true,
      alternatives: [
        { command: "open box", display: "abrir la caja" },
        { command: "open latch", display: "abrir el pestillo" },
      ],
    });
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      kind: "clarify",
      alternatives: [
        { command: "open box", display: "abrir la caja" },
        { command: "open latch", display: "abrir el pestillo" },
      ],
    });
    expect(await stack.db.collection("turns").countDocuments({ playSessionId: id })).toBe(0);
  });

  it("el cuerpo de desambiguación descarta duplicados y conserva la candidata igual al comando principal", async () => {
    translate = async () => ({
      command: "open mailbox",
      sourceLanguage: "es",
      confidence: 0.2,
      ambiguous: true,
      alternatives: [
        { command: "open mailbox", display: "abrir el buzón" },
        { command: "open box", display: "abrir la caja" },
        { command: "OPEN  BOX", display: "abrir la caja" },
        { command: "open latch", display: "abrir el pestillo" },
      ],
    });
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre" });
    expect(res.statusCode).toBe(200);
    // add-input-normalization, D7: la candidata igual al comando principal se conserva (la
    // multientención ofrece todas las intenciones); solo se descartan duplicadas entre sí.
    expect(res.json()).toEqual({
      kind: "clarify",
      alternatives: [
        { command: "open mailbox", display: "abrir el buzón" },
        { command: "open box", display: "abrir la caja" },
        { command: "open latch", display: "abrir el pestillo" },
      ],
    });
  });

  it("desambiguación con candidatas todo redundantes colapsa al comando principal", async () => {
    translate = async () => ({
      command: "open mailbox",
      sourceLanguage: "es",
      confidence: 0.2,
      ambiguous: true,
      alternatives: [
        { command: "open mailbox", display: "abrir el buzón" },
        { command: "OPEN MAILBOX", display: "abrir el buzón" },
      ],
    });
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre" });
    // Sin dfrotz el turno colapsado no llega a ejecutarse, pero ya no hay desambiguación (D3).
    expect(res.json()).not.toMatchObject({ kind: "clarify" });
  });

  it("la traducción usa el idioma efectivo de la partida (override sobre el del juego)", async () => {
    let seen: string | null = null;
    translate = async (_input, ctx) => {
      seen = ctx?.gameLanguage ?? null;
      return { command: "open mailbox", sourceLanguage: "es", confidence: 0.95, ambiguous: false };
    };
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    // La partida se juega en "en" (igual que el juego) pero fuerza el idioma del juego a "es".
    const id = await seedSession(a.id, { playerLanguage: "en" });
    await repos.playSessions.setGameLanguage(id, "es");
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre el buzón" });
    // Sin dfrotz el turno no llega a ejecutarse, pero la traducción ya vio el idioma efectivo.
    expect(seen).toBe("es");
    expect(res.statusCode).not.toBe(200);
  });

  it("playerLanguage igual al override se envía sin llamar al traductor", async () => {
    let called = false;
    translate = async () => {
      called = true;
      throw new Error("no debe llamarse");
    };
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    await repos.playSessions.setGameLanguage(id, "es");
    await post(app, `/sessions/${id}/turns`, a, { input: "abre el buzón" });
    expect(called).toBe(false);
  });

  it("respuesta del proveedor inválida: 422 translation_invalid", async () => {
    translate = async () => ({ command: 5 }) as unknown as TranslationResult;
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre" });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: "translation_invalid" });
  });

  it("entrada demasiado larga responde 400", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    expect(
      (await post(app, `/sessions/${id}/turns`, a, { input: "x".repeat(301) })).statusCode,
    ).toBe(400);
  });

  it("entrada resuelta se envía directa sin llamar al traductor", async () => {
    let called = false;
    translate = async () => {
      called = true;
      throw new Error("no debe llamarse");
    };
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    // Sin dfrotz el turno no llega a ejecutarse, pero la decisión ya es no traducir (D4).
    await post(app, `/sessions/${id}/turns`, a, { input: "open mailbox", resolved: true });
    expect(called).toBe(false);
  });

  it("entrada resuelta conserva los meta-comandos", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "/save", resolved: true });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ kind: "meta", command: "save" });
  });

  it("entrada resuelta vacía responde 400 sin llamar al traductor", async () => {
    let called = false;
    translate = async () => {
      called = true;
      throw new Error("no debe llamarse");
    };
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "   ", resolved: true });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: "empty" });
    expect(called).toBe(false);
  });

  it("editar el turno 0 responde 400 sin reconstruir la partida", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { turns: 2 });
    const res = await post(app, `/sessions/${id}/turns/0/edit`, a, { input: "mirar" });
    expect(res.statusCode).toBe(400);
  });

  it("editar con traducción ambigua devuelve desambiguación sin tocar la partida", async () => {
    translate = async () => ({
      command: "open mailbox",
      sourceLanguage: "es",
      confidence: 0.2,
      ambiguous: true,
      alternatives: [
        { command: "open box", display: "abrir la caja" },
        { command: "open latch", display: "abrir el pestillo" },
      ],
    });
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es", turns: 2 });
    const res = await post(app, `/sessions/${id}/turns/1/edit`, a, { input: "abre" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      kind: "clarify",
      alternatives: [
        { command: "open box", display: "abrir la caja" },
        { command: "open latch", display: "abrir el pestillo" },
      ],
    });
    // La partida no cambió: sin rollback ni turno reejecutado (fix-edit-input-translation, D1).
    expect((await repos.playSessions.findById(id))?.activeTurn).toBe(1);
    expect(await stack.db.collection("turns").countDocuments({ playSessionId: id })).toBe(2);
    const turn1 = (await repos.turns.listBySession(id)).find((t) => t.number === 1);
    expect(turn1?.command).toBe("cmd1");
  });

  it("editar con traducción fallida responde 422 sin aplicar el rollback", async () => {
    translate = async () => {
      throw new Error("caída del proveedor");
    };
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es", turns: 2 });
    const res = await post(app, `/sessions/${id}/turns/1/edit`, a, { input: "abre" });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: "translation_failed" });
    expect((await repos.playSessions.findById(id))?.activeTurn).toBe(1);
  });

  it("un fallo de traducción se registra con contexto y sin la clave API", async () => {
    const lines: string[] = [];
    const app = buildApp({
      logger: { level: "info", stream: { write: (line: string) => lines.push(line) } },
      settings: {
        ...SETTINGS,
        llm: {
          provider: "openai",
          baseUrl: "https://llm.example/v1",
          model: "model-x",
          apiKey: "sk-SECRET-NO-LOGGEAR",
        },
      },
    });
    translate = async () => {
      throw new Error("caída del proveedor");
    };
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es", gameLanguage: "en" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre la caja" });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: "translation_failed" });
    // El log del rechazo lleva el error original y el contexto de la petición (add-structured-logging).
    const failure = parseLogLines(lines).find((l) =>
      String(l.msg).startsWith("resolución de entrada rechazada"),
    );
    expect(failure).toBeDefined();
    expect(failure?.error).toBe("translation_failed");
    expect(failure?.gameId).toBe("advent");
    expect(failure?.sessionId).toBe(id);
    expect(failure?.userId).toBe(a.id);
    expect(typeof failure?.reqId).toBe("string");
    expect(JSON.stringify(failure)).toContain("caída del proveedor");
    // La clave API del proveedor nunca aparece en los logs.
    expect(JSON.stringify(lines)).not.toContain("sk-SECRET-NO-LOGGEAR");
  });

  it("editar con cupo LLM agotado responde 429 sin aplicar el rollback", async () => {
    translate = async () => {
      throw new LlmLimitError("budget_exhausted");
    };
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es", turns: 2 });
    const res = await post(app, `/sessions/${id}/turns/1/edit`, a, { input: "abre" });
    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ error: "llm_limited" });
    expect((await repos.playSessions.findById(id))?.activeTurn).toBe(1);
  });

  it("editar con stream y traducción ambigua entrega la desambiguación en el SSE", async () => {
    translate = async () => ({
      command: "open mailbox",
      sourceLanguage: "es",
      confidence: 0.2,
      ambiguous: true,
      alternatives: [
        { command: "open box", display: "abrir la caja" },
        { command: "open latch", display: "abrir el pestillo" },
      ],
    });
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { playerLanguage: "es", turns: 2 });
    const res = await post(app, `/sessions/${id}/turns/1/edit`, a, {
      input: "abre",
      stream: true,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.body).toContain("event: final");
    expect(res.body).toContain('"kind":"clarify"');
    expect((await repos.playSessions.findById(id))?.activeTurn).toBe(1);
  });

  it("borrado propio elimina partida, turnos y deja de existir", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id, { turns: 2 });
    const res = await app.inject({
      method: "DELETE",
      url: `/sessions/${id}`,
      headers: { cookie: a.cookie, origin: ORIGIN, "x-csrf-token": a.csrf },
    });
    expect(res.statusCode).toBe(204);
    expect(await repos.playSessions.findById(id)).toBeNull();
    expect(await stack.db.collection("turns").countDocuments({ playSessionId: id })).toBe(0);
  });

  it("fijar gameLanguage es solo para administradores (403 si no) y deja source manual", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    await repos.games.upsert({
      _id: "advent",
      storyPath: "x",
      title: "Advent",
      header: { version: 5, release: 1, serial: "1", checksum: 1 },
      gameLanguage: { code: "en", confidence: 0.5, source: "auto" },
      status: "pending",
      saveVerb: "save",
    });
    const denied = await app.inject({
      method: "PATCH",
      url: "/admin/games/advent/language",
      headers: {
        cookie: a.cookie,
        origin: ORIGIN,
        "x-csrf-token": a.csrf,
        "content-type": "application/json",
      },
      payload: { gameLanguage: "de" },
    });
    expect(denied.statusCode).toBe(403);
    await stack.db
      .collection("users")
      .updateOne({ _id: a.id } as never, { $set: { isAdmin: true } });
    const ok = await app.inject({
      method: "PATCH",
      url: "/admin/games/advent/language",
      headers: {
        cookie: a.cookie,
        origin: ORIGIN,
        "x-csrf-token": a.csrf,
        "content-type": "application/json",
      },
      payload: { gameLanguage: "de" },
    });
    expect(ok.statusCode).toBe(200);
    const doc = await repos.games.findById("advent");
    expect(doc?.gameLanguage).toEqual({ code: "de", confidence: 1, source: "manual" });
    expect(doc?.status).toBe("confirmed");
  });

  it("fijar saveVerb: admin lo cambia, valida el formato y no toca gameLanguage", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "sv");
    await stack.db
      .collection("users")
      .updateOne({ _id: a.id } as never, { $set: { isAdmin: true } });
    await repos.games.upsert({
      _id: "advent",
      storyPath: "x",
      title: "Advent",
      header: { version: 5, release: 1, serial: "1", checksum: 1 },
      gameLanguage: { code: "en", confidence: 1, source: "manual" },
      status: "confirmed",
      saveVerb: "save",
    });
    const headers = {
      cookie: a.cookie,
      origin: ORIGIN,
      "x-csrf-token": a.csrf,
      "content-type": "application/json",
    };
    const bad = await app.inject({
      method: "PATCH",
      url: "/admin/games/advent/language",
      headers,
      payload: { saveVerb: "SAVE!" },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({
      method: "PATCH",
      url: "/admin/games/advent/language",
      headers,
      payload: { saveVerb: "guardar" },
    });
    expect(ok.statusCode).toBe(200);
    const doc = await repos.games.findById("advent");
    expect(doc?.saveVerb).toBe("guardar");
    expect(doc?.gameLanguage).toEqual({ code: "en", confidence: 1, source: "manual" });
  });

  // Curaduría de descripciones (admin-game-curation): el manifiesto del directorio de
  // historias es la fuente de verdad; cada test usa un directorio temporal propio.
  async function adminWithSession(externalId: string) {
    const a = await userWithSession(repos, externalId);
    await stack.db
      .collection("users")
      .updateOne({ _id: a.id } as never, { $set: { isAdmin: true } });
    return a;
  }

  function patchDescription(
    app: FastifyInstance,
    a: { cookie: string; csrf: string },
    gameId: string,
    description: string,
  ) {
    return app.inject({
      method: "PATCH",
      url: `/admin/games/${gameId}/description`,
      headers: {
        cookie: a.cookie,
        origin: ORIGIN,
        "x-csrf-token": a.csrf,
        "content-type": "application/json",
      },
      payload: { description },
    });
  }

  it("fijar la descripción fusiona la entrada del manifiesto y recarga el catálogo", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-curation-"));
    try {
      writeFileSync(
        join(dir, "catalog.json"),
        JSON.stringify({
          stories: [
            { file: "aisle.z5", gameId: "aisle", title: "Aisle" },
            {
              file: "Advent.z5",
              gameId: "advent",
              title: "Advent",
              saves: false,
              introInputs: ["j"],
            },
          ],
        }),
      );
      const reload = vi.fn(async () => undefined);
      const app = buildApp({ storiesDir: dir, reloadCatalog: reload });
      const a = await adminWithSession("curaduria");
      const res = await patchDescription(app, a, "advent", " Una casa junto al mar. ");
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ gameId: "advent", description: "Una casa junto al mar." });
      const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
        stories: Array<Record<string, unknown>>;
      };
      expect(manifest.stories).toEqual([
        { file: "aisle.z5", gameId: "aisle", title: "Aisle" },
        {
          file: "Advent.z5",
          gameId: "advent",
          title: "Advent",
          saves: false,
          introInputs: ["j"],
          description: "Una casa junto al mar.",
        },
      ]);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fijar la descripción de un juego sin entrada en el manifiesto crea la entrada", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-curation-"));
    try {
      const reload = vi.fn(async () => undefined);
      const app = buildApp({ storiesDir: dir, reloadCatalog: reload });
      const a = await adminWithSession("curaduria-sin-entrada");
      const res = await patchDescription(app, a, "advent", "Sin entrada previa.");
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ gameId: "advent", description: "Sin entrada previa." });
      const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
        stories: Array<Record<string, unknown>>;
      };
      expect(manifest.stories).toEqual([{ file: "Advent.z5", description: "Sin entrada previa." }]);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("vaciar la descripción borra la declaración y conserva el resto de la entrada", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-curation-"));
    try {
      writeFileSync(
        join(dir, "catalog.json"),
        JSON.stringify({
          stories: [{ file: "Advent.z5", gameId: "advent", title: "Advent", description: "vieja" }],
        }),
      );
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("curaduria-vaciar");
      const res = await patchDescription(app, a, "advent", "   ");
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ gameId: "advent", description: null });
      const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
        stories: Array<Record<string, unknown>>;
      };
      expect(manifest.stories).toEqual([{ file: "Advent.z5", gameId: "advent", title: "Advent" }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("una descripción demasiado larga responde 400 sin tocar el manifiesto", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-curation-"));
    try {
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("curaduria-larga");
      const res = await patchDescription(app, a, "advent", "a".repeat(2001));
      expect(res.statusCode).toBe(400);
      expect(existsSync(join(dir, "catalog.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un gameId fuera del catálogo responde 404 sin tocar el manifiesto", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-curation-"));
    try {
      const original = JSON.stringify({ stories: [] });
      writeFileSync(join(dir, "catalog.json"), original);
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("curaduria-404");
      const res = await patchDescription(app, a, "nadie", "x");
      expect(res.statusCode).toBe(404);
      expect(readFileSync(join(dir, "catalog.json"), "utf8")).toBe(original);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un usuario que no es administrador recibe 403", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-curation-"));
    try {
      const app = buildApp({ storiesDir: dir });
      const a = await userWithSession(repos, "curaduria-no-admin");
      const res = await patchDescription(app, a, "advent", "x");
      expect(res.statusCode).toBe(403);
      expect(existsSync(join(dir, "catalog.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un manifiesto ilegible responde 500 sin escribir nada", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-curation-"));
    try {
      // catalog.json como directorio: la lectura falla en cualquier plataforma.
      mkdirSync(join(dir, "catalog.json"));
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("curaduria-ilegible");
      const res = await patchDescription(app, a, "advent", "x");
      expect(res.statusCode).toBe(500);
      expect(res.json().error).toBe("manifest_error");
      expect(statSync(join(dir, "catalog.json")).isDirectory()).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("el listado refleja la descripción sin reiniciar el servidor", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-curation-"));
    try {
      const original = catalog.find((g) => g.gameId === "advent");
      if (!original) throw new Error("advent fuera del catálogo de prueba");
      const reload = vi.fn(async () => {
        // Simula lo que hace el registro vivo al recargar: sustituir el contenido del catálogo.
        catalog.length = 0;
        catalog.push({ ...original, description: "Descripción recargada." });
      });
      const app = buildApp({ storiesDir: dir, reloadCatalog: reload });
      const a = await adminWithSession("curaduria-listado");
      try {
        const res = await patchDescription(app, a, "advent", "Descripción recargada.");
        expect(res.statusCode).toBe(200);
        const list = await app.inject({
          method: "GET",
          url: "/games",
          headers: { cookie: a.cookie },
        });
        const games = list.json().games as Array<{ id: string; description?: string }>;
        expect(games.find((g) => g.id === "advent")?.description).toBe("Descripción recargada.");
      } finally {
        // El catálogo es compartido entre tests del describe: se restaura su contenido.
        catalog.length = 0;
        catalog.push(original);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // Curaduría de entradas de introducción (admin-game-intro-inputs): mismo patrón de manifiesto
  // que la descripción, pero las entradas NO se recortan (cada una es una pulsación enviada
  // tal cual al juego: los espacios son significativos y la cadena vacía es Enter).
  function patchIntroInputs(
    app: FastifyInstance,
    a: { cookie: string; csrf: string },
    gameId: string,
    introInputs: readonly string[],
  ) {
    return app.inject({
      method: "PATCH",
      url: `/admin/games/${gameId}/intro-inputs`,
      headers: {
        cookie: a.cookie,
        origin: ORIGIN,
        "x-csrf-token": a.csrf,
        "content-type": "application/json",
      },
      payload: { introInputs },
    });
  }

  it("fijar las entradas de introducción fusiona la entrada y recarga el catálogo", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      writeFileSync(
        join(dir, "catalog.json"),
        JSON.stringify({
          stories: [
            { file: "aisle.z5", gameId: "aisle", title: "Aisle" },
            { file: "Advent.z5", gameId: "advent", title: "Advent", description: "curada" },
          ],
        }),
      );
      const reload = vi.fn(async () => undefined);
      const app = buildApp({ storiesDir: dir, reloadCatalog: reload });
      const a = await adminWithSession("intro-fijar");
      const res = await patchIntroInputs(app, a, "advent", [" ", "", "j"]);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ gameId: "advent", introInputs: [" ", "", "j"] });
      const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
        stories: Array<Record<string, unknown>>;
      };
      expect(manifest.stories).toEqual([
        { file: "aisle.z5", gameId: "aisle", title: "Aisle" },
        {
          file: "Advent.z5",
          gameId: "advent",
          title: "Advent",
          description: "curada",
          introInputs: [" ", "", "j"],
        },
      ]);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fijar las entradas de un juego sin entrada en el manifiesto crea la entrada", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("intro-sin-entrada");
      const res = await patchIntroInputs(app, a, "advent", ["j"]);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ gameId: "advent", introInputs: ["j"] });
      const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
        stories: Array<Record<string, unknown>>;
      };
      expect(manifest.stories).toEqual([{ file: "Advent.z5", introInputs: ["j"] }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("vaciar las entradas de introducción borra la declaración y conserva el resto", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      writeFileSync(
        join(dir, "catalog.json"),
        JSON.stringify({
          stories: [
            {
              file: "Advent.z5",
              gameId: "advent",
              title: "Advent",
              introInputs: ["j"],
              description: "d",
            },
          ],
        }),
      );
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("intro-vaciar");
      const res = await patchIntroInputs(app, a, "advent", []);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ gameId: "advent", introInputs: null });
      const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
        stories: Array<Record<string, unknown>>;
      };
      expect(manifest.stories).toEqual([
        { file: "Advent.z5", gameId: "advent", title: "Advent", description: "d" },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("las entradas de introducción se persisten tal cual, sin recorte", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("intro-sin-recorte");
      const res = await patchIntroInputs(app, a, "advent", ["  x  ", "", " "]);
      expect(res.statusCode).toBe(200);
      expect(res.json().introInputs).toEqual(["  x  ", "", " "]);
      const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
        stories: Array<Record<string, unknown>>;
      };
      expect(manifest.stories[0]?.introInputs).toEqual(["  x  ", "", " "]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("una lista que excede el máximo responde 400 sin tocar el manifiesto", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("intro-demasiadas");
      const res = await patchIntroInputs(app, a, "advent", Array(MAX_INTRO_INPUTS + 1).fill("a"));
      expect(res.statusCode).toBe(400);
      expect(existsSync(join(dir, "catalog.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("una entrada demasiado larga responde 400 sin tocar el manifiesto", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("intro-larga");
      const res = await patchIntroInputs(app, a, "advent", ["x".repeat(201)]);
      expect(res.statusCode).toBe(400);
      expect(existsSync(join(dir, "catalog.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("una entrada con salto de línea responde 400 sin tocar el manifiesto", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("intro-salto");
      const res = await patchIntroInputs(app, a, "advent", ["a\nb"]);
      expect(res.statusCode).toBe(400);
      expect(existsSync(join(dir, "catalog.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un gameId fuera del catálogo responde 404 sin tocar el manifiesto (introInputs)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      const original = JSON.stringify({ stories: [] });
      writeFileSync(join(dir, "catalog.json"), original);
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("intro-404");
      const res = await patchIntroInputs(app, a, "nadie", ["j"]);
      expect(res.statusCode).toBe(404);
      expect(readFileSync(join(dir, "catalog.json"), "utf8")).toBe(original);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un usuario que no es administrador recibe 403 (introInputs)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      const app = buildApp({ storiesDir: dir });
      const a = await userWithSession(repos, "intro-no-admin");
      const res = await patchIntroInputs(app, a, "advent", ["j"]);
      expect(res.statusCode).toBe(403);
      expect(existsSync(join(dir, "catalog.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un manifiesto ilegible responde 500 sin escribir nada (introInputs)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      // catalog.json como directorio: la lectura falla en cualquier plataforma.
      mkdirSync(join(dir, "catalog.json"));
      const app = buildApp({ storiesDir: dir });
      const a = await adminWithSession("intro-ilegible");
      const res = await patchIntroInputs(app, a, "advent", ["j"]);
      expect(res.statusCode).toBe(500);
      expect(res.json().error).toBe("manifest_error");
      expect(statSync(join(dir, "catalog.json")).isDirectory()).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("el listado expone las entradas de introducción solo cuando se declaran y sin reinicio", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frotzia-intro-"));
    try {
      const original = catalog.find((g) => g.gameId === "advent");
      if (!original) throw new Error("advent fuera del catálogo de prueba");
      const reload = vi.fn(async () => {
        catalog.length = 0;
        catalog.push({ ...original, introInputs: [" ", "j"] });
      });
      const app = buildApp({ storiesDir: dir, reloadCatalog: reload });
      const a = await adminWithSession("intro-listado");
      try {
        // Sin declarar: el juego no incluye la clave en el listado.
        const before = await app.inject({
          method: "GET",
          url: "/games",
          headers: { cookie: a.cookie },
        });
        const gamesBefore = before.json().games as Array<{ id: string; introInputs?: string[] }>;
        expect(gamesBefore.find((g) => g.id === "advent")?.introInputs).toBeUndefined();
        // Al fijar con recarga del catálogo vivo, el listado las expone de inmediato.
        const res = await patchIntroInputs(app, a, "advent", [" ", "j"]);
        expect(res.statusCode).toBe(200);
        const after = await app.inject({
          method: "GET",
          url: "/games",
          headers: { cookie: a.cookie },
        });
        const gamesAfter = after.json().games as Array<{ id: string; introInputs?: string[] }>;
        expect(gamesAfter.find((g) => g.id === "advent")?.introInputs).toEqual([" ", "j"]);
      } finally {
        // El catálogo es compartido entre tests del describe: se restaura su contenido.
        catalog.length = 0;
        catalog.push(original);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("POST sin token CSRF responde 403 y no borra nada", async () => {
    const app = buildApp();
    const a = await userWithSession(repos, "a");
    const id = await seedSession(a.id);
    const res = await app.inject({
      method: "DELETE",
      url: `/sessions/${id}`,
      headers: { cookie: a.cookie, origin: ORIGIN },
    });
    expect(res.statusCode).toBe(403);
    expect(await repos.playSessions.findById(id)).not.toBeNull();
  });

  // Deshabilitación de juegos (disable-games-from-admin): el juego oculto del catálogo público,
  // sin partidas nuevas y con las existentes en solo lectura garantizado por servidor (409).
  describe("deshabilitación de juegos (disable-games-from-admin)", () => {
    const jsonHeaders = (a: { cookie: string; csrf: string }) => ({
      cookie: a.cookie,
      origin: ORIGIN,
      "x-csrf-token": a.csrf,
      "content-type": "application/json",
    });
    const getHeaders = (a: { cookie: string }) => ({ cookie: a.cookie, origin: ORIGIN });

    it("PATCH /admin/games/:gameId/disabled: solo admin, valida el body y persiste el flag", async () => {
      const app = buildApp();
      const a = await userWithSession(repos, "dis-abl");
      const denied = await app.inject({
        method: "PATCH",
        url: "/admin/games/advent/disabled",
        headers: jsonHeaders(a),
        payload: { disabled: true },
      });
      expect(denied.statusCode).toBe(403);
      const admin = await adminWithSession("dis-adm");
      const bad = await app.inject({
        method: "PATCH",
        url: "/admin/games/advent/disabled",
        headers: jsonHeaders(admin),
        payload: {},
      });
      expect(bad.statusCode).toBe(400);
      const unknown = await app.inject({
        method: "PATCH",
        url: "/admin/games/no-existe/disabled",
        headers: jsonHeaders(admin),
        payload: { disabled: true },
      });
      expect(unknown.statusCode).toBe(404);
      const ok = await app.inject({
        method: "PATCH",
        url: "/admin/games/advent/disabled",
        headers: jsonHeaders(admin),
        payload: { disabled: true },
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.json()).toEqual({ gameId: "advent", disabled: true });
      expect((await repos.games.findById("advent"))?.disabled).toBe(true);
      const off = await app.inject({
        method: "PATCH",
        url: "/admin/games/advent/disabled",
        headers: jsonHeaders(admin),
        payload: { disabled: false },
      });
      expect(off.statusCode).toBe(200);
      expect((await repos.games.findById("advent"))?.disabled).toBe(false);
    });

    it("GET /games oculta los deshabilitados; GET /admin/games los lista con flag (solo admin)", async () => {
      const app = buildApp();
      const u = await userWithSession(repos, "dis-usr");
      const admin = await adminWithSession("dis-adm2");
      await repos.games.setDisabled("advent", true);
      const publicList = await app.inject({
        method: "GET",
        url: "/games",
        headers: getHeaders(u),
      });
      expect(publicList.statusCode).toBe(200);
      expect(publicList.json().games).toEqual([]);
      const denied = await app.inject({
        method: "GET",
        url: "/admin/games",
        headers: getHeaders(u),
      });
      expect(denied.statusCode).toBe(403);
      const adminList = await app.inject({
        method: "GET",
        url: "/admin/games",
        headers: getHeaders(admin),
      });
      expect(adminList.statusCode).toBe(200);
      const games = adminList.json().games as Array<{ id: string; disabled: boolean }>;
      expect(games).toHaveLength(1);
      expect(games[0]?.id).toBe("advent");
      expect(games[0]?.disabled).toBe(true);
      await repos.games.setDisabled("advent", false);
      const back = await app.inject({ method: "GET", url: "/games", headers: getHeaders(u) });
      expect(back.json().games as unknown[]).toHaveLength(1);
    });

    it("POST /sessions rechaza juegos deshabilitados con 409 game_disabled", async () => {
      const app = buildApp();
      const u = await userWithSession(repos, "dis-cre");
      await repos.games.setDisabled("advent", true);
      const res = await post(app, "/sessions", u, { gameId: "advent" });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toEqual({ error: "game_disabled", message: "juego deshabilitado" });
      expect(await repos.playSessions.listByUser(u.id)).toHaveLength(0);
    });

    it("partidas de juego deshabilitado: comandos, edición e importación rechazados; título y borrado intactos", async () => {
      const app = buildApp();
      const u = await userWithSession(repos, "dis-ro");
      const id = await seedSession(u.id, { turns: 2 });
      await repos.games.setDisabled("advent", true);
      const headers = { cookie: u.cookie, origin: ORIGIN, "x-csrf-token": u.csrf };
      const turn = await app.inject({
        method: "POST",
        url: `/sessions/${id}/turns`,
        headers: { ...headers, "content-type": "application/json" },
        payload: { input: "north" },
      });
      expect(turn.statusCode).toBe(409);
      expect(turn.json()).toEqual({ error: "game_disabled", message: "juego deshabilitado" });
      const edit = await app.inject({
        method: "POST",
        url: `/sessions/${id}/turns/1/edit`,
        headers: { ...headers, "content-type": "application/json" },
        payload: { input: "sur" },
      });
      expect(edit.statusCode).toBe(409);
      const restore = await app.inject({
        method: "POST",
        url: `/sessions/${id}/save`,
        headers: { ...headers, "content-type": "application/octet-stream" },
        payload: Buffer.from([1, 2, 3]),
      });
      expect(restore.statusCode).toBe(409);
      // La gestión de la partida se conserva: título y borrado.
      const title = await app.inject({
        method: "PATCH",
        url: `/sessions/${id}/title`,
        headers: { ...headers, "content-type": "application/json" },
        payload: { title: "Otro título" },
      });
      expect(title.statusCode).toBe(200);
      const del = await app.inject({ method: "DELETE", url: `/sessions/${id}`, headers });
      expect(del.statusCode).toBe(204);
    });

    it("el listado y el detalle informan readOnly y savesSupported", async () => {
      const app = buildApp();
      const u = await userWithSession(repos, "dis-vis");
      const id = await seedSession(u.id, { turns: 1 });
      const listEnabled = await app.inject({
        method: "GET",
        url: "/sessions",
        headers: getHeaders(u),
      });
      expect(listEnabled.json().sessions[0]).toMatchObject({
        readOnly: false,
        savesSupported: true,
      });
      const detailEnabled = await app.inject({
        method: "GET",
        url: `/sessions/${id}`,
        headers: getHeaders(u),
      });
      expect(detailEnabled.json().readOnly).toBe(false);
      await repos.games.setDisabled("advent", true);
      const listDisabled = await app.inject({
        method: "GET",
        url: "/sessions",
        headers: getHeaders(u),
      });
      expect(listDisabled.json().sessions[0]).toMatchObject({
        readOnly: true,
        savesSupported: true,
      });
      const detailDisabled = await app.inject({
        method: "GET",
        url: `/sessions/${id}`,
        headers: getHeaders(u),
      });
      expect(detailDisabled.json().readOnly).toBe(true);
    });
  });
});

describe("partidas sin guardado (4b)", () => {
  let stack: TestStack;
  let repos: Repositories;
  let catalog: CatalogGame[];

  beforeAll(async () => {
    stack = await startTestStack({ dbName: "frotzia_nosave_test" });
    repos = stack.repos;
    const parsed = parseZHeader(new Uint8Array(await readFile(ADVENT)));
    if (!parsed.ok) throw new Error("cabecera de Advent no válida");
    catalog = [
      {
        gameId: "advent",
        title: "Advent",
        absolutePath: ADVENT,
        header: parsed.header,
        introInputs: [],
        saves: true,
      },
      {
        gameId: "aisle",
        title: "Aisle",
        absolutePath: ADVENT,
        header: parsed.header,
        introInputs: [" "],
        saves: false,
      },
    ];
    await repos.games.upsert({
      _id: "aisle",
      storyPath: ADVENT,
      title: "Aisle",
      header: {
        version: parsed.header.version,
        release: parsed.header.release,
        serial: parsed.header.serial,
        checksum: parsed.header.checksum,
      },
      gameLanguage: { code: "en", confidence: 1, source: "manual" },
      status: "confirmed",
      saveVerb: "save",
    });
  }, TEST_SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await stack?.close();
  }, TEST_SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    await cleanCollections(stack.db, ["users", "authSessions", "playSessions", "turns", "saves"]);
  });

  function buildApp(opts: { logger?: FastifyServerOptions["logger"] } = {}): FastifyInstance {
    const app = Fastify({ logger: opts.logger ?? false });
    registerGameRoutes(app, {
      client: stack.client,
      repos,
      pool: new ProcessPool<GameSlot>({ maxGlobal: 5, maxPerUser: 2, idleTimeoutMs: 60_000 }),
      catalog,
      dfrotzPath: "/nonexistent/dfrotz",
      saveTmpDir: join(here, "..", ".tmp-nosave"),
      storiesDir: join(here, "..", ".tmp-nosave-stories"),
      reloadCatalog: async () => undefined,
      limits: { turnTimeoutMs: 2000, turnQuiescenceMs: 300, maxOutputChars: 20_000 },
      maxInputChars: 300,
      settingsFor: async () => SETTINGS,
      translatorFor: () => ({ translate: async () => ({ command: "x" }) }) as never,
      auth: {
        repos,
        providers: {} as never,
        admins: [],
        ttlDays: 30,
        publicOrigin: ORIGIN,
      },
    });
    return app;
  }

  it("el catálogo marca el juego sin guardado", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const res = await app.inject({ method: "GET", url: "/games", headers: { cookie: u.cookie } });
    const games = res.json().games as Array<{ id: string; savesSupported: boolean }>;
    expect(games.find((g) => g.id === "aisle")?.savesSupported).toBe(false);
    expect(games.find((g) => g.id === "advent")?.savesSupported).toBe(true);
  });

  it("editar un turno de una partida sin guardado responde 422 save_unavailable", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId: u.id,
      gameId: "aisle",
      playerLanguage: "en",
      stylingEnabled: false,
      activeTurn: 1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });
    const res = await app.inject({
      method: "POST",
      url: `/sessions/${id}/turns/1/edit`,
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
      },
      payload: { input: "mirar" },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: "save_unavailable" });
  });

  it("el detalle expone savesSupported y el listado expone continuable", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId: u.id,
      gameId: "aisle",
      playerLanguage: "en",
      stylingEnabled: false,
      activeTurn: 0,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });
    const detail = await app.inject({
      method: "GET",
      url: `/sessions/${id}`,
      headers: { cookie: u.cookie },
    });
    expect(detail.json()).toMatchObject({ savesSupported: false, finished: false });

    const list = await app.inject({
      method: "GET",
      url: "/sessions",
      headers: { cookie: u.cookie },
    });
    expect(list.json().sessions[0]).toMatchObject({ continuable: true });

    await repos.playSessions.setFinished(id, true);
    const listAfter = await app.inject({
      method: "GET",
      url: "/sessions",
      headers: { cookie: u.cookie },
    });
    expect(listAfter.json().sessions[0]).toMatchObject({ continuable: false });
  });

  it("una partida con guardado siempre es continuable aunque esté terminada", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId: u.id,
      gameId: "advent",
      playerLanguage: "en",
      stylingEnabled: false,
      activeTurn: 0,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
      finished: true,
    });
    const list = await app.inject({
      method: "GET",
      url: "/sessions",
      headers: { cookie: u.cookie },
    });
    expect(list.json().sessions[0]).toMatchObject({ continuable: true });
  });

  it("perder el proceso de una partida sin guardado responde 410 session_ended y la marca terminada", async () => {
    const app = buildApp();
    const u = await userWithSession(repos, "a");
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId: u.id,
      gameId: "aisle",
      playerLanguage: "en",
      stylingEnabled: false,
      activeTurn: 0,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });

    // Sin proceso vivo no hay save desde el que rehidratar: la partida se da por terminada.
    const res = await app.inject({
      method: "POST",
      url: `/sessions/${id}/turns`,
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
      },
      payload: { input: "look" },
    });
    expect(res.statusCode).toBe(410);
    expect(res.json()).toMatchObject({ error: "session_ended" });

    // El servidor persiste `finished`: el listado deja de ofrecer la partida como continuable.
    const session = await repos.playSessions.findById(id);
    expect(session?.finished).toBe(true);
    const list = await app.inject({
      method: "GET",
      url: "/sessions",
      headers: { cookie: u.cookie },
    });
    expect(list.json().sessions[0]).toMatchObject({ continuable: false });
  });

  it("el SSE de un turno fallido lleva el estado HTTP y deja constancia en el log", async () => {
    const lines: string[] = [];
    const app = buildApp({
      logger: { level: "info", stream: { write: (line: string) => lines.push(line) } },
    });
    const u = await userWithSession(repos, "a");
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId: u.id,
      gameId: "aisle",
      playerLanguage: "en",
      stylingEnabled: false,
      activeTurn: 0,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });
    const res = await app.inject({
      method: "POST",
      url: `/sessions/${id}/turns`,
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
      },
      payload: { input: "look", stream: true },
    });
    // La respuesta SSE arranca 200; el fallo viaja como evento error con su estado (D4).
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.body).toContain("event: error");
    expect(res.body).toContain('"status":410');
    // El turno fallido queda registrado con la partida afectada y su contexto (D5).
    const failure = parseLogLines(lines).find((l) => l.msg === "operación de partida fallida");
    expect(failure).toBeDefined();
    expect(failure?.gameId).toBe("aisle");
    expect(failure?.sessionId).toBe(id);
    expect(failure?.userId).toBe(u.id);
    // Correlación petición-log: la línea lleva el id de la petición (add-structured-logging).
    expect(typeof failure?.reqId).toBe("string");
  });
});
