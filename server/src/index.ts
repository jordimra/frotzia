import { join } from "node:path";
import { loadConfig, loadDotEnvFile } from "./config.js";
import { loadCatalog } from "./game/catalog.js";
import { dfrotzArgs, type InterpreterLimits } from "./game/interpreter.js";
import { ProcessPool } from "./game/process-pool.js";
import type { DevCatalogEntry } from "./game/story-catalog.js";
import { buildApp, type DevSession } from "./web/app.js";
import { connectMongo } from "./store/mongo.js";
import { ensureIndexes } from "./store/indexes.js";
import { createRepositories } from "./store/repositories.js";
import { createOAuthProviders } from "./auth/oauth.js";
import { registerAuthRoutes } from "./web/auth-routes.js";
import { registerGameRoutes, type GameSlot } from "./web/game-routes.js";
import { registerClient } from "./web/static.js";
import { createOpenAiCompatibleProvider } from "./llm/openai-compatible.js";
import { LlmQuota } from "./llm/quota.js";
import { LruCache } from "./style/lru.js";
import type { StyleResult } from "./llm/provider.js";

/** Catálogo de desarrollo (2.2). Se sustituirá por el catálogo persistente (4.2). */
const DEV_CATALOG: readonly DevCatalogEntry[] = [{ gameId: "advent", relativePath: "Advent.z5" }];
const SWEEP_INTERVAL_MS = 60_000;
const STYLE_CACHE_ENTRIES = 500;

async function main(): Promise<void> {
  loadDotEnvFile(join(process.cwd(), ".env"));
  const config = loadConfig();

  const mongo = await connectMongo(config.mongo.uri, config.mongo.dbName);
  await ensureIndexes(mongo.db);
  const repos = createRepositories(mongo.db);

  const loaded = await loadCatalog(
    config.games.storiesDir,
    DEV_CATALOG.map((e) => ({ ...e, title: e.gameId })),
  );
  for (const r of loaded.rejected) {
    console.warn(`catálogo: entrada ${r.gameId} excluida (${r.reason})`);
  }

  const limits: InterpreterLimits = {
    turnTimeoutMs: config.limits.turnTimeoutMs,
    turnQuiescenceMs: config.limits.turnQuiescenceMs,
    maxOutputChars: config.limits.maxOutputChars,
  };
  const poolLimits = {
    maxGlobal: config.limits.maxProcessesGlobal,
    maxPerUser: config.limits.maxProcessesPerUser,
    idleTimeoutMs: config.limits.idleTimeoutMs,
  };
  const pool = new ProcessPool<DevSession>(poolLimits);
  const gamePool = new ProcessPool<GameSlot>(poolLimits);

  // LLM: cupo por usuario (requests y tokens reales vía onUsage) y estilización con caché compartida.
  const quota = new LlmQuota({
    requestsPerMinute: config.llm.requestsPerMinute,
    dailyTokenBudget: config.llm.dailyTokenBudget,
    usage: repos.llmUsage,
  });
  const llmFor = (userId: string) =>
    createOpenAiCompatibleProvider({
      baseUrl: config.llm.baseUrl,
      apiKey: config.llm.apiKey,
      model: config.llm.model,
      timeoutMs: config.llm.timeoutMs,
      onUsage: (tokens) => {
        if (tokens > 0) void quota.recordTokens(userId, tokens).catch(() => undefined);
      },
    });
  const styleCache = new LruCache<string, StyleResult>(STYLE_CACHE_ENTRIES);

  const app = buildApp({
    nodeEnv: config.env,
    storiesDir: config.games.storiesDir,
    interpreterSpec: (storyPath) => ({
      command: config.games.dfrotzPath,
      args: dfrotzArgs(storyPath),
    }),
    catalog: DEV_CATALOG,
    limits,
    pool,
    userId: "dev",
  });

  // Juego de desarrollo con idioma fijado a mano (source manual, confirmado) hasta el catálogo persistente.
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

  const authDeps = {
    repos,
    providers: createOAuthProviders(config),
    admins: config.admins,
    ttlDays: config.session.ttlDays,
    publicOrigin: config.publicOrigin,
  };
  if (config.e2eFakeProviders) {
    console.warn("AVISO: E2E_FAKE_PROVIDERS activo: OAuth simulado (no usar en producción)");
    app.get("/e2e/oauth/authorize", async (req, reply) => {
      const q = req.query as { provider?: string; state?: string };
      if (q.provider !== "google" && q.provider !== "github")
        return reply.code(404).send({ error: "unknown_provider" });
      const state = encodeURIComponent(q.state ?? "");
      return reply.redirect(
        `/auth/${q.provider}/callback?code=${encodeURIComponent("e2e:e2e-user")}&state=${state}`,
      );
    });
  }
  registerAuthRoutes(app, authDeps);
  registerGameRoutes(app, {
    client: mongo.client,
    repos,
    pool: gamePool,
    catalog: loaded.games,
    dfrotzPath: config.games.dfrotzPath,
    saveTmpDir: config.games.saveTmpDir,
    limits,
    maxInputChars: config.limits.maxInputChars,
    confidenceThreshold: config.thresholds.inputTranslationConfidence,
    translatorFor: (userId) => quota.guard(userId, llmFor(userId)),
    stylingFor: (userId) => ({
      provider: quota.guardStyle(userId, llmFor(userId)),
      timeoutMs: config.llm.timeoutMs,
      cache: styleCache,
    }),
    auth: authDeps,
  });

  const sweeper = setInterval(() => {
    pool.sweep().catch((err: unknown) => console.error("barrido de procesos fallido", err));
    gamePool.sweep().catch((err: unknown) => console.error("barrido de partidas fallido", err));
  }, SWEEP_INTERVAL_MS);

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`apagando (${signal})`);
    clearInterval(sweeper);
    await app.close();
    await pool.disposeAll();
    await gamePool.disposeAll();
    await mongo.close();
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  if (config.games.clientDist) await registerClient(app, config.games.clientDist);

  await app.listen({ port: config.port, host: "0.0.0.0" });
  console.log(`frotzia escuchando en el puerto ${config.port} (${config.env})`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
