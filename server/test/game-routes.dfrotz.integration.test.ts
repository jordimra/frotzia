/**
 * Flujo HTTP completo con dfrotz real (10.1 y 10.2): crear partida, turno, SSE, deshacer, editar.
 * Requiere DFROTZ_PATH y la historia Advent en fixtures/stories.
 */
import Fastify, { type FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import { parseZHeader } from "../src/game/zheader.js";
import { ProcessPool } from "../src/game/process-pool.js";
import { registerGameRoutes, type GameSlot } from "../src/web/game-routes.js";
import { issueSession, SESSION_COOKIE } from "../src/auth/sessions.js";
import type { CatalogGame } from "../src/game/catalog.js";
import { LruCache } from "../src/style/lru.js";
import type { StyleResult } from "../src/llm/provider.js";

const SETUP_TIMEOUT_MS = 180_000;
const ORIGIN = "http://localhost:3000";
const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");

describe.skipIf(!dfrotz || !existsSync(ADVENT))(
  "partidas por HTTP con dfrotz (integración)",
  () => {
    let repl: MongoMemoryReplSet;
    let conn: MongoConnection;
    let repos: Repositories;
    let app: FastifyInstance;
    let saveTmpDir: string;
    let pool: ProcessPool<GameSlot>;
    let cookie: string;
    let csrf: string;
    let userId: string;
    let styleFails = false;

    beforeAll(async () => {
      repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
      conn = await connectMongo(repl.getUri("frotzia_routes_df_test"), "frotzia_routes_df_test");
      await ensureIndexes(conn.db);
      repos = createRepositories(conn.db);
      saveTmpDir = await mkdtemp(join(tmpdir(), "frotzia-http-"));
      const parsed = parseZHeader(new Uint8Array(await readFile(ADVENT)));
      if (!parsed.ok) throw new Error("cabecera de Advent no válida");
      const catalog: CatalogGame[] = [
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
      const user = await repos.users.upsertByIdentity("google", "df", { uiLanguage: "es" });
      userId = user._id;
      const s = await issueSession(repos, user._id, 30);
      cookie = `${SESSION_COOKIE}=${s.token}`;
      csrf = s.csrfToken;

      pool = new ProcessPool<GameSlot>({ maxGlobal: 5, maxPerUser: 2, idleTimeoutMs: 60_000 });
      app = Fastify({ logger: false });
      registerGameRoutes(app, {
        client: conn.client,
        repos,
        pool,
        catalog,
        dfrotzPath: dfrotz as string,
        saveTmpDir,
        limits: { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 },
        maxInputChars: 300,
        confidenceThreshold: 0.7,
        translatorFor: () => ({
          translate: async () => {
            throw new Error("no usado");
          },
        }),
        stylingFor: () => ({
          provider: {
            styleTurn: async (raw: string, _ctx, onToken) => {
              if (styleFails) throw new Error("HTTP 503");
              onToken?.("…");
              return { text: raw, mappings: [] };
            },
          },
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

    const call = (method: "POST" | "PATCH" | "DELETE", url: string, payload?: unknown) =>
      app.inject({
        method,
        url,
        headers: {
          cookie,
          origin: ORIGIN,
          "x-csrf-token": csrf,
          ...(payload !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
      });

    let sid = "";

    it("crear partida devuelve la introducción y persiste el turno 0", async () => {
      const res = await call("POST", "/sessions", { gameId: "advent", playerLanguage: "en" });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      sid = body.id;
      expect(body.intro.rawOutput.length).toBeGreaterThan(0);
      expect(await conn.db.collection("turns").countDocuments({ playSessionId: sid })).toBe(1);
    });

    it("un turno persiste el turno 1 y el listado de turnos lo refleja", async () => {
      const res = await call("POST", `/sessions/${sid}/turns`, { input: "north" });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ kind: "turn", ok: true, turnNumber: 1 });
      const detail = (
        await app.inject({ method: "GET", url: `/sessions/${sid}`, headers: { cookie } })
      ).json();
      expect(detail.activeTurn).toBe(1);
      expect(detail.turns.map((t: { number: number }) => t.number)).toEqual([0, 1]);
    });

    it("SSE: el turno llega como eventos turn y final", async () => {
      const res = await call("POST", `/sessions/${sid}/turns`, { input: "look", stream: true });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/event-stream");
      expect(res.body).toContain("event: turn");
      expect(res.body).toContain("event: final");
    });

    it("SSE con estilización válida: token, turn y final con la salida validada", async () => {
      styleFails = false;
      const res = await call("POST", `/sessions/${sid}/turns`, { input: "look", stream: true });
      expect(res.headers["content-type"]).toContain("text/event-stream");
      expect(res.body).toContain("event: token");
      expect(res.body).toContain("event: final");
      expect(res.body).not.toContain("event: error");
      expect(res.body).toContain('"styledOutput"');
    });

    it("SSE con proveedor caído: final en RAW con motivo provider_unavailable y aviso", async () => {
      styleFails = true;
      const res = await call("POST", `/sessions/${sid}/turns`, { input: "look", stream: true });
      styleFails = false;
      expect(res.body).toContain("provider_unavailable");
      expect(res.body).toContain("raw_output");
    });

    it("/deshacer vuelve al turno anterior con su save", async () => {
      const activeBefore = (await repos.playSessions.findById(sid))?.activeTurn ?? 0;
      const res = await call("POST", `/sessions/${sid}/turns`, { input: "/deshacer" });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ kind: "meta", command: "undo" });
      expect((await repos.playSessions.findById(sid))?.activeTurn).toBeLessThan(activeBefore);
    });

    it("editar un turno reconstruye desde el save anterior y responde el nuevo turno", async () => {
      const res = await call("POST", `/sessions/${sid}/turns/1/edit`, { input: "south" });
      expect(res.statusCode).toBe(200);
      expect(res.json().turn).toMatchObject({ ok: true, turnNumber: 1 });
    });

    it("borrar la partida termina el proceso y elimina la partida", async () => {
      const res = await call("DELETE", `/sessions/${sid}`);
      expect(res.statusCode).toBe(204);
      expect(await repos.playSessions.findById(sid)).toBeNull();
      expect(userId).toBeTruthy();
    });
  },
);
