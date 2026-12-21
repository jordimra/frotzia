import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

const base = {
  PUBLIC_ORIGIN: "https://frotzia.example",
  MONGODB_URI: "mongodb://localhost:27017/?replicaSet=rs0",
  STORIES_DIR: "/srv/frotzia/stories",
  DFROTZ_PATH: "/usr/local/bin/dfrotz",
  OAUTH_GOOGLE_CLIENT_ID: "gid",
  OAUTH_GOOGLE_CLIENT_SECRET: "gsecret",
  OAUTH_GITHUB_CLIENT_ID: "hid",
  OAUTH_GITHUB_CLIENT_SECRET: "hsecret",
  LLM_BASE_URL: "https://llm.example/v1/",
  LLM_MODEL: "model-x",
  LLM_API_KEY: "key",
};

describe("loadConfig", () => {
  it("aplica valores por defecto y normaliza URLs", () => {
    const cfg = loadConfig({ ...base });
    expect(cfg.port).toBe(3000);
    expect(cfg.logLevel).toBe("info");
    expect(cfg.mongo.dbName).toBe("frotzia");
    expect(cfg.llm.baseUrl).toBe("https://llm.example/v1");
    expect(cfg.thresholds.gameLangConfidence).toBe(0.8);
    expect(cfg.thresholds.inputTranslationConfidence).toBe(0.7);
    expect(cfg.admins).toEqual([]);
  });

  it("parsea la allowlist de administradores", () => {
    const cfg = loadConfig({ ...base, ADMIN_IDENTITIES: "google:123, github:456" });
    expect(cfg.admins).toEqual([
      { provider: "google", externalId: "123" },
      { provider: "github", externalId: "456" },
    ]);
  });

  it("impide arrancar si falta un secreto obligatorio", () => {
    const incomplete: Record<string, string> = { ...base };
    delete incomplete.LLM_API_KEY;
    expect(() => loadConfig(incomplete)).toThrow(ConfigError);
    try {
      loadConfig(incomplete);
    } catch (err) {
      expect((err as ConfigError).issues.some((i) => i.startsWith("LLM_API_KEY"))).toBe(true);
    }
  });

  it("rechaza rutas relativas y umbrales fuera de rango", () => {
    try {
      loadConfig({
        ...base,
        STORIES_DIR: "stories",
        INPUT_TRANSLATION_CONFIDENCE: "1.5",
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      const issues = (err as ConfigError).issues;
      expect(issues.some((i) => i.startsWith("STORIES_DIR"))).toBe(true);
      expect(issues.some((i) => i.startsWith("INPUT_TRANSLATION_CONFIDENCE"))).toBe(true);
    }
  });

  it("rechaza entradas de administrador mal formadas", () => {
    expect(() => loadConfig({ ...base, ADMIN_IDENTITIES: "email:alguien@x.com" })).toThrow(
      ConfigError,
    );
  });
});

describe("modo E2E y cliente estático", () => {
  it("E2E_FAKE_PROVIDERS está desactivado por defecto", () => {
    expect(loadConfig({ ...base }).e2eFakeProviders).toBe(false);
  });

  it("rechaza E2E_FAKE_PROVIDERS con NODE_ENV=production", () => {
    expect(() =>
      loadConfig({ ...base, NODE_ENV: "production", E2E_FAKE_PROVIDERS: "true" }),
    ).toThrow(ConfigError);
  });

  it("permite E2E_FAKE_PROVIDERS fuera de producción", () => {
    expect(
      loadConfig({ ...base, NODE_ENV: "test", E2E_FAKE_PROVIDERS: "true" }).e2eFakeProviders,
    ).toBe(true);
  });

  it("CLIENT_DIST es opcional y debe ser absoluta", () => {
    expect(loadConfig({ ...base }).games.clientDist).toBeUndefined();
    expect(() => loadConfig({ ...base, CLIENT_DIST: "relativo/dist" })).toThrow(ConfigError);
  });

  it("LOG_LEVEL acepta los niveles de pino y rechaza otros valores", () => {
    for (const level of ["fatal", "error", "warn", "info", "debug", "trace", "silent"]) {
      expect(loadConfig({ ...base, LOG_LEVEL: level }).logLevel).toBe(level);
    }
    try {
      loadConfig({ ...base, LOG_LEVEL: "verbose" });
      expect.unreachable();
    } catch (err) {
      const e = err as ConfigError;
      expect(e).toBeInstanceOf(ConfigError);
      expect(e.issues.some((i) => i.startsWith("LOG_LEVEL"))).toBe(true);
    }
  });
});

describe("validación por grupos (runtime-config)", () => {
  const noLlm = (env: Record<string, string>): Record<string, string> => {
    const out = { ...env };
    delete out.LLM_BASE_URL;
    delete out.LLM_MODEL;
    delete out.LLM_API_KEY;
    return out;
  };

  it("un par OAuth incompleto impide arrancar y nombra ambas variables", () => {
    const env = { ...base, OAUTH_GOOGLE_CLIENT_SECRET: undefined } as Record<string, string>;
    delete env.OAUTH_GOOGLE_CLIENT_SECRET;
    try {
      loadConfig(env);
      expect.unreachable();
    } catch (err) {
      const e = err as ConfigError;
      expect(e).toBeInstanceOf(ConfigError);
      expect(e.issues.some((i) => i.startsWith("OAUTH_GOOGLE_CLIENT_SECRET"))).toBe(true);
    }
  });

  it("solo GitHub configurado: arranca y el login de Google queda inactivo", () => {
    const env = { ...base } as Record<string, string>;
    delete env.OAUTH_GOOGLE_CLIENT_ID;
    delete env.OAUTH_GOOGLE_CLIENT_SECRET;
    const cfg = loadConfig(env);
    expect(cfg.oauth.google).toBeUndefined();
    expect(cfg.oauth.github).toBeDefined();
    expect(cfg.loginMethods).toEqual(["github"]);
  });

  it("sin ningún método de login y sin DEV_LOGIN impide arrancar", () => {
    const env = { ...base } as Record<string, string>;
    for (const k of [
      "OAUTH_GOOGLE_CLIENT_ID",
      "OAUTH_GOOGLE_CLIENT_SECRET",
      "OAUTH_GITHUB_CLIENT_ID",
      "OAUTH_GITHUB_CLIENT_SECRET",
    ]) {
      delete env[k];
    }
    expect(() => loadConfig(env)).toThrow(/método de inicio de sesión/);
  });

  it("sin OAuth pero con DEV_LOGIN arranca y expone el método dev", () => {
    const env = { ...base, DEV_LOGIN: "true" } as Record<string, string>;
    for (const k of [
      "OAUTH_GOOGLE_CLIENT_ID",
      "OAUTH_GOOGLE_CLIENT_SECRET",
      "OAUTH_GITHUB_CLIENT_ID",
      "OAUTH_GITHUB_CLIENT_SECRET",
    ]) {
      delete env[k];
    }
    const cfg = loadConfig(env);
    expect(cfg.devLogin).toBe(true);
    expect(cfg.loginMethods).toEqual(["dev"]);
  });

  it("DEV_LOGIN con NODE_ENV=production impide arrancar", () => {
    expect(() => loadConfig({ ...base, NODE_ENV: "production", DEV_LOGIN: "true" })).toThrow(
      /DEV_LOGIN/,
    );
  });

  it("LLM parcial impide arrancar y nombra la variable que falta", () => {
    const env = noLlm(base);
    env.LLM_BASE_URL = "https://llm.example/v1";
    env.LLM_MODEL = "model-x";
    try {
      loadConfig(env);
      expect.unreachable();
    } catch (err) {
      expect((err as ConfigError).issues.some((i) => i.startsWith("LLM_API_KEY"))).toBe(true);
    }
  });

  it("sin LLM configurado arranca con llm null", () => {
    const cfg = loadConfig(noLlm(base));
    expect(cfg.llm).toBeNull();
  });

  it("con LLM completo expone la configuración del LLM", () => {
    expect(loadConfig({ ...base }).llm?.model).toBe("model-x");
  });

  it("variables vacías cuentan como no definidas", () => {
    const cfg = loadConfig({ ...base, LLM_BASE_URL: "", LLM_MODEL: "", LLM_API_KEY: "" });
    expect(cfg.llm).toBeNull();
  });

  it("en desarrollo, STORIES_DIR por defecto es fixtures/stories", () => {
    const env = { ...base } as Record<string, string>;
    delete env.STORIES_DIR;
    const cfg = loadConfig(env, "/repo/fixtures/stories");
    expect(cfg.games.storiesDir).toBe("/repo/fixtures/stories");
  });

  it("fuera de desarrollo, STORIES_DIR es obligatoria", () => {
    const env = { ...base, NODE_ENV: "production" } as Record<string, string>;
    delete env.STORIES_DIR;
    expect(() => loadConfig(env)).toThrow(/STORIES_DIR/);
  });

  it("informa de todas las incidencias en un único mensaje", () => {
    try {
      loadConfig({
        ...base,
        MONGODB_URI: "",
        LLM_BASE_URL: "",
        OAUTH_GITHUB_CLIENT_SECRET: "",
        STORIES_DIR: "relativa",
      });
      expect.unreachable();
    } catch (err) {
      const e = err as ConfigError;
      expect(e.details.length).toBeGreaterThanOrEqual(2);
      expect(e.message.split("\n").filter((l) => l.startsWith("- ")).length).toBe(e.details.length);
    }
  });

  it("nunca imprime el valor de un secreto en el mensaje de error", () => {
    const secret = "valor-secreto-no-debe-salir-9f3a";
    const env = { ...base, OAUTH_GITHUB_CLIENT_SECRET: secret } as Record<string, string>;
    delete env.OAUTH_GITHUB_CLIENT_ID;
    try {
      loadConfig(env);
      expect.unreachable();
    } catch (err) {
      const e = err as ConfigError;
      expect(e.message).toContain("OAUTH_GITHUB_CLIENT_ID");
      expect(e.message).not.toContain(secret);
      expect(JSON.stringify(e.details)).not.toContain(secret);
    }
  });
});

describe("LLM_PROVIDER y proveedor Ollama", () => {
  const ollamaBase = {
    ...base,
    LLM_PROVIDER: "ollama",
    LLM_BASE_URL: "http://127.0.0.1:11434",
    LLM_MODEL: "gemma4:e2b",
  } as Record<string, string>;
  delete ollamaBase.LLM_API_KEY;

  it("por defecto el proveedor es openai", () => {
    expect(loadConfig({ ...base }).llm?.provider).toBe("openai");
  });

  it("ollama sin clave es válido y apiKey queda ausente", () => {
    const cfg = loadConfig(ollamaBase);
    expect(cfg.llm?.provider).toBe("ollama");
    expect(cfg.llm?.model).toBe("gemma4:e2b");
    expect(cfg.llm?.baseUrl).toBe("http://127.0.0.1:11434");
    expect("apiKey" in (cfg.llm ?? {})).toBe(false);
  });

  it("ollama con clave también es válido", () => {
    expect(loadConfig({ ...ollamaBase, LLM_API_KEY: "ignorada" }).llm?.apiKey).toBe("ignorada");
  });

  it("ollama con solo URL falla nombrando LLM_MODEL", () => {
    const env = { ...ollamaBase };
    delete env.LLM_MODEL;
    try {
      loadConfig(env);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      expect((err as ConfigError).issues.some((i) => i.startsWith("LLM_MODEL"))).toBe(true);
    }
  });

  it("un proveedor desconocido falla nombrando LLM_PROVIDER", () => {
    try {
      loadConfig({ ...base, LLM_PROVIDER: "localai" });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      expect((err as ConfigError).details.some((d) => d.variable === "LLM_PROVIDER")).toBe(true);
    }
  });

  it("openai explícito sin clave sigue siendo inválido", () => {
    const env = { ...base, LLM_PROVIDER: "openai" } as Record<string, string>;
    delete env.LLM_API_KEY;
    expect(() => loadConfig(env)).toThrow(/LLM_API_KEY/);
  });

  it("LLM_PROVIDER sin URL ni modelo no activa el LLM", () => {
    const env: Record<string, string> = { ...base, LLM_PROVIDER: "ollama" };
    delete env.LLM_BASE_URL;
    delete env.LLM_MODEL;
    delete env.LLM_API_KEY;
    expect(loadConfig(env).llm).toBeNull();
  });
});

describe("ADMIN_IDENTITIES con login de desarrollo (2.4)", () => {
  it("acepta dev:<nombre> fuera de producción", () => {
    const cfg = loadConfig({ ...base, ADMIN_IDENTITIES: "dev:ana", NODE_ENV: "development" });
    expect(cfg.admins).toEqual([{ provider: "dev", externalId: "ana" }]);
  });

  it("rechaza dev:<nombre> con NODE_ENV=production", () => {
    expect(() =>
      loadConfig({ ...base, ADMIN_IDENTITIES: "dev:ana", NODE_ENV: "production" }),
    ).toThrow(/dev:<nombre>/);
  });
});

describe("ifdb: descarga de juegos desde IFDB (add-ifdb-download)", () => {
  it("aplica valores por defecto de la descarga", () => {
    const cfg = loadConfig({ ...base });
    expect(cfg.ifdb.downloadHosts).toEqual(["ifarchive.org"]);
    expect(cfg.ifdb.maxBytes).toBe(8 * 1024 * 1024);
    expect(cfg.ifdb.timeoutMs).toBe(15_000);
  });

  it("parsea la lista de hosts en minúsculas y sin espacios", () => {
    const cfg = loadConfig({
      ...base,
      IFDB_DOWNLOAD_HOSTS: " IFarchive.org, archive.org ",
      IFDB_MAX_BYTES: "1048576",
      IFDB_TIMEOUT_MS: "5000",
    });
    expect(cfg.ifdb.downloadHosts).toEqual(["ifarchive.org", "archive.org"]);
    expect(cfg.ifdb.maxBytes).toBe(1_048_576);
    expect(cfg.ifdb.timeoutMs).toBe(5_000);
  });

  it("rechaza una lista de hosts vacía", () => {
    expect(() => loadConfig({ ...base, IFDB_DOWNLOAD_HOSTS: ",," })).toThrow(ConfigError);
  });
});
