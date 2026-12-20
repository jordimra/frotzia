/**
 * Rutas de partidas (10.1) sin dfrotz: autenticación, aislamiento entre usuarios, listados,
 * ajustes, meta-comandos, traducción con cupo, borrado. Los turnos con proceso real van en
 * los tests gated por DFROTZ_PATH.
 */
import Fastify, { type FastifyInstance } from "fastify";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import { parseZHeader } from "../src/game/zheader.js";
import { ProcessPool } from "../src/game/process-pool.js";
import { createCatalogCache, type CatalogCache } from "../src/game/catalog-cache.js";
import { syncCatalogGames } from "../src/game/catalog-sync.js";
import { registerGameRoutes, type GameSlot } from "../src/web/game-routes.js";
import { issueSession, SESSION_COOKIE } from "../src/auth/sessions.js";
import { LlmQuota, LlmLimitError, type UsageStore } from "../src/llm/quota.js";
import type { LlmProvider, TranslateContext, TranslationResult } from "../src/llm/provider.js";
import type { CatalogGame } from "../src/game/catalog.js";
import {
  effectiveSettings,
  type EffectiveSettings,
  type SettingsDefaults,
} from "../src/settings/index.js";

const SETUP_TIMEOUT_MS = 180_000;
const ORIGIN = "http://localhost:3000";
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");

/** Configuración efectiva por defecto de estos tests (sin LLM ni overrides). */
const SETTINGS: EffectiveSettings = {
  llm: null,
  gamesDir: "",
  thresholds: {
    gameLangMinTextChars: 400,
    gameLangConfidence: 0.8,
    inputTranslationConfidence: 0.7,
  },
  quotas: { requestsPerMinute: 60, dailyTokenBudget: 1000 },
};

function memoryUsage(): UsageStore {
  return {
    async get() {
      return null;
    },
    async add() {
      return undefined;
    },
  };
}

describe("rutas de partidas (integración, sin dfrotz)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;
  let catalog: CatalogGame[];
  let translate: (input: string, ctx?: TranslateContext) => Promise<TranslationResult>;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_routes_test"), "frotzia_routes_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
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
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    translate = async () => {
      throw new Error("sin proveedor");
    };
    for (const name of [
      "users",
      "authSessions",
      "playSessions",
      "turns",
      "saves",
      "glossary",
      "settings",
    ]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  /** Usuario con sesión real (cookie + csrf) creado por el repositorio. */
  async function userWithSession(externalId: string) {
    const user = await repos.users.upsertByIdentity("google", externalId, { uiLanguage: "es" });
    const s = await issueSession(repos, user._id, 30);
    return { id: user._id, cookie: `${SESSION_COOKIE}=${s.token}`, csrf: s.csrfToken };
  }

  function buildApp(opts: { withStyling?: boolean } = {}): FastifyInstance {
    const app = Fastify({ logger: false });
    const quota = new LlmQuota({ usage: memoryUsage() });
    const authDeps = {
      repos,
      providers: {} as never,
      admins: [],
      ttlDays: 30,
      publicOrigin: ORIGIN,
    };
    registerGameRoutes(app, {
      client: conn.client,
      repos,
      pool: new ProcessPool<GameSlot>({ maxGlobal: 5, maxPerUser: 2, idleTimeoutMs: 60_000 }),
      catalogFor: async () => catalog,
      dfrotzPath: "/nonexistent/dfrotz",
      saveTmpDir: join(here, "..", ".tmp-routes"),
      limits: { turnTimeoutMs: 2000, turnQuiescenceMs: 300, maxOutputChars: 20_000 },
      maxInputChars: 300,
      settingsFor: async () => SETTINGS,
      translatorFor: (userId) =>
        quota.guard(
          userId,
          { translate: (input, ctx) => translate(input, ctx) } as Pick<LlmProvider, "translate">,
          SETTINGS.quotas,
        ),
      ...(opts.withStyling
        ? {
            stylingFor: () => ({
              provider: { styleTurn: async () => ({ text: "", mappings: [] }) },
              timeoutMs: 1000,
              cache: undefined as never,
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
    } = {},
  ) {
    const id = opts.id ?? randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId,
      gameId: opts.gameId ?? "advent",
      playerLanguage: opts.playerLanguage ?? "en",
      stylingEnabled: false,
      activeTurn: (opts.turns ?? 0) - 1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: opts.lastActivityAt ?? new Date(),
      ...(opts.status !== undefined ? { status: opts.status } : {}),
      ...(opts.statusError !== undefined ? { statusError: opts.statusError } : {}),
    });
    for (let n = 0; n < (opts.turns ?? 0); n++) {
      await repos.turns.insert({
        playSessionId: id,
        number: n,
        input: n === 0 ? "" : `cmd${n}`,
        command: n === 0 ? "" : `cmd${n}`,
        rawOutput: `salida ${n}`,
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
    expect((await app.inject({ method: "GET", url: "/sessions" })).statusCode).toBe(401);
  });

  it("el catálogo expone id y título, nunca rutas del sistema de ficheros", async () => {
    const app = buildApp();
    const u = await userWithSession("a");
    const res = await app.inject({ method: "GET", url: "/games", headers: { cookie: u.cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      games: [{ id: "advent", title: "Advent", savesSupported: true }],
    });
    expect(res.body).not.toContain("Advent.z5");
  });

  it("crear partida con juego desconocido o idioma no soportado responde 404 / 400", async () => {
    const app = buildApp();
    const u = await userWithSession("a");
    expect((await post(app, "/sessions", u, { gameId: "nope" })).statusCode).toBe(404);
    expect(
      (await post(app, "/sessions", u, { gameId: "advent", playerLanguage: "xx" })).statusCode,
    ).toBe(400);
  });

  it("crear partida responde 201 de inmediato y la preparación fallida la marca failed", async () => {
    const app = buildApp();
    const u = await userWithSession("a");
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
    const u = await userWithSession("a");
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
    const u = await userWithSession("a");
    const id = await seedSession(u.id);
    const detail = await app.inject({
      method: "GET",
      url: `/sessions/${id}`,
      headers: { cookie: u.cookie },
    });
    expect(detail.json()).toMatchObject({ gameLanguage: "auto" });
  });

  it("el detalle informa el estado de preparación y el error de las fallidas", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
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

  it("listado solo de partidas propias, la más reciente primero", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
    const b = await userWithSession("b");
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

  it("partida ajena responde 404 igual que una inexistente", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
    const b = await userWithSession("b");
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
    const a = await userWithSession("a");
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

  it("ajustes: playerLanguage válido se guarda; estilización sin proveedor responde 409", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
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

  it("meta-comandos: desconocido 400; reinicio sin confirmar 409 sin tocar la partida", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre el buzón" });
    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ error: "llm_limited" });
    expect(await conn.db.collection("turns").countDocuments({ playSessionId: id })).toBe(0);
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
    const a = await userWithSession("a");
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
    expect(await conn.db.collection("turns").countDocuments({ playSessionId: id })).toBe(0);
  });

  it("el cuerpo de desambiguación descarta candidatas redundantes", async () => {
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
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    await repos.playSessions.setGameLanguage(id, "es");
    await post(app, `/sessions/${id}/turns`, a, { input: "abre el buzón" });
    expect(called).toBe(false);
  });

  it("respuesta del proveedor inválida: 422 translation_invalid", async () => {
    translate = async () => ({ command: 5 }) as unknown as TranslationResult;
    const app = buildApp();
    const a = await userWithSession("a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "abre" });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: "translation_invalid" });
  });

  it("entrada demasiado larga responde 400", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    // Sin dfrotz el turno no llega a ejecutarse, pero la decisión ya es no traducir (D4).
    await post(app, `/sessions/${id}/turns`, a, { input: "open mailbox", resolved: true });
    expect(called).toBe(false);
  });

  it("entrada resuelta conserva los meta-comandos", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
    const id = await seedSession(a.id, { playerLanguage: "es" });
    const res = await post(app, `/sessions/${id}/turns`, a, { input: "   ", resolved: true });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: "empty" });
    expect(called).toBe(false);
  });

  it("editar el turno 0 responde 400 sin reconstruir la partida", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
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
    expect(await conn.db.collection("turns").countDocuments({ playSessionId: id })).toBe(2);
    const turn1 = (await repos.turns.listBySession(id)).find((t) => t.number === 1);
    expect(turn1?.command).toBe("cmd1");
  });

  it("editar con traducción fallida responde 422 sin aplicar el rollback", async () => {
    translate = async () => {
      throw new Error("caída del proveedor");
    };
    const app = buildApp();
    const a = await userWithSession("a");
    const id = await seedSession(a.id, { playerLanguage: "es", turns: 2 });
    const res = await post(app, `/sessions/${id}/turns/1/edit`, a, { input: "abre" });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: "translation_failed" });
    expect((await repos.playSessions.findById(id))?.activeTurn).toBe(1);
  });

  it("editar con cupo LLM agotado responde 429 sin aplicar el rollback", async () => {
    translate = async () => {
      throw new LlmLimitError("budget_exhausted");
    };
    const app = buildApp();
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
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
    const a = await userWithSession("a");
    const id = await seedSession(a.id, { turns: 2 });
    const res = await app.inject({
      method: "DELETE",
      url: `/sessions/${id}`,
      headers: { cookie: a.cookie, origin: ORIGIN, "x-csrf-token": a.csrf },
    });
    expect(res.statusCode).toBe(204);
    expect(await repos.playSessions.findById(id)).toBeNull();
    expect(await conn.db.collection("turns").countDocuments({ playSessionId: id })).toBe(0);
  });

  it("fijar gameLanguage es solo para administradores (403 si no) y deja source manual", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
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
    await conn.db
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
    const a = await userWithSession("sv");
    await conn.db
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

  it("POST sin token CSRF responde 403 y no borra nada", async () => {
    const app = buildApp();
    const a = await userWithSession("a");
    const id = await seedSession(a.id);
    const res = await app.inject({
      method: "DELETE",
      url: `/sessions/${id}`,
      headers: { cookie: a.cookie, origin: ORIGIN },
    });
    expect(res.statusCode).toBe(403);
    expect(await repos.playSessions.findById(id)).not.toBeNull();
  });
});

describe("partidas sin guardado (4b)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;
  let catalog: CatalogGame[];

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_nosave_test"), "frotzia_nosave_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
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
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of ["users", "authSessions", "playSessions", "turns", "saves"]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  async function userWithSession(externalId: string) {
    const user = await repos.users.upsertByIdentity("google", externalId, { uiLanguage: "es" });
    const s = await issueSession(repos, user._id, 30);
    return { id: user._id, cookie: `${SESSION_COOKIE}=${s.token}`, csrf: s.csrfToken };
  }

  function buildApp(): FastifyInstance {
    const app = Fastify({ logger: false });
    registerGameRoutes(app, {
      client: conn.client,
      repos,
      pool: new ProcessPool<GameSlot>({ maxGlobal: 5, maxPerUser: 2, idleTimeoutMs: 60_000 }),
      catalogFor: async () => catalog,
      dfrotzPath: "/nonexistent/dfrotz",
      saveTmpDir: join(here, "..", ".tmp-nosave"),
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
    const u = await userWithSession("a");
    const res = await app.inject({ method: "GET", url: "/games", headers: { cookie: u.cookie } });
    const games = res.json().games as Array<{ id: string; savesSupported: boolean }>;
    expect(games.find((g) => g.id === "aisle")?.savesSupported).toBe(false);
    expect(games.find((g) => g.id === "advent")?.savesSupported).toBe(true);
  });

  it("editar un turno de una partida sin guardado responde 422 save_unavailable", async () => {
    const app = buildApp();
    const u = await userWithSession("a");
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
    const u = await userWithSession("a");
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
    const u = await userWithSession("a");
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
    const u = await userWithSession("a");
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
    const app = buildApp();
    const u = await userWithSession("a");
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
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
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
      // El turno fallido queda registrado con la partida afectada (D5).
      expect(errSpy.mock.calls.some((call) => String(call[0]).includes(id))).toBe(true);
    } finally {
      errSpy.mockRestore();
    }
  });
});

/**
 * Carpetas de juegos por usuario (add-configurable-games-folder, grupos 3 y 4): arnés con un
 * árbol de juegos real (raíz + subcarpetas `clasics` y `otras`), la caché de catálogos con reloj
 * inyectable y sync lazy, y la configuración efectiva resuelta desde `userSettings` como en
 * index.ts. Sin dfrotz: las pruebas verifican el contrato HTTP (puertas, namespaces y listados),
 * no la ejecución del intérprete.
 */
describe("carpetas de juegos por usuario (integración)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;
  let storiesRoot: string;
  let saveTmpDir: string;
  let cache: CatalogCache;
  let clasicsFile: string;
  /** Reloj de la caché: se avanza para caducar entradas entre fases de una prueba. */
  let clock: number;

  const DEFAULTS: SettingsDefaults = {
    llm: null,
    thresholds: {
      gameLangMinTextChars: 400,
      gameLangConfidence: 0.8,
      inputTranslationConfidence: 0.7,
    },
    quotas: { requestsPerMinute: 60, dailyTokenBudget: 1000 },
  };

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_gamesdir_test"), "frotzia_gamesdir_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
    storiesRoot = await mkdtemp(join(tmpdir(), "frotzia-gamesdir-"));
    saveTmpDir = await mkdtemp(join(tmpdir(), "frotzia-gamesdir-tmp-"));
    clasicsFile = join(storiesRoot, "clasics", "clasic.z5");
    await mkdir(join(storiesRoot, "clasics"), { recursive: true });
    await mkdir(join(storiesRoot, "otras"), { recursive: true });
    await copyFile(ADVENT, join(storiesRoot, "advent.z5"));
    await copyFile(ADVENT, clasicsFile);
    await copyFile(ADVENT, join(storiesRoot, "otras", "otro.z5"));
    clock = 0;
    cache = createCatalogCache({
      storiesDir: storiesRoot,
      ttlMs: 60_000,
      now: () => clock,
      sync: (games, gamesDir) => syncCatalogGames(repos, games, gamesDir),
    });
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of [
      "users",
      "authSessions",
      "playSessions",
      "turns",
      "saves",
      "games",
      "userSettings",
    ]) {
      await conn.db.collection(name).deleteMany({});
    }
    // Restaura la subcarpeta clasics a su estado inicial: las pruebas borran y copian ficheros.
    await rm(join(storiesRoot, "clasics"), { recursive: true, force: true });
    await mkdir(join(storiesRoot, "clasics"), { recursive: true });
    await copyFile(ADVENT, clasicsFile);
    // Cada prueba parte de una caché caducada: los ficheros del árbol pueden haber cambiado.
    clock += 120_000;
  });

  afterAll(async () => {
    await rm(storiesRoot, { recursive: true, force: true });
    await rm(saveTmpDir, { recursive: true, force: true });
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  /** Caduca la caché de catálogos: la próxima lectura redescubre el árbol. */
  const expireCache = () => {
    clock += 61_000;
  };

  async function userWithSession(externalId: string) {
    const user = await repos.users.upsertByIdentity("google", externalId, { uiLanguage: "es" });
    const s = await issueSession(repos, user._id, 30);
    return { id: user._id, cookie: `${SESSION_COOKIE}=${s.token}`, csrf: s.csrfToken };
  }

  /** Fija (o elimina, con null) la carpeta efectiva del usuario como haría el PATCH de ajustes. */
  const setGamesDir = (userId: string, dir: string | null) =>
    dir === null
      ? repos.userSettings.delete(userId)
      : repos.userSettings.set(userId, { gamesDir: dir });

  function buildApp(): FastifyInstance {
    const app = Fastify({ logger: false });
    registerGameRoutes(app, {
      client: conn.client,
      repos,
      pool: new ProcessPool<GameSlot>({ maxGlobal: 5, maxPerUser: 2, idleTimeoutMs: 60_000 }),
      catalogFor: cache.catalogFor,
      dfrotzPath: "/nonexistent/dfrotz",
      saveTmpDir,
      limits: { turnTimeoutMs: 2000, turnQuiescenceMs: 300, maxOutputChars: 20_000 },
      maxInputChars: 300,
      // Cableado idéntico al de index.ts: la carpeta efectiva sale de los overrides (D7).
      settingsFor: async (userId: string) =>
        effectiveSettings(DEFAULTS, await repos.userSettings.get(userId)),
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
  const get = (app: FastifyInstance, url: string, u: { cookie: string }) =>
    app.inject({ method: "GET", url, headers: { cookie: u.cookie } });

  /** Partida sembrada en el namespace indicado, con sus turnos (0 = intro). */
  async function seedNamespacedSession(
    userId: string,
    gameId: string,
    gamesDir: string | undefined,
    turns: number,
  ): Promise<string> {
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId,
      gameId,
      ...(gamesDir !== undefined ? { gamesDir } : {}),
      playerLanguage: "en",
      stylingEnabled: false,
      activeTurn: turns - 1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });
    for (let n = 0; n < turns; n++) {
      await repos.turns.insert({
        playSessionId: id,
        number: n,
        input: n === 0 ? "" : `cmd${n}`,
        command: n === 0 ? "" : `cmd${n}`,
        rawOutput: `salida ${n}`,
        createdAt: new Date(),
      });
    }
    return id;
  }

  it("GET /games refleja la carpeta efectiva de cada usuario y sincroniza ids namespaceados (3.1)", async () => {
    const app = buildApp();
    const root = await userWithSession("root");
    const clasics = await userWithSession("clasics");
    const otras = await userWithSession("otras");
    await setGamesDir(clasics.id, "clasics");
    await setGamesDir(otras.id, "otras");

    const rootRes = await get(app, "/games", root);
    expect(rootRes.json()).toEqual({
      games: [{ id: "advent", title: "advent", savesSupported: true }],
    });
    const clasicsRes = await get(app, "/games", clasics);
    expect(clasicsRes.json()).toEqual({
      games: [{ id: "clasic", title: "clasic", savesSupported: true }],
    });
    const otrasRes = await get(app, "/games", otras);
    expect((otrasRes.json() as { games: Array<{ id: string }> }).games.map((g) => g.id)).toEqual([
      "otro",
    ]);
    // Ninguna respuesta expone rutas del sistema de ficheros.
    for (const res of [rootRes, clasicsRes, otrasRes]) {
      expect(res.body).not.toContain(storiesRoot);
      expect(res.body).not.toContain(".z5");
    }
    // El sync lazy registra los documentos con ids namespaceados; la raíz, pelados.
    expect((await repos.games.findById("advent"))?._id).toBe("advent");
    expect((await repos.games.findById("clasics/clasic"))?._id).toBe("clasics/clasic");
    expect((await repos.games.findById("otras/otro"))?._id).toBe("otras/otro");
  });

  it("POST /sessions valida contra la carpeta efectiva y registra gamesDir (3.2)", async () => {
    const app = buildApp();
    const u = await userWithSession("u");
    await setGamesDir(u.id, "clasics");

    // Un juego de la raíz no existe para este usuario: 404 y ninguna partida creada.
    const fuera = await post(app, "/sessions", u, { gameId: "advent", playerLanguage: "en" });
    expect(fuera.statusCode).toBe(404);
    expect((await get(app, "/sessions", u)).json().sessions).toHaveLength(0);

    const ok = await post(app, "/sessions", u, { gameId: "clasic", playerLanguage: "en" });
    expect(ok.statusCode).toBe(201);
    const doc = await repos.playSessions.findById((ok.json() as { id: string }).id);
    expect(doc?.gamesDir).toBe("clasics");

    // Sin override, la creación es de la raíz y el documento no lleva gamesDir (ausente = raíz).
    const root = await userWithSession("root");
    const okRoot = await post(app, "/sessions", root, { gameId: "advent", playerLanguage: "en" });
    expect(okRoot.statusCode).toBe(201);
    const docRoot = await repos.playSessions.findById((okRoot.json() as { id: string }).id);
    expect(docRoot?.gamesDir).toBeUndefined();
  });

  it("el admin fija idioma en ids namespaceados (%2F codificado) y en ids pelados (3.3)", async () => {
    const app = buildApp();
    const admin = await userWithSession("admin");
    await conn.db
      .collection("users")
      .updateOne({ _id: admin.id } as never, { $set: { isAdmin: true } });
    // El sync lazy de ambos catálogos deja creados los documentos a administrar.
    await cache.catalogFor("");
    await cache.catalogFor("clasics");
    const headers = {
      cookie: admin.cookie,
      origin: ORIGIN,
      "x-csrf-token": admin.csrf,
      "content-type": "application/json",
    };

    const encoded = await app.inject({
      method: "PATCH",
      url: "/admin/games/clasics%2Fclasic/language",
      headers,
      payload: { gameLanguage: "de" },
    });
    expect(encoded.statusCode).toBe(200);
    expect((await repos.games.findById("clasics/clasic"))?.gameLanguage).toEqual({
      code: "de",
      confidence: 1,
      source: "manual",
    });

    // Los ids pelados conservan el comportamiento.
    const bare = await app.inject({
      method: "PATCH",
      url: "/admin/games/advent/language",
      headers,
      payload: { gameLanguage: "fr" },
    });
    expect(bare.statusCode).toBe(200);
    expect((await repos.games.findById("advent"))?.gameLanguage).toEqual({
      code: "fr",
      confidence: 1,
      source: "manual",
    });
  });

  it("turno, /deshacer, /reiniciar y edición responden 409 game_unavailable sin juego (4.1)", async () => {
    const app = buildApp();
    const u = await userWithSession("u");
    await setGamesDir(u.id, "clasics");
    const id = await seedNamespacedSession(u.id, "clasic", "clasics", 2);
    // El fichero desaparece y la caché caduca: el catálogo del namespace queda vacío.
    await rm(clasicsFile);
    expireCache();

    const turn = await post(app, `/sessions/${id}/turns`, u, { input: "look" });
    expect(turn.statusCode).toBe(409);
    expect(turn.json()).toMatchObject({ error: "game_unavailable" });
    const undo = await post(app, `/sessions/${id}/turns`, u, { input: "/deshacer" });
    expect(undo.statusCode).toBe(409);
    expect(undo.json()).toMatchObject({ error: "game_unavailable" });
    const restart = await post(app, `/sessions/${id}/turns`, u, {
      input: "/reiniciar",
      confirmed: true,
    });
    expect(restart.statusCode).toBe(409);
    const edit = await app.inject({
      method: "POST",
      url: `/sessions/${id}/turns/1/edit`,
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
      },
      payload: { input: "look" },
    });
    expect(edit.statusCode).toBe(409);
    expect(edit.json()).toMatchObject({ error: "game_unavailable" });

    // Sin efectos: conversación y versión intactas y ningún proceso lanzado.
    const session = await repos.playSessions.findById(id);
    expect(session?.activeTurn).toBe(1);
    expect(session?.finished).toBeUndefined();
    expect(await conn.db.collection("turns").countDocuments({ playSessionId: id })).toBe(2);
  });

  it("el listado y el detalle informan gameAvailable y conservan el título sin juego (4.2)", async () => {
    const app = buildApp();
    const u = await userWithSession("u");
    await setGamesDir(u.id, "clasics");
    // El sync lazy deja el documento del juego como respaldo de título y guardado.
    await cache.catalogFor("clasics");
    const id = await seedNamespacedSession(u.id, "clasic", "clasics", 2);
    await rm(clasicsFile);
    expireCache();

    const list = await get(app, "/sessions", u);
    expect(list.json().sessions[0]).toMatchObject({
      id,
      gameId: "clasic",
      title: "clasic",
      gameAvailable: false,
      continuable: false,
    });
    const detail = await get(app, `/sessions/${id}`, u);
    expect(detail.json()).toMatchObject({
      gameAvailable: false,
      savesSupported: true,
      finished: false,
    });
  });

  it("una partida de subcarpeta sin guardado se marca terminada al perder el proceso (4.3)", async () => {
    const app = buildApp();
    const u = await userWithSession("u");
    await setGamesDir(u.id, "clasics");
    // Juego sin guardado en la subcarpeta, declarado en el manifiesto del namespace.
    await copyFile(ADVENT, join(storiesRoot, "clasics", "aisle.z5"));
    await writeFile(
      join(storiesRoot, "clasics", "catalog.json"),
      JSON.stringify({ stories: [{ file: "aisle.z5", saves: false }] }),
      "utf8",
    );
    await cache.catalogFor("clasics");
    expect((await repos.games.findById("clasics/aisle"))?.saves).toBe(false);

    const id = await seedNamespacedSession(u.id, "aisle", "clasics", 1);
    // Sin proceso vivo ni save: la partida termina y queda marcada (resolución namespaceada).
    const res = await post(app, `/sessions/${id}/turns`, u, { input: "look" });
    expect(res.statusCode).toBe(410);
    expect(res.json()).toMatchObject({ error: "session_ended" });
    expect((await repos.playSessions.findById(id))?.finished).toBe(true);
  });

  it("ciclo completo: crear en clasics, cambiar a otras, borrar el fichero y restaurarlo (4.4)", async () => {
    const app = buildApp();
    const u = await userWithSession("u");
    await setGamesDir(u.id, "clasics");

    // Paso 1: la partida nace en clasics.
    const created = await post(app, "/sessions", u, { gameId: "clasic", playerLanguage: "en" });
    expect(created.statusCode).toBe(201);
    const sidA = (created.json() as { id: string }).id;
    expect((await repos.playSessions.findById(sidA))?.gamesDir).toBe("clasics");

    // Paso 2: el usuario cambia su carpeta efectiva a otras; la partida sigue resolviéndose en
    // clasics (D4). El turno no es game_unavailable: pasa la puerta y progresa hasta la
    // rehidratación, que falla por no tener save (404 es el comportamiento establecido).
    await setGamesDir(u.id, "otras");
    const detailA = await get(app, `/sessions/${sidA}`, u);
    expect(detailA.json()).toMatchObject({ gameAvailable: true, savesSupported: true });
    const turnA = await post(app, `/sessions/${sidA}/turns`, u, { input: "look" });
    expect(turnA.statusCode).toBe(404);
    expect(turnA.json()).not.toMatchObject({ error: "game_unavailable" });

    // Paso 3: borrado el fichero, solo lectura: ver historial y borrar sí; jugar, no.
    const sidB = await seedNamespacedSession(u.id, "clasic", "clasics", 2);
    await rm(clasicsFile);
    expireCache();
    const listB = await get(app, "/sessions", u);
    const rowB = (listB.json() as { sessions: Array<{ id: string }> }).sessions.find(
      (s) => s.id === sidB,
    );
    expect(rowB).toMatchObject({ gameAvailable: false, continuable: false, title: "clasic" });
    const turnB = await post(app, `/sessions/${sidB}/turns`, u, { input: "look" });
    expect(turnB.statusCode).toBe(409);
    expect(turnB.json()).toMatchObject({ error: "game_unavailable" });
    // Ajustes de la partida y borrado siguen disponibles.
    const settings = await app.inject({
      method: "PATCH",
      url: `/sessions/${sidB}/settings`,
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
      },
      payload: { playerLanguage: "es" },
    });
    expect(settings.statusCode).toBe(200);
    const deleted = await app.inject({
      method: "DELETE",
      url: `/sessions/${sidB}`,
      headers: { cookie: u.cookie, origin: ORIGIN, "x-csrf-token": u.csrf },
    });
    expect(deleted.statusCode).toBe(204);

    // Paso 4: el fichero vuelve a su carpeta y la partida se puede continuar de nuevo.
    await copyFile(ADVENT, clasicsFile);
    expireCache();
    const sidC = await seedNamespacedSession(u.id, "clasic", "clasics", 1);
    const turnC = await post(app, `/sessions/${sidC}/turns`, u, { input: "look" });
    // La puerta se levanta: el turno resuelve en clasics (la rehidratación real requiere dfrotz;
    // sin save, 404 es el comportamiento establecido para juegos con guardado).
    expect(turnC.statusCode).toBe(404);
    expect(turnC.json()).not.toMatchObject({ error: "game_unavailable" });
  });
});
