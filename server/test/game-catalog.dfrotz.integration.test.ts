/**
 * Integración de `POST /sessions` con los tres juegos del catálogo (6.1).
 *
 * Requiere DFROTZ_PATH y las historias en fixtures/stories. Cada juego se crea con su
 * configuración de `catalog.json` real: Advent sin configuración, PuebloFantasma con la tecla
 * `j` de su menú y Aisle sin guardado.
 *
 * La creación es asíncrona (fix-new-game-startup-and-header-title): el POST responde 201 de
 * inmediato y la preparación (intérprete, intro, turno 0) corre en segundo plano; los tests
 * esperan el estado `ready` con `GET /sessions/:id` antes de comprobar el turno 0 o jugar.
 * dfrotz es un binario de Linux, por lo que la suite se salta en Windows.
 */
import Fastify, { type FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import { discoverStories } from "../src/game/discovery.js";
import { loadCatalog } from "../src/game/catalog.js";
import { ProcessPool } from "../src/game/process-pool.js";
import { registerGameRoutes, type GameSlot } from "../src/web/game-routes.js";
import { issueSession, SESSION_COOKIE } from "../src/auth/sessions.js";
import { LruCache } from "../src/style/lru.js";
import type { StyleResult } from "../src/llm/provider.js";
import type { EffectiveSettings } from "../src/settings/index.js";

const SETUP_TIMEOUT_MS = 180_000;
const ORIGIN = "http://localhost:3000";
const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const STORIES = join(here, "..", "..", "fixtures", "stories");
const HAVE_ALL = existsSync(join(STORIES, "Advent.z5")) && existsSync(join(STORIES, "Aisle.z5"));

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

describe.skipIf(process.platform === "win32" || !dfrotz || !HAVE_ALL)(
  "creación de partida de cada juego (integración)",
  () => {
    let repl: MongoMemoryReplSet;
    let conn: MongoConnection;
    let repos: Repositories;
    let app: FastifyInstance;
    let saveTmpDir: string;
    let pool: ProcessPool<GameSlot>;
    let cookie: string;
    let csrf: string;

    beforeAll(async () => {
      repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
      conn = await connectMongo(repl.getUri("frotzia_games_test"), "frotzia_games_test");
      await ensureIndexes(conn.db);
      repos = createRepositories(conn.db);
      saveTmpDir = await mkdtemp(join(tmpdir(), "frotzia-games-"));

      // El catálogo real del directorio de pruebas: PuebloFantasma con su entrada de introducción
      // y Aisle sin guardado (ver catalog.json de fixtures/stories).
      const discovered = await discoverStories(STORIES);
      const loaded = await loadCatalog(STORIES, discovered.entries);
      for (const g of loaded.games) {
        await repos.games.upsert({
          _id: g.gameId,
          storyPath: g.absolutePath,
          title: g.title,
          header: {
            version: g.header.version,
            release: g.header.release,
            serial: g.header.serial,
            checksum: g.header.checksum,
          },
          gameLanguage: { code: "en", confidence: 1, source: "manual" },
          status: "confirmed",
          saveVerb: "save",
        });
      }

      const user = await repos.users.upsertByIdentity("google", "games", { uiLanguage: "es" });
      const s = await issueSession(repos, user._id, 30);
      cookie = `${SESSION_COOKIE}=${s.token}`;
      csrf = s.csrfToken;

      pool = new ProcessPool<GameSlot>({ maxGlobal: 5, maxPerUser: 3, idleTimeoutMs: 60_000 });
      app = Fastify({ logger: false });
      registerGameRoutes(app, {
        client: conn.client,
        repos,
        pool,
        catalogFor: async () => loaded.games,
        dfrotzPath: dfrotz as string,
        saveTmpDir,
        limits: { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 },
        maxInputChars: 300,
        settingsFor: async () => SETTINGS,
        translatorFor: () => ({ translate: async () => ({ command: "look" }) }) as never,
        stylingFor: () => ({
          provider: { styleTurn: async (raw: string) => ({ text: raw, mappings: [] }) },
          timeoutMs: 5000,
          cache: new LruCache<string, StyleResult>(10),
        }),
        auth: { repos, providers: {} as never, admins: [], ttlDays: 30, publicOrigin: ORIGIN },
      });
    }, SETUP_TIMEOUT_MS);

    afterAll(async () => {
      await pool?.disposeAll();
      if (saveTmpDir) await rm(saveTmpDir, { recursive: true, force: true });
      await conn?.close();
      await repl?.stop();
    }, SETUP_TIMEOUT_MS);

    const create = (gameId: string) =>
      app.inject({
        method: "POST",
        url: "/sessions",
        headers: {
          cookie,
          origin: ORIGIN,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        payload: { gameId, playerLanguage: "en" },
      });

    /** Espera a que la preparación en segundo plano termine: `ready` o `failed`. */
    const waitReady = async (id: string): Promise<void> => {
      const deadline = Date.now() + 30_000;
      for (;;) {
        const res = await app.inject({
          method: "GET",
          url: `/sessions/${id}`,
          headers: { cookie },
        });
        expect(res.statusCode).toBe(200);
        const detail = res.json() as { status: string; statusError?: string };
        if (detail.status === "ready") return;
        if (detail.status === "failed")
          throw new Error(`la preparación falló: ${detail.statusError ?? "sin código"}`);
        if (Date.now() > deadline)
          throw new Error(`la preparación no terminó en 30 s (estado: ${detail.status})`);
        await new Promise((r) => setTimeout(r, 100));
      }
    };

    const detailOf = async (id: string) => {
      const res = await app.inject({ method: "GET", url: `/sessions/${id}`, headers: { cookie } });
      expect(res.statusCode).toBe(200);
      return res.json() as {
        status: string;
        savesSupported: boolean;
        turns: Array<{ number: number; rawOutput: string }>;
      };
    };

    it("Advent se crea como antes, con su turno 0 y su save", async () => {
      const res = await create("advent");
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.savesSupported).toBe(true);
      expect(body.intro).toBeUndefined();
      await waitReady(body.id as string);
      const detail = await detailOf(body.id as string);
      expect(detail.turns[0]?.rawOutput.length).toBeGreaterThan(0);
      expect(await conn.db.collection("saves").countDocuments({ playSessionId: body.id })).toBe(1);
    });

    it("PuebloFantasma se crea con su entrada de introducción y el guardado funciona", async () => {
      const res = await create("pueblofantasma");
      expect(res.statusCode).toBe(201);
      const id = res.json().id as string;
      await waitReady(id);
      const detail = await detailOf(id);
      // El turno 0 muestra la escena de inicio, no el menú.
      expect(detail.turns[0]?.rawOutput).not.toContain("Iniciar el Juego");
      expect(detail.turns[0]?.rawOutput).toContain("Pueblo");
      expect(detail.savesSupported).toBe(true);
      expect(await conn.db.collection("saves").countDocuments({ playSessionId: id })).toBe(1);
    });

    it("Aisle se crea sin guardar y acepta un turno sin escribir save", async () => {
      const res = await create("aisle");
      expect(res.statusCode).toBe(201);
      const id = res.json().id as string;
      await waitReady(id);
      const detail = await detailOf(id);
      expect(detail.savesSupported).toBe(false);
      expect(await conn.db.collection("saves").countDocuments({ playSessionId: id })).toBe(0);

      const turn = await app.inject({
        method: "POST",
        url: `/sessions/${id}/turns`,
        headers: {
          cookie,
          origin: ORIGIN,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        payload: { input: "look" },
      });
      expect(turn.statusCode).toBe(200);
      expect(await conn.db.collection("saves").countDocuments({ playSessionId: id })).toBe(0);
      expect(await conn.db.collection("turns").countDocuments({ playSessionId: id })).toBe(2);
    });

    it("si el intérprete de un juego sin guardado muere, la partida termina con 410", async () => {
      const res = await create("aisle");
      expect(res.statusCode).toBe(201);
      const id = res.json().id as string;
      await waitReady(id);

      // Se mata el proceso del juego: sin save no hay de dónde rehidratar.
      await pool.disposeAll();

      const turn = await app.inject({
        method: "POST",
        url: `/sessions/${id}/turns`,
        headers: {
          cookie,
          origin: ORIGIN,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        payload: { input: "look" },
      });
      expect(turn.statusCode).toBe(410);
      expect(turn.json()).toMatchObject({ error: "session_ended" });

      // El servidor persiste `finished`: el listado deja de ofrecerla como continuable.
      const session = await repos.playSessions.findById(id);
      expect(session?.finished).toBe(true);
      const list = await app.inject({
        method: "GET",
        url: "/sessions",
        headers: { cookie },
      });
      const entry = (list.json().sessions as Array<{ id: string; continuable: boolean }>).find(
        (s) => s.id === id,
      );
      expect(entry?.continuable).toBe(false);
    });
  },
);
