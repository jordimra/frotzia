import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { tmpdir } from "node:os";
import { z } from "zod";
import { findRepoRoot } from "./paths.js";

/** Una incidencia de configuración: variable afectada, problema y cómo corregirlo. Nunca un valor. */
export interface ConfigIssue {
  readonly variable: string;
  readonly problem: string;
  readonly hint: string;
}

export class ConfigError extends Error {
  /** Una línea por incidencia, con el formato `VARIABLE: problema`. */
  readonly issues: readonly string[];
  readonly details: readonly ConfigIssue[];

  constructor(details: readonly ConfigIssue[]) {
    const lines = details.map((d) => `${d.variable}: ${d.problem}`);
    super(formatConfigIssues(details));
    this.name = "ConfigError";
    this.issues = lines;
    this.details = details;
  }
}

/** Mensaje legible para consola: una entrada por incidencia, con la pista de corrección. */
export function formatConfigIssues(details: readonly ConfigIssue[]): string {
  const header = `Configuración inválida (${details.length} ${details.length === 1 ? "incidencia" : "incidencias"}):`;
  const body = details.map((d) => `- ${d.variable}: ${d.problem}.\n  Cómo corregirlo: ${d.hint}`);
  return [header, ...body].join("\n");
}

/** Niveles de log admitidos (los de pino); `LOG_LEVEL` los valida (add-structured-logging). */
export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const HINTS: Readonly<Record<string, string>> = {
  NODE_ENV: "usa development, production o test (en .env.example viene development).",
  LOG_LEVEL: "nivel de log (fatal, error, warn, info, debug, trace o silent); si se omite, info.",
  PUBLIC_ORIGIN: "URL exacta desde la que abres la app, p. ej. http://localhost:3000.",
  MONGODB_URI:
    "mongodb://localhost:27017/?replicaSet=rs0 en local, o mongodb://mongodb:27017/?replicaSet=rs0 dentro de docker compose.",
  STORIES_DIR:
    "ruta absoluta a la carpeta con las historias (.z1 a .z8). En desarrollo, si se omite, se usa fixtures/stories.",
  DFROTZ_PATH:
    "ruta absoluta al ejecutable dfrotz. Con docker compose la imagen ya lo incluye en /usr/local/bin/dfrotz.",
  CLIENT_DIST:
    "ruta absoluta a client/dist, o déjala vacía para no servir el cliente desde el servidor.",
  OAUTH_GOOGLE_CLIENT_ID:
    "crea una aplicación OAuth en Google Cloud con la URL de callback <PUBLIC_ORIGIN>/auth/google/callback, o deja ambas variables de Google vacías.",
  OAUTH_GOOGLE_CLIENT_SECRET:
    "copia el secreto de la misma aplicación OAuth de Google, o deja ambas variables de Google vacías.",
  OAUTH_GITHUB_CLIENT_ID:
    "crea una OAuth App en GitHub con la URL de callback <PUBLIC_ORIGIN>/auth/github/callback, o deja ambas variables de GitHub vacías.",
  OAUTH_GITHUB_CLIENT_SECRET:
    "copia el secreto de la misma OAuth App de GitHub, o deja ambas variables de GitHub vacías.",
  DEV_LOGIN:
    "configura un par OAUTH_* de Google o GitHub, o pon DEV_LOGIN=true (solo desarrollo, nunca en producción).",
  LLM_PROVIDER:
    "usa openai (por defecto, API compatible con OpenAI) u ollama (API nativa de Ollama).",
  LLM_BASE_URL:
    "URL que empiece por http:// o https://: con openai, p. ej. https://api.openai.com/v1; con ollama, http://127.0.0.1:11434. Si no usas LLM, deja vacías LLM_BASE_URL y LLM_MODEL (y LLM_API_KEY salvo con ollama).",
  LLM_MODEL:
    "nombre del modelo, p. ej. model-x (openai) o gemma4:e2b (ollama). Si no usas LLM, deja vacías LLM_BASE_URL y LLM_MODEL.",
  LLM_API_KEY:
    "clave del endpoint (obligatoria con LLM_PROVIDER=openai; con ollama déjala vacía). Si no usas LLM, deja vacías LLM_BASE_URL y LLM_MODEL.",
  LLM_TIMEOUT_MS: "milisegundos de espera por petición al proveedor LLM, p. ej. 15000.",
  LLM_REQUESTS_PER_MINUTE: "peticiones de LLM por minuto y usuario, p. ej. 20.",
  LLM_DAILY_TOKEN_BUDGET: "tokens de LLM por día y usuario, p. ej. 1000000.",
  SESSION_TTL_DAYS: "número entero de días mayor que cero, p. ej. 30.",
  IFDB_DOWNLOAD_HOSTS:
    "lista separada por comas de hosts permitidos para descargar juegos de IFDB, p. ej. ifarchive.org.",
  IFDB_MAX_BYTES: "tamaño máximo en bytes de un fichero de juego descargado, p. ej. 8388608.",
  IFDB_TIMEOUT_MS:
    "milisegundos de espera por petición a IFDB o al host de descarga, p. ej. 15000.",
  ADMIN_IDENTITIES:
    "lista separada por comas de provider:externalId, p. ej. google:123,github:456.",
};

function hintFor(variable: string): string {
  return HINTS[variable] ?? "revisa el valor en .env.example.";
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
  .regex(/^(google|github|dev):[^:,\s]+$/, "formato esperado provider:externalId");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** Nivel de log del servidor (pino). Por defecto info. */
  LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
  PUBLIC_ORIGIN: httpUrl,

  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().min(1).default("frotzia"),

  /** Obligatoria fuera de desarrollo; en desarrollo se usa fixtures/stories si se omite. */
  STORIES_DIR: absolutePath.optional(),
  DFROTZ_PATH: absolutePath,
  /** Directorio con el cliente compilado (client/dist). Si se omite, el servidor no sirve el cliente. */
  CLIENT_DIST: absolutePath.optional(),
  /** Solo pruebas E2E: OAuth simulado. Rechazado con NODE_ENV=production. */
  E2E_FAKE_PROVIDERS: z.enum(["true", "false"]).default("false"),
  /** Solo desarrollo: login sin proveedor externo. Rechazado con NODE_ENV=production. */
  DEV_LOGIN: z.enum(["true", "false"]).default("false"),
  SAVE_TMP_DIR: absolutePath.default(join(tmpdir(), "frotzia-saves")),

  OAUTH_GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  OAUTH_GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  OAUTH_GITHUB_CLIENT_ID: z.string().min(1).optional(),
  OAUTH_GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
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

  LLM_PROVIDER: z.enum(["openai", "ollama"]).default("openai"),
  LLM_BASE_URL: httpUrl.optional(),
  LLM_MODEL: z.string().min(1).optional(),
  LLM_API_KEY: z.string().min(1).optional(),
  LLM_TIMEOUT_MS: positiveInt.default(15_000),
  LLM_REQUESTS_PER_MINUTE: positiveInt.default(20),
  LLM_DAILY_TOKEN_BUDGET: positiveInt.default(1_000_000),

  IFDB_DOWNLOAD_HOSTS: z
    .string()
    .default("ifarchive.org")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0),
    )
    .pipe(z.array(z.string().min(1)).min(1)),
  IFDB_MAX_BYTES: positiveInt.default(8 * 1024 * 1024),
  IFDB_TIMEOUT_MS: positiveInt.default(15_000),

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

export type LoginMethod = "google" | "github" | "dev";
export type OAuthProvider = "google" | "github";

export interface AdminIdentity {
  /** "dev" solo es válido fuera de producción (login de desarrollo). */
  readonly provider: "google" | "github" | "dev";
  readonly externalId: string;
}

export interface OAuthCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
}

export type LlmProviderKind = "openai" | "ollama";

export interface LlmConfig {
  readonly provider: LlmProviderKind;
  readonly baseUrl: string;
  readonly model: string;
  /** Obligatoria con provider "openai"; ausente con "ollama" si no se definió. */
  readonly apiKey?: string;
  readonly timeoutMs: number;
}

/** Límites de uso del LLM por usuario (8.5). Son del despliegue; el usuario puede sobrescribirlos. */
export interface LlmQuotasConfig {
  readonly requestsPerMinute: number;
  readonly dailyTokenBudget: number;
}

export interface AppConfig {
  readonly env: "development" | "production" | "test";
  readonly port: number;
  /** Nivel de log del servidor (add-structured-logging); default `info`. */
  readonly logLevel: LogLevel;
  readonly publicOrigin: string;
  readonly mongo: { readonly uri: string; readonly dbName: string };
  readonly games: {
    readonly storiesDir: string;
    readonly dfrotzPath: string;
    readonly saveTmpDir: string;
    readonly clientDist: string | undefined;
  };
  readonly e2eFakeProviders: boolean;
  readonly devLogin: boolean;
  /** Solo los proveedores con credenciales completas. Ausente = proveedor inactivo. */
  readonly oauth: {
    readonly google?: OAuthCredentials;
    readonly github?: OAuthCredentials;
  };
  /** Métodos de inicio de sesión activos, en el orden en que los muestra la pantalla de login. */
  readonly loginMethods: readonly LoginMethod[];
  readonly session: { readonly ttlDays: number };
  readonly admins: readonly AdminIdentity[];
  /** Descarga de juegos desde IFDB (add-ifdb-download): política segura de obtención de ficheros. */
  readonly ifdb: {
    /** Hostnames exactos (en minúsculas) desde los que se permite descargar. */
    readonly downloadHosts: readonly string[];
    readonly maxBytes: number;
    readonly timeoutMs: number;
  };
  /** null: sin LLM configurado. La traducción y la estilización quedan desactivadas. */
  readonly llm: LlmConfig | null;
  /** Límites de uso del LLM por usuario (defaults; el usuario puede sobrescribirlos). */
  readonly quotas: LlmQuotasConfig;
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

/** Las variables vacías se tratan como no definidas (así `.env` con `VAR=` cuenta como ausente). */
function withoutEmpty(env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    out[key] = value === undefined || value === "" ? undefined : value;
  }
  return out;
}

function zodIssueToConfigIssue(path: PropertyKey[], code: string, message: string): ConfigIssue {
  const variable = String(path[0] ?? "(raíz)");
  const problem = code === "invalid_type" ? "falta o está vacía" : message;
  return { variable, problem, hint: hintFor(variable) };
}

/**
 * Reglas que dependen de varias variables a la vez: pares OAuth, grupo LLM, métodos de login y
 * restricciones de producción. Devuelve todas las incidencias, no solo la primera.
 */
function groupIssues(e: z.infer<typeof envSchema>): ConfigIssue[] {
  const issues: ConfigIssue[] = [];

  for (const provider of ["GOOGLE", "GITHUB"] as const) {
    const id = e[`OAUTH_${provider}_CLIENT_ID`];
    const secret = e[`OAUTH_${provider}_CLIENT_SECRET`];
    if ((id === undefined) !== (secret === undefined)) {
      const missing =
        id === undefined ? `OAUTH_${provider}_CLIENT_ID` : `OAUTH_${provider}_CLIENT_SECRET`;
      const present =
        id === undefined ? `OAUTH_${provider}_CLIENT_SECRET` : `OAUTH_${provider}_CLIENT_ID`;
      issues.push({
        variable: missing,
        problem: `falta, pero ${present} está definida; el par de ${provider === "GOOGLE" ? "Google" : "GitHub"} debe estar completo o vacío`,
        hint: hintFor(missing),
      });
    }
  }

  const llmRequired =
    e.LLM_PROVIDER === "ollama"
      ? (["LLM_BASE_URL", "LLM_MODEL"] as const)
      : (["LLM_BASE_URL", "LLM_MODEL", "LLM_API_KEY"] as const);
  const llmGroupPresent =
    llmRequired.some((v) => e[v] !== undefined) || e.LLM_API_KEY !== undefined;
  if (llmGroupPresent) {
    const requiredText =
      e.LLM_PROVIDER === "ollama"
        ? "LLM_BASE_URL y LLM_MODEL"
        : "LLM_BASE_URL, LLM_MODEL y LLM_API_KEY";
    for (const v of llmRequired) {
      if (e[v] === undefined) {
        issues.push({
          variable: v,
          problem: `falta; ${requiredText} deben estar completas o vacías a la vez`,
          hint: hintFor(v),
        });
      }
    }
  }

  const hasOAuth = e.OAUTH_GOOGLE_CLIENT_ID !== undefined || e.OAUTH_GITHUB_CLIENT_ID !== undefined;
  if (!hasOAuth && e.DEV_LOGIN !== "true") {
    issues.push({
      variable: "DEV_LOGIN",
      problem: "no hay ningún método de inicio de sesión activo",
      hint: hintFor("DEV_LOGIN"),
    });
  }

  if (e.NODE_ENV === "production") {
    if (e.DEV_LOGIN === "true") {
      issues.push({
        variable: "DEV_LOGIN",
        problem: "no permitido con NODE_ENV=production",
        hint: "pon DEV_LOGIN=false o elimina la variable en producción.",
      });
    }
    if (e.ADMIN_IDENTITIES.some((s) => s.startsWith("dev:"))) {
      issues.push({
        variable: "ADMIN_IDENTITIES",
        problem: "dev:<nombre> no permitido con NODE_ENV=production",
        hint: hintFor("ADMIN_IDENTITIES"),
      });
    }
    if (e.E2E_FAKE_PROVIDERS === "true") {
      issues.push({
        variable: "E2E_FAKE_PROVIDERS",
        problem: "no permitido con NODE_ENV=production",
        hint: "elimina E2E_FAKE_PROVIDERS en producción; solo lo usan las pruebas E2E.",
      });
    }
  }

  if (e.STORIES_DIR === undefined && e.NODE_ENV !== "development") {
    issues.push({
      variable: "STORIES_DIR",
      problem: `obligatoria con NODE_ENV=${e.NODE_ENV}`,
      hint: hintFor("STORIES_DIR"),
    });
  }

  return issues;
}

function loginMethodsFor(oauth: AppConfig["oauth"], devLogin: boolean): readonly LoginMethod[] {
  const methods: LoginMethod[] = [];
  if (oauth.google) methods.push("google");
  if (oauth.github) methods.push("github");
  if (devLogin) methods.push("dev");
  return methods;
}

/**
 * Carga y valida la configuración desde variables de entorno.
 * Lanza ConfigError con todas las incidencias si algo falta o es inválido.
 * `storiesDirFallback` se usa en desarrollo cuando STORIES_DIR no se define.
 */
export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  storiesDirFallback: string = join(findRepoRoot(), "fixtures", "stories"),
): AppConfig {
  const raw = withoutEmpty(env);
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((i) => zodIssueToConfigIssue(i.path, i.code, i.message)),
    );
  }
  const e = parsed.data;
  const issues = groupIssues(e);
  if (issues.length > 0) throw new ConfigError(issues);

  const oauth: { google?: OAuthCredentials; github?: OAuthCredentials } = {};
  if (e.OAUTH_GOOGLE_CLIENT_ID && e.OAUTH_GOOGLE_CLIENT_SECRET) {
    oauth.google = {
      clientId: e.OAUTH_GOOGLE_CLIENT_ID,
      clientSecret: e.OAUTH_GOOGLE_CLIENT_SECRET,
    };
  }
  if (e.OAUTH_GITHUB_CLIENT_ID && e.OAUTH_GITHUB_CLIENT_SECRET) {
    oauth.github = {
      clientId: e.OAUTH_GITHUB_CLIENT_ID,
      clientSecret: e.OAUTH_GITHUB_CLIENT_SECRET,
    };
  }
  const devLogin = e.DEV_LOGIN === "true";

  const llm: LlmConfig | null =
    e.LLM_BASE_URL && e.LLM_MODEL && (e.LLM_PROVIDER === "ollama" || e.LLM_API_KEY)
      ? {
          provider: e.LLM_PROVIDER,
          baseUrl: e.LLM_BASE_URL.replace(/\/+$/, ""),
          model: e.LLM_MODEL,
          ...(e.LLM_API_KEY !== undefined ? { apiKey: e.LLM_API_KEY } : {}),
          timeoutMs: e.LLM_TIMEOUT_MS,
        }
      : null;

  return {
    env: e.NODE_ENV,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    publicOrigin: e.PUBLIC_ORIGIN.replace(/\/+$/, ""),
    mongo: { uri: e.MONGODB_URI, dbName: e.MONGODB_DB },
    games: {
      storiesDir: e.STORIES_DIR ?? storiesDirFallback,
      dfrotzPath: e.DFROTZ_PATH,
      saveTmpDir: e.SAVE_TMP_DIR,
      clientDist: e.CLIENT_DIST,
    },
    e2eFakeProviders: e.E2E_FAKE_PROVIDERS === "true",
    devLogin,
    oauth,
    loginMethods: loginMethodsFor(oauth, devLogin),
    session: { ttlDays: e.SESSION_TTL_DAYS },
    ifdb: {
      downloadHosts: e.IFDB_DOWNLOAD_HOSTS,
      maxBytes: e.IFDB_MAX_BYTES,
      timeoutMs: e.IFDB_TIMEOUT_MS,
    },
    admins: e.ADMIN_IDENTITIES.map((s) => {
      const [provider, externalId] = s.split(":") as [AdminIdentity["provider"], string];
      return { provider, externalId };
    }),
    llm,
    quotas: {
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
