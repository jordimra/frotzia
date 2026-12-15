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
});
