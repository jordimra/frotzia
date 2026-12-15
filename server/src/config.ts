import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { tmpdir } from "node:os";
import { z } from "zod";

export class ConfigError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Configuración inválida:\n- ${issues.join("\n- ")}`);
    this.name = "ConfigError";
    this.issues = issues;
  }
}

const positiveInt = z.coerce.number().int().positive();
const unitInterval = z.coerce.number().min(0).max(1);
const absolutePath = z
  .string()
  .min(1)
  .refine((p) => isAbsolute(p), {
    message: "debe ser una ruta absoluta",
  });
const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//.test(u), {
    message: "debe usar http o https",
  });

const adminIdentity = z
  .string()
  .regex(/^(google|github):[^:,\s]+$/, "formato esperado provider:externalId");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_ORIGIN: httpUrl,

  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().min(1).default("frotzia"),

  STORIES_DIR: absolutePath,
  DFROTZ_PATH: absolutePath,
  /** Directorio con el cliente compilado (client/dist). Si se omite, el servidor no sirve el cliente. */
  CLIENT_DIST: absolutePath.optional(),
  /** Solo pruebas E2E: OAuth simulado. Rechazado con NODE_ENV=production. */
  E2E_FAKE_PROVIDERS: z.enum(["true", "false"]).default("false"),
  SAVE_TMP_DIR: absolutePath.default(join(tmpdir(), "frotzia-saves")),

  OAUTH_GOOGLE_CLIENT_ID: z.string().min(1),
  OAUTH_GOOGLE_CLIENT_SECRET: z.string().min(1),
  OAUTH_GITHUB_CLIENT_ID: z.string().min(1),
  OAUTH_GITHUB_CLIENT_SECRET: z.string().min(1),
  SESSION_TTL_DAYS: positiveInt.default(30),
  ADMIN_IDENTITIES: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    )
    .pipe(z.array(adminIdentity)),

  LLM_BASE_URL: httpUrl,
  LLM_MODEL: z.string().min(1),
  LLM_API_KEY: z.string().min(1),
  LLM_TIMEOUT_MS: positiveInt.default(15_000),
  LLM_REQUESTS_PER_MINUTE: positiveInt.default(20),
  LLM_DAILY_TOKEN_BUDGET: positiveInt.default(1_000_000),

  GAME_LANG_MIN_TEXT_CHARS: positiveInt.default(400),
  GAME_LANG_CONFIDENCE: unitInterval.default(0.8),
  INPUT_TRANSLATION_CONFIDENCE: unitInterval.default(0.7),

  MAX_INPUT_CHARS: positiveInt.default(300),
  MAX_OUTPUT_CHARS: positiveInt.default(20_000),
  TURN_TIMEOUT_MS: positiveInt.default(10_000),
  TURN_QUIESCENCE_MS: positiveInt.default(300),
  IDLE_TIMEOUT_MS: positiveInt.default(15 * 60_000),
  MAX_PROCESSES_GLOBAL: positiveInt.default(20),
  MAX_PROCESSES_PER_USER: positiveInt.default(2),
});

export interface AdminIdentity {
  readonly provider: "google" | "github";
  readonly externalId: string;
}

export interface AppConfig {
  readonly env: "development" | "production" | "test";
  readonly port: number;
  readonly publicOrigin: string;
  readonly mongo: { readonly uri: string; readonly dbName: string };
  readonly games: {
    readonly storiesDir: string;
    readonly dfrotzPath: string;
    readonly saveTmpDir: string;
    readonly clientDist: string | undefined;
  };
  readonly e2eFakeProviders: boolean;
  readonly oauth: {
    readonly google: { readonly clientId: string; readonly clientSecret: string };
    readonly github: { readonly clientId: string; readonly clientSecret: string };
  };
  readonly session: { readonly ttlDays: number };
  readonly admins: readonly AdminIdentity[];
  readonly llm: {
    readonly baseUrl: string;
    readonly model: string;
    readonly apiKey: string;
    readonly timeoutMs: number;
    readonly requestsPerMinute: number;
    readonly dailyTokenBudget: number;
  };
  readonly thresholds: {
    readonly gameLangMinTextChars: number;
    readonly gameLangConfidence: number;
    readonly inputTranslationConfidence: number;
  };
  readonly limits: {
    readonly maxInputChars: number;
    readonly maxOutputChars: number;
    readonly turnTimeoutMs: number;
    readonly turnQuiescenceMs: number;
    readonly idleTimeoutMs: number;
    readonly maxProcessesGlobal: number;
    readonly maxProcessesPerUser: number;
  };
}

/**
 * Carga y valida la configuración desde variables de entorno.
 * Lanza ConfigError con todas las incidencias si algo falta o es inválido.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`);
    throw new ConfigError(issues);
  }
  const e = parsed.data;
  if (e.E2E_FAKE_PROVIDERS === "true" && e.NODE_ENV === "production") {
    throw new ConfigError(["E2E_FAKE_PROVIDERS: no permitido con NODE_ENV=production"]);
  }
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    publicOrigin: e.PUBLIC_ORIGIN.replace(/\/+$/, ""),
    mongo: { uri: e.MONGODB_URI, dbName: e.MONGODB_DB },
    games: {
      storiesDir: e.STORIES_DIR,
      dfrotzPath: e.DFROTZ_PATH,
      saveTmpDir: e.SAVE_TMP_DIR,
      clientDist: e.CLIENT_DIST,
    },
    e2eFakeProviders: e.E2E_FAKE_PROVIDERS === "true",
    oauth: {
      google: { clientId: e.OAUTH_GOOGLE_CLIENT_ID, clientSecret: e.OAUTH_GOOGLE_CLIENT_SECRET },
      github: { clientId: e.OAUTH_GITHUB_CLIENT_ID, clientSecret: e.OAUTH_GITHUB_CLIENT_SECRET },
    },
    session: { ttlDays: e.SESSION_TTL_DAYS },
    admins: e.ADMIN_IDENTITIES.map((s) => {
      const [provider, externalId] = s.split(":") as ["google" | "github", string];
      return { provider, externalId };
    }),
    llm: {
      baseUrl: e.LLM_BASE_URL.replace(/\/+$/, ""),
      model: e.LLM_MODEL,
      apiKey: e.LLM_API_KEY,
      timeoutMs: e.LLM_TIMEOUT_MS,
      requestsPerMinute: e.LLM_REQUESTS_PER_MINUTE,
      dailyTokenBudget: e.LLM_DAILY_TOKEN_BUDGET,
    },
    thresholds: {
      gameLangMinTextChars: e.GAME_LANG_MIN_TEXT_CHARS,
      gameLangConfidence: e.GAME_LANG_CONFIDENCE,
      inputTranslationConfidence: e.INPUT_TRANSLATION_CONFIDENCE,
    },
    limits: {
      maxInputChars: e.MAX_INPUT_CHARS,
      maxOutputChars: e.MAX_OUTPUT_CHARS,
      turnTimeoutMs: e.TURN_TIMEOUT_MS,
      turnQuiescenceMs: e.TURN_QUIESCENCE_MS,
      idleTimeoutMs: e.IDLE_TIMEOUT_MS,
      maxProcessesGlobal: e.MAX_PROCESSES_GLOBAL,
      maxProcessesPerUser: e.MAX_PROCESSES_PER_USER,
    },
  };
}

/**
 * Carga un fichero .env (si existe) en process.env. Las variables ya definidas en el
 * entorno del proceso (p. ej. inyectadas por docker compose) no se sobrescriben.
 * Devuelve true si el fichero se cargó.
 */
export function loadDotEnvFile(path: string): boolean {
  if (!existsSync(path)) return false;
  process.loadEnvFile(path);
  return true;
}
