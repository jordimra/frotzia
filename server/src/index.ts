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

/** Catálogo de desarrollo (2.2). Se sustituirá por el catálogo persistente (4.2). */
const DEV_CATALOG: readonly DevCatalogEntry[] = [{ gameId: "advent", relativePath: "Advent.z5" }];
const SWEEP_INTERVAL_MS = 60_000;

async function main(): Promise<void> {
  loadDotEnvFile(join(process.cwd(), ".env"));
  const config = loadConfig();

  const mongo = await connectMongo(config.mongo.uri, config.mongo.dbName);
  await ensureIndexes(mongo.db);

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
  const pool = new ProcessPool<DevSession>({
    maxGlobal: config.limits.maxProcessesGlobal,
    maxPerUser: config.limits.maxProcessesPerUser,
    idleTimeoutMs: config.limits.idleTimeoutMs,
  });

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

  registerAuthRoutes(app, {
    repos: createRepositories(mongo.db),
    providers: createOAuthProviders(config),
    admins: config.admins,
    ttlDays: config.session.ttlDays,
    publicOrigin: config.publicOrigin,
  });

  const sweeper = setInterval(() => {
    pool.sweep().catch((err: unknown) => console.error("barrido de procesos fallido", err));
  }, SWEEP_INTERVAL_MS);

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`apagando (${signal})`);
    clearInterval(sweeper);
    await app.close();
    await pool.disposeAll();
    await mongo.close();
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  await app.listen({ port: config.port, host: "0.0.0.0" });
  console.log(`frotzia escuchando en el puerto ${config.port} (${config.env})`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
