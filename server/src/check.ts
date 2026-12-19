import { promises as fs, constants as fsConstants } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";
import { assertReplicaSet } from "./store/mongo.js";
import { discoverStories } from "./game/discovery.js";
import { loadCatalog } from "./game/catalog.js";
import {
  ConfigError,
  formatConfigIssues,
  loadConfig,
  loadDotEnvFile,
  type AppConfig,
  type ConfigIssue,
} from "./config.js";
import { findRepoRoot } from "./paths.js";
import { probeOllama } from "./llm/ollama-probe.js";

export interface DependencyReport {
  readonly issues: readonly ConfigIssue[];
  /** Avisos no fatales (p. ej. directorio sin historias). */
  readonly warnings: readonly string[];
  /** Historias válidas encontradas. */
  readonly storyCount: number;
}

/**
 * Comprueba las dependencias externas antes de aceptar conexiones (runtime-config, D8): dfrotz
 * ejecutable, directorio de historias legible y MongoDB como replica set. Nunca lanza: devuelve
 * incidencias con variable, problema y pista de corrección.
 */
export async function checkDependencies(
  config: AppConfig,
  opts: { mongo?: boolean } = {},
): Promise<DependencyReport> {
  const issues: ConfigIssue[] = [];
  const warnings: string[] = [];
  let storyCount = 0;

  try {
    await fs.access(config.games.dfrotzPath, fsConstants.X_OK);
  } catch {
    issues.push({
      variable: "DFROTZ_PATH",
      problem: `no se encuentra un ejecutable en ${config.games.dfrotzPath}`,
      hint: "instala dfrotz o usa la imagen Docker, que ya lo incluye en /usr/local/bin/dfrotz.",
    });
  }

  try {
    await fs.access(config.games.storiesDir, fsConstants.R_OK);
    const discovered = await discoverStories(config.games.storiesDir);
    warnings.push(...discovered.warnings);
    const loaded = await loadCatalog(config.games.storiesDir, discovered.entries);
    storyCount = loaded.games.length;
    if (storyCount === 0) {
      warnings.push(
        `no hay historias válidas en ${config.games.storiesDir}; ejecuta \`npm run fixtures\` o copia ficheros .z1 a .z8`,
      );
    }
  } catch {
    issues.push({
      variable: "STORIES_DIR",
      problem: `el directorio ${config.games.storiesDir} no existe o no se puede leer`,
      hint: "crea la carpeta y copia en ella las historias, o apunta STORIES_DIR a una existente.",
    });
  }

  if (opts.mongo !== false) {
    const client = new MongoClient(config.mongo.uri, { serverSelectionTimeoutMS: 5000 });
    try {
      await client.connect();
      await assertReplicaSet(client);
    } catch (err) {
      issues.push({
        variable: "MONGODB_URI",
        problem: err instanceof Error ? err.message : "no se pudo conectar",
        hint: "arranca MongoDB en replica set: `rs.initiate()` (con docker compose lo hace el servicio mongo-init).",
      });
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  // LLM con Ollama (llm-provider): aviso, nunca incidencia; no impide arrancar.
  if (config.llm?.provider === "ollama") {
    const status = await probeOllama({ baseUrl: config.llm.baseUrl, model: config.llm.model });
    if (status === "unreachable") {
      warnings.push(
        "LLM (Ollama) no responde: la traducción y la estilización fallarán hasta que el servidor esté disponible; las salidas se entregarán en crudo (RAW).",
      );
    } else if (status === "model_missing") {
      warnings.push(
        `LLM (Ollama): el modelo ${config.llm.model} no está descargado; ejecuta \`ollama pull ${config.llm.model}\` en el servidor de Ollama.`,
      );
    }
  }

  return { issues, warnings, storyCount };
}

/** Resumen de la configuración para `npm run check`. No imprime secretos ni URLs. */
export function summarize(config: AppConfig, storyCount: number): string {
  const lines = [
    `entorno: ${config.env}`,
    `métodos de inicio de sesión: ${config.loginMethods.length > 0 ? config.loginMethods.join(", ") : "ninguno"}`,
    config.llm
      ? `LLM: activo (modelo ${config.llm.model})`
      : "LLM: no configurado (entrada sin traducir y salida en crudo con aviso)",
    `historias válidas: ${storyCount}`,
  ];
  return lines.join("\n");
}

async function cli(): Promise<number> {
  loadDotEnvFile(process.env.FROTZIA_ENV_FILE ?? join(findRepoRoot(), ".env"));
  let config: AppConfig;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(formatConfigIssues(err.details));
      return 1;
    }
    throw err;
  }
  const report = await checkDependencies(config);
  console.log(summarize(config, report.storyCount));
  for (const w of report.warnings) console.warn(`aviso: ${w}`);
  if (report.issues.length > 0) {
    console.error(formatConfigIssues(report.issues));
    return 1;
  }
  console.log("configuración correcta");
  return 0;
}

// Solo como punto de entrada directo (npm run check); importar el módulo no ejecuta nada.
const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  cli().then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
