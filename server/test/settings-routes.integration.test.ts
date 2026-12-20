/**
 * API de ajustes runtime (add-runtime-settings-dialog, 2.1 y 2.2): consulta de valores
 * efectivos, modificación campo a campo con validación y prueba de conexión LLM con fetch falso.
 * La clave de API nunca se expone: solo `hasApiKey`.
 */
import Fastify, { type FastifyInstance } from "fastify";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import { issueSession, SESSION_COOKIE } from "../src/auth/sessions.js";
import { registerSettingsRoutes } from "../src/web/settings-routes.js";
import type { LlmConfig } from "../src/config.js";
import { LlmQuota, type UsageStore } from "../src/llm/quota.js";
import type { SettingsDefaults } from "../src/settings/index.js";

const SETUP_TIMEOUT_MS = 180_000;
const ORIGIN = "http://localhost:3000";

/** LLM del despliegue (variables de entorno): openai con clave. */
const DEPLOY_LLM: LlmConfig = {
  provider: "openai",
  baseUrl: "https://llm.deploy.example/v1",
  model: "deploy-model",
  apiKey: "deploy-key",
  timeoutMs: 15_000,
};

const DEFAULTS: SettingsDefaults = {
  llm: DEPLOY_LLM,
  thresholds: {
    gameLangMinTextChars: 400,
    gameLangConfidence: 0.8,
    inputTranslationConfidence: 0.7,
  },
  quotas: { requestsPerMinute: 60, dailyTokenBudget: 1000 },
};

/** Despliegue sin LLM (servidor arrancado sin LLM_*). */
const NO_LLM_DEFAULTS: SettingsDefaults = { ...DEFAULTS, llm: null };

function memoryUsage(initialTokens = 0): UsageStore & { tokens: number; requests: number } {
  const store = { tokens: initialTokens, requests: 0 };
  return Object.assign(store, {
    async get() {
      return { requests: store.requests, tokens: store.tokens };
    },
    async add(_u: string, _d: string, requests: number, tokens: number) {
      store.requests += requests;
      store.tokens += tokens;
    },
  });
}

/** Respuesta JSON válida de un endpoint compatible con OpenAI para la llamada mínima de prueba. */
function openAiOkFetch(): typeof fetch {
  const content = JSON.stringify({
    command: "ok",
    sourceLanguage: "en",
    confidence: 1,
    ambiguous: false,
    alternatives: [],
  });
  return (async () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content } }], usage: { total_tokens: 5 } }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    )) as unknown as typeof fetch;
}

function ollamaFetch(models: string[]): typeof fetch {
  return (async () =>
    new Response(JSON.stringify({ models: models.map((name) => ({ name })) }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as unknown as typeof fetch;
}

describe("rutas de ajustes (integración)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_settings_test"), "frotzia_settings_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of ["users", "authSessions", "userSettings"]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  async function userWithSession(externalId: string) {
    const user = await repos.users.upsertByIdentity("google", externalId, { uiLanguage: "es" });
    const s = await issueSession(repos, user._id, 30);
    return { id: user._id, cookie: `${SESSION_COOKIE}=${s.token}`, csrf: s.csrfToken };
  }

  function buildApp(
    opts: {
      defaults?: SettingsDefaults;
      fetchImpl?: typeof fetch;
      usage?: UsageStore;
    } = {},
  ): FastifyInstance {
    const app = Fastify({ logger: false });
    registerSettingsRoutes(app, {
      auth: {
        repos,
        providers: {},
        admins: [],
        ttlDays: 30,
        publicOrigin: ORIGIN,
      },
      defaults: opts.defaults ?? DEFAULTS,
      quota: new LlmQuota({ usage: opts.usage ?? memoryUsage() }),
      ...(opts.fetchImpl !== undefined ? { fetchImpl: opts.fetchImpl } : {}),
    });
    return app;
  }

  const get = (app: FastifyInstance, u: { cookie: string }) =>
    app.inject({ method: "GET", url: "/me/settings", headers: { cookie: u.cookie } });
  const patch = (
    app: FastifyInstance,
    u: { cookie: string; csrf: string },
    payload: unknown,
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      method: "PATCH",
      url: "/me/settings",
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
        ...headers,
      },
      payload,
    });
  const testLlm = (
    app: FastifyInstance,
    u: { cookie: string; csrf: string },
    payload: unknown = {},
  ) =>
    app.inject({
      method: "POST",
      url: "/me/settings/llm/test",
      headers: {
        cookie: u.cookie,
        origin: ORIGIN,
        "x-csrf-token": u.csrf,
        "content-type": "application/json",
      },
      payload,
    });

  describe("GET /me/settings", () => {
    it("sin sesión responde 401", async () => {
      const app = buildApp();
      expect((await app.inject({ method: "GET", url: "/me/settings" })).statusCode).toBe(401);
    });

    it("devuelve los valores efectivos del despliegue y hasApiKey, nunca la clave", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      const res = await get(app, u);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        uiLanguage: "es",
        gamesDir: "",
        llm: {
          provider: "openai",
          baseUrl: "https://llm.deploy.example/v1",
          model: "deploy-model",
          timeoutMs: 15_000,
          hasApiKey: true,
        },
        thresholds: {
          gameLangMinTextChars: 400,
          gameLangConfidence: 0.8,
          inputTranslationConfidence: 0.7,
        },
        quotas: { requestsPerMinute: 60, dailyTokenBudget: 1000 },
      });
      expect(res.body).not.toContain("deploy-key");
    });

    it("servidor sin LLM: baseUrl y modelo nulos y sin clave", async () => {
      const app = buildApp({ defaults: NO_LLM_DEFAULTS });
      const u = await userWithSession("a");
      const res = await get(app, u);
      expect(res.json()).toMatchObject({
        llm: { provider: "openai", baseUrl: null, model: null, hasApiKey: false },
      });
    });
  });

  describe("PATCH /me/settings", () => {
    it("sin sesión responde 401 y sin CSRF 403 sin guardar nada", async () => {
      const app = buildApp();
      expect(
        (
          await app.inject({
            method: "PATCH",
            url: "/me/settings",
            payload: { llm: { model: "x" } },
          })
        ).statusCode,
      ).toBe(401);
      const u = await userWithSession("a");
      const noCsrf = await app.inject({
        method: "PATCH",
        url: "/me/settings",
        headers: { cookie: u.cookie, origin: ORIGIN, "content-type": "application/json" },
        payload: { llm: { model: "x" } },
      });
      expect(noCsrf.statusCode).toBe(403);
      expect(await repos.userSettings.get(u.id)).toBeNull();
    });

    it("guarda el override campo a campo y la clave del entorno sigue efectiva (D5)", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      const res = await patch(app, u, { llm: { model: "mi-modelo", timeoutMs: 5000 } });
      expect(res.statusCode).toBe(200);
      expect(res.json().llm).toEqual({
        provider: "openai",
        baseUrl: "https://llm.deploy.example/v1",
        model: "mi-modelo",
        timeoutMs: 5000,
        hasApiKey: true,
      });
      expect(res.body).not.toContain("deploy-key");
      expect(await repos.userSettings.get(u.id)).toMatchObject({
        llm: { model: "mi-modelo", timeoutMs: 5000 },
      });
    });

    it("null elimina el override: vuelve al valor del despliegue y se borra el documento", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      await patch(app, u, { llm: { model: "x" }, quotas: { requestsPerMinute: 5 } });
      const res = await patch(app, u, {
        llm: { model: null },
        quotas: { requestsPerMinute: null },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().llm).toMatchObject({ model: "deploy-model" });
      expect(res.json().quotas).toEqual({ requestsPerMinute: 60, dailyTokenBudget: 1000 });
      expect(await repos.userSettings.get(u.id)).toBeNull();
      expect(await conn.db.collection("userSettings").countDocuments({})).toBe(0);
    });

    it("gamesDir se guarda normalizado, se refleja en la vista y null vuelve a la raíz", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      const guardada = await patch(app, u, { gamesDir: "  clasics/retro/  " });
      expect(guardada.statusCode).toBe(200);
      expect(guardada.json().gamesDir).toBe("clasics/retro");
      expect(await repos.userSettings.get(u.id)).toMatchObject({ gamesDir: "clasics/retro" });
      const consulta = await get(app, u);
      expect(consulta.json().gamesDir).toBe("clasics/retro");

      // Otro usuario sin override ve la raíz: el ajuste no se comparte.
      const otro = await userWithSession("b");
      expect((await get(app, otro)).json().gamesDir).toBe("");

      const borrada = await patch(app, u, { gamesDir: null });
      expect(borrada.statusCode).toBe(200);
      expect(borrada.json().gamesDir).toBe("");
      expect(await repos.userSettings.get(u.id)).toBeNull();
    });

    it("valores inválidos responden 400 invalid_settings sin guardado parcial", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      for (const payload of [
        { llm: { timeoutMs: 0 } },
        { llm: { baseUrl: "ftp://donde" } },
        { llm: { model: "" } },
        { thresholds: { gameLangConfidence: 1.5 } },
        { thresholds: { inputTranslationConfidence: -0.1 } },
        { quotas: { dailyTokenBudget: 0 } },
        { uiLanguage: "xx" },
        { gamesDir: "../otros" },
        { gamesDir: "clasics/.." },
        { gamesDir: "/raiz-absoluta" },
        { gamesDir: "" },
        { gamesDir: "   " },
      ]) {
        const res = await patch(app, u, payload);
        expect(res.statusCode).toBe(400);
        expect(res.json()).toMatchObject({ error: "invalid_settings" });
      }
      expect(await repos.userSettings.get(u.id)).toBeNull();
    });

    it("openai con URL propia y sin clave se acepta: LLM activo sin credenciales (D5: sin clave del despliegue)", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      await patch(app, u, { llm: { model: "guardado" } });
      const res = await patch(app, u, { llm: { baseUrl: "https://propio.example/v1" } });
      expect(res.statusCode).toBe(200);
      expect(res.json().llm).toEqual({
        provider: "openai",
        baseUrl: "https://propio.example/v1",
        model: "guardado",
        timeoutMs: 15_000,
        hasApiKey: false,
      });
      // D5 conservado: la clave del despliegue no viaja al endpoint elegido por el usuario.
      expect(res.body).not.toContain("deploy-key");
    });

    it("openai sin URL efectiva sigue en 400: solo los datos de conexión bloquean", async () => {
      const app = buildApp({ defaults: NO_LLM_DEFAULTS });
      const u = await userWithSession("a");
      const res = await patch(app, u, { llm: { model: "x" } });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: "invalid_settings" });
      expect(await repos.userSettings.get(u.id)).toBeNull();
    });

    it("openai con URL, modelo y clave propios se guarda; la clave no se expone", async () => {
      const app = buildApp({ defaults: NO_LLM_DEFAULTS });
      const u = await userWithSession("a");
      const res = await patch(app, u, {
        llm: {
          baseUrl: "https://llm.example/v1",
          model: "model-x",
          apiKey: "user-key",
          timeoutMs: 8000,
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().llm).toEqual({
        provider: "openai",
        baseUrl: "https://llm.example/v1",
        model: "model-x",
        timeoutMs: 8000,
        hasApiKey: true,
      });
      expect(res.body).not.toContain("user-key");
    });

    it("ollama no necesita clave", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      const res = await patch(app, u, {
        llm: { provider: "ollama", baseUrl: "http://127.0.0.1:11434", model: "gemma4:e2b" },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().llm).toMatchObject({
        provider: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        model: "gemma4:e2b",
        hasApiKey: false,
      });
    });

    it("umbrales y cuotas se guardan y se reflejan en la vista", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      const res = await patch(app, u, {
        thresholds: { inputTranslationConfidence: 0.95 },
        quotas: { requestsPerMinute: 120 },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().thresholds).toMatchObject({ inputTranslationConfidence: 0.95 });
      expect(res.json().quotas).toMatchObject({ requestsPerMinute: 120 });
    });

    it("uiLanguage se actualiza junto con los ajustes", async () => {
      const app = buildApp();
      const u = await userWithSession("a");
      const res = await patch(app, u, { uiLanguage: "de" });
      expect(res.statusCode).toBe(200);
      expect(res.json().uiLanguage).toBe("de");
      expect(await repos.users.findById(u.id)).toMatchObject({ uiLanguage: "de" });
    });

    it("el aislamiento entre usuarios es total", async () => {
      const app = buildApp();
      const a = await userWithSession("a");
      const b = await userWithSession("b");
      await patch(app, a, { llm: { model: "modelo-de-a" } });
      const viewB = await get(app, b);
      expect(viewB.json().llm).toMatchObject({ model: "deploy-model" });
      const viewA = await get(app, a);
      expect(viewA.json().llm).toMatchObject({ model: "modelo-de-a" });
    });

    it("los ajustes persisten tras recrear el app", async () => {
      const u = await userWithSession("a");
      const app1 = buildApp();
      await patch(app1, u, { llm: { model: "persistente" }, quotas: { dailyTokenBudget: 7 } });
      const app2 = buildApp();
      const view = await get(app2, u);
      expect(view.json().llm).toMatchObject({ model: "persistente" });
      expect(view.json().quotas).toMatchObject({ dailyTokenBudget: 7 });
    });
  });

  describe("POST /me/settings/llm/test", () => {
    it("sin sesión responde 401", async () => {
      const app = buildApp({ fetchImpl: openAiOkFetch() });
      expect(
        (await app.inject({ method: "POST", url: "/me/settings/llm/test", payload: {} }))
          .statusCode,
      ).toBe(401);
    });

    it("ollama con el modelo disponible: ok y sin consumir cuota", async () => {
      const usage = memoryUsage();
      const app = buildApp({ fetchImpl: ollamaFetch(["gemma4:e2b"]), usage });
      const u = await userWithSession("a");
      await repos.userSettings.set(u.id, {
        llm: { provider: "ollama", baseUrl: "http://ollama.example", model: "gemma4:e2b" },
      });
      const res = await testLlm(app, u);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true });
      expect(usage.requests).toBe(0);
    });

    it("ollama con modelo ausente: invalid_response", async () => {
      const app = buildApp({ fetchImpl: ollamaFetch(["otro-modelo"]) });
      const u = await userWithSession("a");
      await repos.userSettings.set(u.id, {
        llm: { provider: "ollama", baseUrl: "http://ollama.example", model: "gemma4:e2b" },
      });
      const res = await testLlm(app, u);
      expect(res.json()).toEqual({ ok: false, reason: "invalid_response" });
    });

    it("ollama inaccesible: unreachable", async () => {
      const app = buildApp({
        fetchImpl: (async () => {
          throw new TypeError("fetch failed");
        }) as unknown as typeof fetch,
      });
      const u = await userWithSession("a");
      await repos.userSettings.set(u.id, {
        llm: { provider: "ollama", baseUrl: "http://ollama.example", model: "gemma4:e2b" },
      });
      const res = await testLlm(app, u);
      expect(res.json()).toEqual({ ok: false, reason: "unreachable" });
    });

    it("los candidatos del cuerpo se fusionan sobre la config guardada", async () => {
      const app = buildApp({ fetchImpl: ollamaFetch(["gemma4:e2b"]) });
      const u = await userWithSession("a");
      await repos.userSettings.set(u.id, {
        llm: { provider: "ollama", baseUrl: "http://ollama.example", model: "gemma4:e2b" },
      });
      // Modelo distinto al guardado: la sonda busca el candidato y no lo encuentra.
      const res = await testLlm(app, u, { llm: { model: "otro" } });
      expect(res.json()).toEqual({ ok: false, reason: "invalid_response" });
    });

    it("openai compatible: llamada mínima correcta consume cuota y registra tokens", async () => {
      const usage = memoryUsage();
      const app = buildApp({ fetchImpl: openAiOkFetch(), usage });
      const u = await userWithSession("a");
      const res = await testLlm(app, u);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true });
      expect(usage.requests).toBe(1);
      expect(usage.tokens).toBe(5);
    });

    it("openai compatible: fallo de red es unreachable", async () => {
      const app = buildApp({
        fetchImpl: (async () => {
          throw new TypeError("fetch failed");
        }) as unknown as typeof fetch,
      });
      const u = await userWithSession("a");
      const res = await testLlm(app, u);
      expect(res.json()).toEqual({ ok: false, reason: "unreachable" });
    });

    it("openai compatible: timeout es timeout", async () => {
      const app = buildApp({
        fetchImpl: (async () => {
          const err = new Error("signal timed out");
          err.name = "TimeoutError";
          throw err;
        }) as unknown as typeof fetch,
      });
      const u = await userWithSession("a");
      const res = await testLlm(app, u);
      expect(res.json()).toEqual({ ok: false, reason: "timeout" });
    });

    it("openai compatible: respuesta fuera de esquema es invalid_response", async () => {
      const app = buildApp({
        fetchImpl: (async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: "no-es-json" } }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })) as unknown as typeof fetch,
      });
      const u = await userWithSession("a");
      const res = await testLlm(app, u);
      expect(res.json()).toEqual({ ok: false, reason: "invalid_response" });
    });

    it("openai compatible: 2xx con cuerpo no JSON es invalid_response", async () => {
      const app = buildApp({
        fetchImpl: (async () =>
          new Response("<html>gateway</html>", {
            status: 200,
            headers: { "content-type": "text/html" },
          })) as unknown as typeof fetch,
      });
      const u = await userWithSession("a");
      const res = await testLlm(app, u);
      expect(res.json()).toEqual({ ok: false, reason: "invalid_response" });
    });

    it("openai compatible: proveedor 404 es http_error con status", async () => {
      const app = buildApp({
        fetchImpl: (async () =>
          new Response(JSON.stringify({ error: { message: "model not found" } }), {
            status: 404,
            headers: { "content-type": "application/json" },
          })) as unknown as typeof fetch,
      });
      const u = await userWithSession("a");
      const res = await testLlm(app, u);
      expect(res.json()).toEqual({ ok: false, reason: "http_error", status: 404 });
    });

    it("cupo agotado responde 429 llm_limited", async () => {
      const app = buildApp({ fetchImpl: openAiOkFetch(), usage: memoryUsage(1000) });
      const u = await userWithSession("a");
      const res = await testLlm(app, u);
      expect(res.statusCode).toBe(429);
      expect(res.json()).toMatchObject({ error: "llm_limited", limit: "budget_exhausted" });
    });

    it("servidor sin LLM y usuario sin overrides: not_configured sin llamar al proveedor", async () => {
      let providerCalled = false;
      const app = buildApp({
        defaults: NO_LLM_DEFAULTS,
        fetchImpl: (async () => {
          providerCalled = true;
          return openAiOkFetch()();
        }) as unknown as typeof fetch,
      });
      const u = await userWithSession("a");
      const res = await testLlm(app, u);
      expect(res.json()).toEqual({ ok: false, reason: "not_configured" });
      expect(providerCalled).toBe(false);
    });
  });
});
