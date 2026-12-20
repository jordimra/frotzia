/**
 * Flujo HTTP completo con dfrotz real (10.1 y 10.2): crear partida, turno, SSE, deshacer, editar.
 * Requiere DFROTZ_PATH y la historia Advent en fixtures/stories. dfrotz es un binario de Linux
 * (el servidor lo ejecuta dentro de docker), por lo que la suite se salta en Windows.
 */
import Fastify, { type FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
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
import { removeDirRetry } from "../src/game/lifecycle.js";
import type { CatalogGame } from "../src/game/catalog.js";
import { LruCache } from "../src/style/lru.js";
import type { StyleResult, TranslationResult } from "../src/llm/provider.js";
import type { EffectiveSettings } from "../src/settings/index.js";

const SETUP_TIMEOUT_MS = 180_000;
const ORIGIN = "http://localhost:3000";
const dfrotz = process.env.DFROTZ_PATH;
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

describe.skipIf(process.platform === "win32" || !dfrotz || !existsSync(ADVENT))(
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
    /** Retardo del proveedor de estilización: ensancha la ventana de suscripción al intro. */
    let styleDelayMs = 0;
    /** Traductor configurable: por defecto no se usa (partidas en el idioma del juego). */
    let translateInput: (input: string) => Promise<TranslationResult> = async () => {
      throw new Error("no usado");
    };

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
        catalogFor: async () => catalog,
        dfrotzPath: dfrotz as string,
        saveTmpDir,
        limits: { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 },
        maxInputChars: 300,
        settingsFor: async () => SETTINGS,
        translatorFor: () => ({
          translate: async (input: string) => translateInput(input),
        }),
        stylingFor: () => ({
          provider: {
            styleTurn: async (raw: string, _ctx, onToken) => {
              if (styleFails) throw new Error("HTTP 503");
              if (styleDelayMs > 0) await new Promise((r) => setTimeout(r, styleDelayMs));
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
      // En Windows el candado de cwd de los procesos dfrotz tarda un poco en liberarse tras
      // terminarlos: removeDirRetry reintenta el borrado.
      if (saveTmpDir) await removeDirRetry(saveTmpDir);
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

    const getDetail = (id: string) =>
      app.inject({ method: "GET", url: `/sessions/${id}`, headers: { cookie } }).then(
        (r) =>
          r.json() as {
            status: string;
            turns: Array<{ number: number; rawOutput: string }>;
          },
      );

    it("el stream de intro entrega la preparación en vivo: token y final con el turno 0", async () => {
      // Primera estilización de esta intro con la caché del arnés vacía: el proveedor se llama
      // y emite tokens; el retardo mantiene la partida en preparación mientras se suscribe.
      styleDelayMs = 400;
      try {
        const created = await call("POST", "/sessions", {
          gameId: "advent",
          playerLanguage: "en",
        });
        expect(created.statusCode).toBe(201);
        const introSid = (created.json() as { id: string }).id;
        const res = await app.inject({
          method: "GET",
          url: `/sessions/${introSid}/intro?stream=1`,
          headers: { cookie },
        });
        expect(res.statusCode).toBe(200);
        expect(res.headers["content-type"]).toContain("text/event-stream");
        expect(res.body).toContain("event: token");
        expect(res.body).toContain("event: final");
        expect(res.body).not.toContain("event: error");
        // La preparación terminó: la partida está lista con su turno 0.
        const detail = await getDetail(introSid);
        expect(detail.status).toBe("ready");
        expect(detail.turns.map((t) => t.number)).toEqual([0]);
      } finally {
        styleDelayMs = 0;
      }
    });

    it("crear partida responde de inmediato y la preparación deja el turno 0 listo", async () => {
      const res = await call("POST", "/sessions", { gameId: "advent", playerLanguage: "en" });
      expect(res.statusCode).toBe(201);
      const body = res.json() as { id: string };
      sid = body.id;
      // La respuesta ya no lleva la intro: la preparación corre en segundo plano (D1).
      expect(res.body).not.toContain("intro");
      // Creación + primer turno con Advent real (2.4): la partida pasa a ready con su turno 0.
      let status = "";
      for (let i = 0; i < 400; i++) {
        status = (await getDetail(sid)).status;
        if (status === "ready" || status === "failed") break;
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(status).toBe("ready");
      const detail = await getDetail(sid);
      expect(detail.turns).toHaveLength(1);
      expect(detail.turns[0]?.rawOutput.length ?? 0).toBeGreaterThan(0);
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

    it("editar reejecuta el turno con la salida estilizada y persistida", async () => {
      // fix-edit-turn-parity (D1): la reejecución pasa por el mismo styler que un turno normal.
      const res = await call("POST", `/sessions/${sid}/turns/1/edit`, { input: "south" });
      expect(res.statusCode).toBe(200);
      const turn = res.json().turn as { ok: boolean; styledOutput: string | null };
      expect(turn.ok).toBe(true);
      expect(turn.styledOutput).toBeTruthy();
      const persisted = await conn.db
        .collection("turns")
        .findOne({ playSessionId: sid, number: 1 });
      expect(persisted?.styledOutput).toBeTruthy();
    });

    it("editar con la estilización desactivada entrega la salida en crudo", async () => {
      await call("PATCH", `/sessions/${sid}/settings`, { stylingEnabled: false });
      try {
        const res = await call("POST", `/sessions/${sid}/turns/1/edit`, { input: "south" });
        expect(res.statusCode).toBe(200);
        const turn = res.json().turn as {
          ok: boolean;
          styledOutput: string | null;
          fallbackReason: string | null;
        };
        expect(turn.ok).toBe(true);
        expect(turn.styledOutput).toBeNull();
        expect(turn.fallbackReason).toBeNull();
        const persisted = await conn.db
          .collection("turns")
          .findOne({ playSessionId: sid, number: 1 });
        expect(persisted?.styledOutput).toBeUndefined();
      } finally {
        await call("PATCH", `/sessions/${sid}/settings`, { stylingEnabled: true });
      }
    });

    it("SSE de edición: token, turn y final con la salida estilizada", async () => {
      // "northwest" no se estiliza antes en la suite: la caché no oculta al proveedor y hay token.
      const res = await call("POST", `/sessions/${sid}/turns/1/edit`, {
        input: "northwest",
        stream: true,
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/event-stream");
      expect(res.body).toContain("event: token");
      expect(res.body).toContain("event: turn");
      expect(res.body).toContain("event: final");
      expect(res.body).not.toContain("event: error");
    });

    it("SSE de edición sobre un turno inexistente: evento error con estado 404", async () => {
      // fix-edit-turn-parity (D2): los fallos de la edición streameada llegan como evento error.
      const res = await call("POST", `/sessions/${sid}/turns/99/edit`, {
        input: "south",
        stream: true,
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/event-stream");
      expect(res.body).toContain("event: error");
      expect(res.body).toContain('"status":404');
    });

    it("editar traduce la entrada del jugador al idioma del juego antes de reejecutar", async () => {
      // fix-edit-input-translation (D1): lo reejecutado es el comando traducido, no el texto
      // crudo del jugador. Partida con playerLanguage "es" en un juego "en".
      translateInput = async (input) =>
        input === "sur"
          ? { command: "south", sourceLanguage: "es", confidence: 0.95, ambiguous: false }
          : { command: input, sourceLanguage: "es", confidence: 0.95, ambiguous: false };
      try {
        const created = await call("POST", "/sessions", {
          gameId: "advent",
          playerLanguage: "es",
        });
        expect(created.statusCode).toBe(201);
        const esid = (created.json() as { id: string }).id;
        let status = "";
        for (let i = 0; i < 400; i++) {
          status = (await getDetail(esid)).status;
          if (status === "ready" || status === "failed") break;
          await new Promise((r) => setTimeout(r, 50));
        }
        expect(status).toBe("ready");
        const turn = await call("POST", `/sessions/${esid}/turns`, { input: "north" });
        expect(turn.statusCode).toBe(200);
        const res = await call("POST", `/sessions/${esid}/turns/1/edit`, { input: "sur" });
        expect(res.statusCode).toBe(200);
        expect(res.json().turn).toMatchObject({ ok: true, turnNumber: 1 });
        const persisted = await conn.db
          .collection("turns")
          .findOne({ playSessionId: esid, number: 1 });
        // El comando reejecutado y persistido es la traducción ("south"), no "sur".
        expect(persisted?.command).toBe("south");
        expect(persisted?.input).toBe("south");
        const del = await call("DELETE", `/sessions/${esid}`);
        expect(del.statusCode).toBe(204);
      } finally {
        translateInput = async () => {
          throw new Error("no usado");
        };
      }
    });

    it("borrar la partida termina el proceso y elimina la partida", async () => {
      const res = await call("DELETE", `/sessions/${sid}`);
      expect(res.statusCode).toBe(204);
      expect(await repos.playSessions.findById(sid)).toBeNull();
      expect(userId).toBeTruthy();
    });
  },
);
