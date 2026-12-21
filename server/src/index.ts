import { join } from "node:path";
import { loadConfig, loadDotEnvFile, formatConfigIssues, ConfigError } from "./config.js";
import { findRepoRoot } from "./paths.js";
import { loadCatalog } from "./game/catalog.js";
import { createCatalogRegistry } from "./game/catalog-registry.js";
import { discoverStories } from "./game/discovery.js";
import { createSerialQueue } from "./game/manifest.js";
import { syncCatalogToStore } from "./game/catalog-sync.js";
import { dfrotzArgs, type InterpreterLimits } from "./game/interpreter.js";
import { ProcessPool } from "./game/process-pool.js";
import type { DevCatalogEntry } from "./game/story-catalog.js";
import { buildApp, type DevSession } from "./web/app.js";
import { connectMongo } from "./store/mongo.js";
import { ensureIndexes } from "./store/indexes.js";
import { createRepositories } from "./store/repositories.js";
import { createOAuthProviders } from "./auth/oauth.js";
import { registerAuthRoutes } from "./web/auth-routes.js";
import { registerAdminRoutes } from "./web/admin-routes.js";
import { registerGameRoutes, type GameSlot } from "./web/game-routes.js";
import { registerIfdbRoutes } from "./web/ifdb-routes.js";
import { registerSettingsRoutes } from "./web/settings-routes.js";
import { registerClient } from "./web/static.js";
import { createProviderFor } from "./llm/create-provider.js";
import { DisabledLlmProvider } from "./llm/disabled-provider.js";
import { LlmQuota } from "./llm/quota.js";
import type { LlmProvider } from "./llm/provider.js";
import {
  DEFAULT_LLM_TIMEOUT_MS,
  effectiveSettings,
  type EffectiveSettings,
  type SettingsDefaults,
} from "./settings/index.js";
import { LruCache } from "./style/lru.js";
import type { StyleResult } from "./llm/provider.js";
import { checkDependencies } from "./check.js";
import { startupNotices } from "./startup-notices.js";

const SWEEP_INTERVAL_MS = 60_000;
const STYLE_CACHE_ENTRIES = 500;

async function main(): Promise<void> {
  // El .env se busca en la raíz del repositorio (FROTZIA_ENV_FILE lo puede sustituir), no en cwd.
  loadDotEnvFile(process.env.FROTZIA_ENV_FILE ?? join(findRepoRoot(), ".env"));
  const config = loadConfig();

  // La aplicación se construye primero para que todo el arranque registre por el logger
  // estructurado (add-structured-logging, D5). El catálogo de desarrollo es una referencia
  // estable que se rellena en sitio tras el descubrimiento (mismo patrón que el catálogo vivo
  // de las rutas de juego): buildApp la captura al construirla.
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
  const devCatalog: DevCatalogEntry[] = [];
  const pool = new ProcessPool<DevSession>(poolLimits);
  const app = buildApp({
    nodeEnv: config.env,
    storiesDir: config.games.storiesDir,
    interpreterSpec: (storyPath) => ({
      command: config.games.dfrotzPath,
      args: dfrotzArgs(storyPath),
    }),
    catalog: devCatalog,
    limits,
    pool,
    userId: "dev",
    logger: { level: config.logLevel },
  });

  // Dependencias antes de aceptar nada: dfrotz y el directorio de historias (MongoDB abajo).
  const deps = await checkDependencies(config, { mongo: false });
  if (deps.issues.length > 0) throw new ConfigError(deps.issues);
  for (const w of deps.warnings) app.log.warn(`aviso: ${w}`);

  let mongo: Awaited<ReturnType<typeof connectMongo>>;
  try {
    mongo = await connectMongo(config.mongo.uri, config.mongo.dbName);
  } catch (err) {
    throw new ConfigError([
      {
        variable: "MONGODB_URI",
        problem: err instanceof Error ? err.message : "no se pudo conectar",
        hint: "arranca MongoDB en replica set: `rs.initiate()` (con docker compose lo hace el servicio mongo-init).",
      },
    ]);
  }
  await ensureIndexes(mongo.db);
  const repos = createRepositories(mongo.db);

  // Tras un reinicio ninguna tarea viva completa una preparación: las partidas atrapadas en
  // `creating` pasan a `failed` con `creation_lost` (fix-new-game-startup-and-header-title, D1).
  const stuck = await repos.playSessions.failStuckCreating();
  if (stuck > 0) {
    app.log.warn(`arranque: ${stuck} partida(s) atrapadas en preparación marcadas como fallidas`);
  }

  const discovered = await discoverStories(config.games.storiesDir);
  const loaded = await loadCatalog(config.games.storiesDir, discovered.entries);
  for (const w of discovered.warnings) {
    app.log.warn(`catálogo: ${w}`);
  }
  for (const r of loaded.rejected) {
    app.log.warn(`catálogo: entrada ${r.gameId} excluida (${r.reason})`);
  }
  // El catálogo de desarrollo se rellena en sitio: buildApp ya capturó la referencia.
  devCatalog.push(
    ...discovered.entries.map((e) => ({ gameId: e.gameId, relativePath: e.relativePath })),
  );
  const gamePool = new ProcessPool<GameSlot>(poolLimits);

  // LLM opcional (runtime-config): sin configuración, la traducción y la estilización se desactivan.
  // La configuración efectiva de cada usuario (defaults del despliegue + sus overrides) rige
  // proveedor, cupo y umbrales de sus peticiones (add-runtime-settings-dialog).
  for (const notice of startupNotices(config)) app.log.warn(`aviso: ${notice}`);
  const quota = new LlmQuota({ usage: repos.llmUsage });
  const settingsDefaults: SettingsDefaults = {
    llm: config.llm,
    thresholds: config.thresholds,
    quotas: config.quotas,
  };
  const settingsFor = async (userId: string): Promise<EffectiveSettings> =>
    effectiveSettings(settingsDefaults, await repos.userSettings.get(userId));
  const providerFor = (userId: string, settings: EffectiveSettings): LlmProvider => {
    if (!settings.llm) return new DisabledLlmProvider();
    return createProviderFor(settings.llm, {
      onUsage: (tokens) => {
        if (tokens > 0) void quota.recordTokens(userId, tokens).catch(() => undefined);
      },
    });
  };
  const styleCache = new LruCache<string, StyleResult>(STYLE_CACHE_ENTRIES);

  // Catálogo a MongoDB sin sobrescribir correcciones manuales (4.3).
  const synced = await syncCatalogToStore(repos, loaded.games);
  if (synced.migrated > 0) {
    app.log.warn(`migración: ${synced.migrated} juego(s) devueltos a idioma pendiente`);
  }

  // Registro vivo del catálogo: la importación IFDB lo recarga en caliente (add-ifdb-download, D5).
  const catalogRegistry = createCatalogRegistry({
    storiesDir: config.games.storiesDir,
    repos,
    initial: loaded.games,
    warn: (message) => app.log.warn(message),
  });
  // Escrituras al manifiesto compartidas entre la importación IFDB y la curaduría de
  // descripciones del panel de administración (admin-game-curation).
  const manifestQueue = createSerialQueue();

  const authDeps = {
    repos,
    providers: createOAuthProviders(config),
    admins: config.admins,
    ttlDays: config.session.ttlDays,
    publicOrigin: config.publicOrigin,
  };
  if (config.e2eFakeProviders) {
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
  registerAuthRoutes(app, {
    ...authDeps,
    loginMethods: config.loginMethods,
    devLogin: config.devLogin,
  });
  registerAdminRoutes(app, {
    auth: authDeps,
    llmConfigured: config.llm !== null,
  });
  registerGameRoutes(app, {
    client: mongo.client,
    repos,
    pool: gamePool,
    catalog: catalogRegistry.games,
    dfrotzPath: config.games.dfrotzPath,
    saveTmpDir: config.games.saveTmpDir,
    storiesDir: config.games.storiesDir,
    reloadCatalog: () => catalogRegistry.reload(),
    manifestQueue,
    limits,
    maxInputChars: config.limits.maxInputChars,
    settingsFor,
    translatorFor: (userId, settings) =>
      quota.guard(userId, providerFor(userId, settings), settings.quotas),
    stylingFor: (userId, settings) => ({
      provider: quota.guardStyle(userId, providerFor(userId, settings), settings.quotas),
      timeoutMs: settings.llm?.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS,
      cache: styleCache,
    }),
    auth: authDeps,
  });
  registerSettingsRoutes(app, {
    auth: authDeps,
    defaults: settingsDefaults,
    quota,
  });
  // Búsqueda y descarga de juegos desde IFDB (add-ifdb-download).
  registerIfdbRoutes(app, {
    client: { timeoutMs: config.ifdb.timeoutMs },
    policy: {
      downloadHosts: config.ifdb.downloadHosts,
      maxBytes: config.ifdb.maxBytes,
      timeoutMs: config.ifdb.timeoutMs,
    },
    storiesDir: config.games.storiesDir,
    reloadCatalog: () => catalogRegistry.reload(),
    queue: manifestQueue,
    auth: authDeps,
  });

  const sweeper = setInterval(() => {
    pool.sweep().catch((err: unknown) => app.log.error({ err }, "barrido de procesos fallido"));
    gamePool.sweep().catch((err: unknown) => app.log.error({ err }, "barrido de partidas fallido"));
  }, SWEEP_INTERVAL_MS);

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info(`apagando (${signal})`);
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
  app.log.info(`frotzia escuchando en el puerto ${config.port} (${config.env})`);
  app.log.info(`métodos de inicio de sesión: ${config.loginMethods.join(", ")}`);
}

// Último recurso: puede fallar antes de existir la app (configuración), así que se imprime en
// consola con el formato legible de formatConfigIssues (add-structured-logging).
main().catch((err: unknown) => {
  if (err instanceof ConfigError) {
    console.error(formatConfigIssues(err.details));
  } else {
    console.error(err instanceof Error ? err.message : err);
  }
  process.exit(1);
});
