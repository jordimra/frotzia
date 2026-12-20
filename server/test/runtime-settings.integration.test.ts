/**
 * Cableado de la configuración efectiva del usuario en el turno
 * (add-runtime-settings-dialog, 3.1–3.3): umbrales y cuotas efectivos, proveedor elegido por
 * override (ollama propio en servidor openai) y comportamiento runtime-config en un servidor
 * arrancado sin LLM. No hay intérprete real: cuando una traducción se envía, el turno llega a
 * la rehidratación y falla al no haber save que restaurar (404), lo que basta para distinguir
 * "se tradujo y se envió" de "desambiguación".
 *
 * La detección de gameLanguage con umbrales del usuario se cubre en dos piezas: el mapeo
 * efectivo (languageThresholdsOf, test unitario abajo) y el comportamiento de observeGameOutput
 * con umbrales explícitos (language-observer.integration.test.ts).
 */
import Fastify, { type FastifyInstance } from "fastify";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import { parseZHeader } from "../src/game/zheader.js";
import { ProcessPool } from "../src/game/process-pool.js";
import { registerGameRoutes, languageThresholdsOf, type GameSlot } from "../src/web/game-routes.js";
import { issueSession, SESSION_COOKIE } from "../src/auth/sessions.js";
import { LlmQuota, type UsageStore } from "../src/llm/quota.js";
import { createProviderFor } from "../src/llm/create-provider.js";
import { DisabledLlmProvider, LlmUnavailableError } from "../src/llm/disabled-provider.js";
import type { LlmProvider, StyleResult } from "../src/llm/provider.js";
import { LruCache } from "../src/style/lru.js";
import type { LlmConfig } from "../src/config.js";
import {
  DEFAULT_LLM_TIMEOUT_MS,
  effectiveSettings,
  type EffectiveSettings,
  type SettingsDefaults,
} from "../src/settings/index.js";
import type { CatalogGame } from "../src/game/catalog.js";

const SETUP_TIMEOUT_MS = 180_000;
const ORIGIN = "http://localhost:3000";
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");

/** LLM del despliegue: openai (servidor "openai" para el test de override a ollama). */
const DEPLOY_LLM: LlmConfig = {
  provider: "openai",
  baseUrl: "https://llm.deploy.example/v1",
  model: "deploy-model",
  apiKey: "deploy-key",
  timeoutMs: 15_000,
};

const THRESHOLDS = {
  gameLangMinTextChars: 400,
  gameLangConfidence: 0.8,
  inputTranslationConfidence: 0.7,
};

const DEFAULTS: SettingsDefaults = {
  llm: DEPLOY_LLM,
  thresholds: THRESHOLDS,
  quotas: { requestsPerMinute: 60, dailyTokenBudget: 1000 },
};

/** Servidor arrancado sin LLM_* (runtime-config): defaults.llm null. */
const NO_LLM_DEFAULTS: SettingsDefaults = { ...DEFAULTS, llm: null };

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

/** Traducción ambigua: cualquier umbral de confianza la deriva a desambiguación. */
const AMBIGUOUS_CONTENT = JSON.stringify({
  command: "open mailbox",
  sourceLanguage: "es",
  confidence: 0.9,
  ambiguous: true,
  alternatives: [
    { command: "open box", display: "abrir la caja" },
    { command: "open latch", display: "abrir el pestillo" },
  ],
});

/** Traducción no ambigua con confianza 0.9: pasa el umbral por defecto (0.7) pero no 0.95. */
const CONFIDENT_CONTENT = JSON.stringify({
  command: "open mailbox",
  sourceLanguage: "es",
  confidence: 0.9,
  ambiguous: false,
  alternatives: [
    { command: "open box", display: "abrir la caja" },
    { command: "open latch", display: "abrir el pestillo" },
  ],
});

/** Fetch que responde según el proveedor: ollama nativo o openai-compatible. */
function recordingFetch(urls: string[], content = AMBIGUOUS_CONTENT): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    const body = url.includes("ollama")
      ? { message: { content } }
      : { choices: [{ message: { content } }], usage: { total_tokens: 7 } };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
}

describe("languageThresholdsOf (mapeo de umbrales de detección)", () => {
  it("traduce los umbrales efectivos a DetectionThresholds", () => {
    const settings = effectiveSettings(DEFAULTS, {
      thresholds: { gameLangMinTextChars: 900, gameLangConfidence: 0.9 },
    });
    expect(languageThresholdsOf(settings)).toEqual({ minTextChars: 900, confidence: 0.9 });
  });

  it("sin overrides usa los umbrales por defecto del despliegue", () => {
    expect(languageThresholdsOf(effectiveSettings(DEFAULTS, null))).toEqual({
      minTextChars: 400,
      confidence: 0.8,
    });
  });
});

describe("configuración efectiva por usuario (integración)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;
  let catalog: CatalogGame[];
  let saveTmpDir: string;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_runtime_test"), "frotzia_runtime_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
    saveTmpDir = await mkdtemp(join(tmpdir(), "frotzia-runtime-"));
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
    for (const name of [
      "users",
      "authSessions",
      "playSessions",
      "turns",
      "saves",
      "userSettings",
    ]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    await rm(saveTmpDir, { recursive: true, force: true });
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  async function userWithSession(externalId: string) {
    const user = await repos.users.upsertByIdentity("google", externalId, { uiLanguage: "es" });
    const s = await issueSession(repos, user._id, 30);
    return { id: user._id, cookie: `${SESSION_COOKIE}=${s.token}`, csrf: s.csrfToken };
  }

  /** Cableado idéntico al de index.ts: settingsFor/proveedor/cupo a partir de la configuración efectiva. */
  function buildWiring(opts: {
    defaults: SettingsDefaults;
    fetchImpl?: typeof fetch;
    usage?: UsageStore;
  }) {
    const quota = new LlmQuota({ usage: opts.usage ?? memoryUsage() });
    const settingsFor = async (userId: string): Promise<EffectiveSettings> =>
      effectiveSettings(opts.defaults, await repos.userSettings.get(userId));
    const providerFor = (userId: string, settings: EffectiveSettings): LlmProvider => {
      if (!settings.llm) return new DisabledLlmProvider();
      return createProviderFor(settings.llm, {
        onUsage: (tokens) => {
          if (tokens > 0) void quota.recordTokens(userId, tokens).catch(() => undefined);
        },
        ...(opts.fetchImpl !== undefined ? { fetchImpl: opts.fetchImpl } : {}),
      });
    };
    return {
      settingsFor,
      translatorFor: (userId: string, settings: EffectiveSettings) =>
        quota.guard(userId, providerFor(userId, settings), settings.quotas),
      stylingFor: (userId: string, settings: EffectiveSettings) => ({
        provider: quota.guardStyle(userId, providerFor(userId, settings), settings.quotas),
        timeoutMs: settings.llm?.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS,
        cache: new LruCache<string, StyleResult>(10),
      }),
    };
  }

  function buildApp(wiring: ReturnType<typeof buildWiring>): FastifyInstance {
    const app = Fastify({ logger: false });
    registerGameRoutes(app, {
      client: conn.client,
      repos,
      pool: new ProcessPool<GameSlot>({ maxGlobal: 5, maxPerUser: 2, idleTimeoutMs: 60_000 }),
      catalogFor: async () => catalog,
      dfrotzPath: "/nonexistent/dfrotz",
      saveTmpDir,
      limits: { turnTimeoutMs: 2000, turnQuiescenceMs: 300, maxOutputChars: 20_000 },
      maxInputChars: 300,
      settingsFor: wiring.settingsFor,
      translatorFor: wiring.translatorFor,
      stylingFor: wiring.stylingFor,
      auth: {
        repos,
        providers: {},
        admins: [],
        ttlDays: 30,
        publicOrigin: ORIGIN,
      },
    });
    return app;
  }

  async function seedTurnSession(userId: string, playerLanguage = "es"): Promise<string> {
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId,
      gameId: "advent",
      playerLanguage,
      stylingEnabled: false,
      activeTurn: -1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });
    return id;
  }

  const postTurn = (
    app: FastifyInstance,
    u: { cookie: string; csrf: string },
    sessionId: string,
    input: string,
  ) =>
    app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/turns`,
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
      },
      payload: { input },
    });

  it("umbral de traducción elevado pide desambiguación y el usuario sin overrides usa el default", async () => {
    const urls: string[] = [];
    const wiring = buildWiring({
      defaults: DEFAULTS,
      fetchImpl: recordingFetch(urls, CONFIDENT_CONTENT),
    });
    const app = buildApp(wiring);
    const a = await userWithSession("a");
    const b = await userWithSession("b");
    // A sube el umbral de traducción a 0.95: una confianza de 0.9 ya no se envía.
    await repos.userSettings.set(a.id, { thresholds: { inputTranslationConfidence: 0.95 } });

    const resA = await postTurn(app, a, await seedTurnSession(a.id), "abre el buzón");
    expect(resA.statusCode).toBe(200);
    expect(resA.json()).toMatchObject({ kind: "clarify" });

    // B (sin overrides) usa el umbral por defecto del despliegue (0.7): la traducción pasa y el
    // turno progresa hasta la rehidratación, que falla al no haber save que restaurar (404).
    const resB = await postTurn(app, b, await seedTurnSession(b.id), "abre el buzón");
    expect(resB.statusCode).toBe(404);
    expect(resB.json()).not.toMatchObject({ kind: "clarify" });
  });

  it("las cuotas efectivas se aplican por usuario: presupuesto propio agotado responde 429", async () => {
    const urls: string[] = [];
    const wiring = buildWiring({ defaults: DEFAULTS, fetchImpl: recordingFetch(urls) });
    const app = buildApp(wiring);
    const a = await userWithSession("a");
    const b = await userWithSession("b");
    // A define dailyTokenBudget 0 en sus ajustes: cualquier petición choca con el límite.
    await repos.userSettings.set(a.id, { quotas: { dailyTokenBudget: 0 } });

    const resA = await postTurn(app, a, await seedTurnSession(a.id), "abre el buzón");
    expect(resA.statusCode).toBe(429);
    expect(resA.json()).toMatchObject({ error: "llm_limited", limit: "budget_exhausted" });
    // Nada salió hacia el LLM con el cupo de A agotado.
    expect(urls).toHaveLength(0);

    // B conserva el presupuesto del despliegue y traduce con normalidad.
    const resB = await postTurn(app, b, await seedTurnSession(b.id), "abre el buzón");
    expect(resB.statusCode).toBe(200);
    expect(urls).toHaveLength(1);
  });

  it("proveedor elegido por override: ollama propio en servidor openai", async () => {
    const urls: string[] = [];
    const wiring = buildWiring({ defaults: DEFAULTS, fetchImpl: recordingFetch(urls) });
    const app = buildApp(wiring);
    const a = await userWithSession("a");
    const b = await userWithSession("b");
    await repos.userSettings.set(a.id, {
      llm: { provider: "ollama", baseUrl: "http://ollama.local", model: "gemma4:e2b" },
    });

    const resA = await postTurn(app, a, await seedTurnSession(a.id), "abre el buzón");
    expect(resA.statusCode).toBe(200);
    expect(resA.json()).toMatchObject({ kind: "clarify" });
    // A habló con SU ollama, no con el endpoint openai del despliegue.
    expect(urls).toEqual(["http://ollama.local/api/chat"]);

    // B (sin overrides) usa el openai del despliegue.
    urls.length = 0;
    const resB = await postTurn(app, b, await seedTurnSession(b.id), "abre el buzón");
    expect(resB.statusCode).toBe(200);
    expect(urls).toEqual(["https://llm.deploy.example/v1/chat/completions"]);
  });

  it("servidor sin LLM: usuario con configuración completa traduce y estiliza; los demás, LLM inactivo", async () => {
    const wiring = buildWiring({
      defaults: NO_LLM_DEFAULTS,
      fetchImpl: recordingFetch([]),
    });
    const app = buildApp(wiring);
    const a = await userWithSession("a");
    const b = await userWithSession("b");
    // A guarda una configuración openai completa en un servidor arrancado sin LLM_*.
    await repos.userSettings.set(a.id, {
      llm: {
        baseUrl: "https://llm.example/v1",
        model: "model-x",
        apiKey: "user-key",
        timeoutMs: 8000,
      },
    });

    const resA = await postTurn(app, a, await seedTurnSession(a.id), "abre el buzón");
    expect(resA.statusCode).toBe(200);
    expect(resA.json()).toMatchObject({ kind: "clarify" });

    // B sin overrides: sin LLM efectivo la entrada se envía sin traducir (LLM inactivo) y el
    // turno progresa hasta la rehidratación, que falla al no haber save que restaurar (404).
    const resB = await postTurn(app, b, await seedTurnSession(b.id), "abre el buzón");
    expect(resB.statusCode).toBe(404);
    expect(resB.json()).not.toMatchObject({ kind: "clarify" });

    // La estilización sigue la misma regla: A estila con su configuración (su timeout);
    // B recibe el proveedor desactivado (LlmUnavailableError → RAW con aviso en el orquestador).
    const settingsA = await wiring.settingsFor(a.id);
    const settingsB = await wiring.settingsFor(b.id);
    const stylingA = wiring.stylingFor(a.id, settingsA);
    expect(settingsA.llm).not.toBeNull();
    expect(stylingA.timeoutMs).toBe(8000);
    expect(settingsB.llm).toBeNull();
    const stylingB = wiring.stylingFor(b.id, settingsB);
    expect(stylingB.timeoutMs).toBe(DEFAULT_LLM_TIMEOUT_MS);
    await expect(
      stylingB.provider.styleTurn("crudo", { uiLanguage: "es", gameLanguage: "en", glossary: [] }),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
  });
});
