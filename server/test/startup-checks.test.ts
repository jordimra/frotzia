import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkDependencies } from "../src/check.js";
import { loadConfig, type AppConfig } from "../src/config.js";
import { DisabledLlmProvider, LlmUnavailableError } from "../src/llm/disabled-provider.js";
import { resolveInput } from "../src/lang/resolve-input.js";
import { styleRawOutput } from "../src/style/styler.js";
import { LruCache } from "../src/style/lru.js";

const FIXTURES = resolve(import.meta.dirname, "../../fixtures/stories");
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "frotzia-deps-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function configWith(storiesDir: string, dfrotzPath: string): AppConfig {
  return loadConfig({
    NODE_ENV: "development",
    PUBLIC_ORIGIN: "http://localhost:3000",
    MONGODB_URI: "mongodb://localhost:27017/?replicaSet=rs0",
    STORIES_DIR: storiesDir,
    DFROTZ_PATH: dfrotzPath,
    DEV_LOGIN: "true",
  });
}

describe("checkDependencies (runtime-config, D8)", () => {
  it("dfrotz ausente: incidencia que nombra DFROTZ_PATH", async () => {
    const report = await checkDependencies(configWith(dir, join(dir, "no-existe")), { mongo: false });
    expect(report.issues.map((i) => i.variable)).toContain("DFROTZ_PATH");
  });

  it("directorio de historias ausente: incidencia que nombra STORIES_DIR", async () => {
    const report = await checkDependencies(
      configWith(join(dir, "no-existe"), process.execPath),
      { mongo: false },
    );
    expect(report.issues.map((i) => i.variable)).toContain("STORIES_DIR");
  });

  it("directorio sin historias válidas: arranca con aviso, sin incidencia", async () => {
    const report = await checkDependencies(configWith(dir, process.execPath), { mongo: false });
    expect(report.issues).toEqual([]);
    expect(report.storyCount).toBe(0);
    expect(report.warnings.some((w) => w.includes("npm run fixtures"))).toBe(true);
  });

  it("con historias válidas cuenta las historias y no avisa", async () => {
    copyFileSync(join(FIXTURES, "Advent.z5"), join(dir, "Advent.z5"));
    const report = await checkDependencies(configWith(dir, process.execPath), { mongo: false });
    expect(report.issues).toEqual([]);
    expect(report.storyCount).toBe(1);
  });

  it("MongoDB inalcanzable: incidencia con pista de replica set", async () => {
    const cfg = {
      ...configWith(dir, process.execPath),
      mongo: { uri: "mongodb://127.0.0.1:1/?replicaSet=rs0", dbName: "x" },
    };
    const report = await checkDependencies(cfg);
    const mongoIssue = report.issues.find((i) => i.variable === "MONGODB_URI");
    expect(mongoIssue?.hint).toContain("rs.initiate");
  }, 15_000);
});

describe("sin LLM configurado (runtime-config, 3.1)", () => {
  it("la traducción envía la entrada sin traducir y no hace peticiones de red", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await resolveInput({
      rawInput: "mira",
      playerLanguage: "es",
      gameLanguage: { code: "en" },
      recentOutput: "",
      maxInputChars: 300,
      confidenceThreshold: 0.7,
      translator: new DisabledLlmProvider(),
    });
    expect(result).toEqual({ kind: "send", command: "mira", notices: [] });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("la estilización entrega la salida cruda con motivo llm_disabled sin red", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const outcome = await styleRawOutput(
      { raw: "You are in a room.", glossary: [], gameLanguage: "en", uiLanguage: "es" },
      { provider: new DisabledLlmProvider(), timeoutMs: 1000, cache: new LruCache(10) },
    );
    expect(outcome).toEqual({ styled: null, fallbackReason: "llm_disabled", admitted: [] });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("el proveedor desactivado lanza un error reconocible", async () => {
    await expect(new DisabledLlmProvider().translate()).rejects.toBeInstanceOf(LlmUnavailableError);
  });
});

describe("avisos de arranque (3.2)", () => {
  it("sin LLM avisa de traducción y estilización desactivadas", async () => {
    const { startupNotices } = await import("../src/startup-notices.js");
    const cfg = configWith(dir, process.execPath);
    expect(startupNotices(cfg).some((n) => n.includes("LLM no configurado"))).toBe(true);
  });

  it("con LLM completo no avisa del LLM y con DEV_LOGIN avisa del login de desarrollo", async () => {
    const { startupNotices } = await import("../src/startup-notices.js");
    const cfg = loadConfig({
      NODE_ENV: "development",
      PUBLIC_ORIGIN: "http://localhost:3000",
      MONGODB_URI: "mongodb://localhost:27017/?replicaSet=rs0",
      STORIES_DIR: dir,
      DFROTZ_PATH: process.execPath,
      DEV_LOGIN: "true",
      LLM_BASE_URL: "https://llm.example/v1",
      LLM_MODEL: "m",
      LLM_API_KEY: "k",
    });
    const notices = startupNotices(cfg);
    expect(notices.some((n) => n.includes("LLM no configurado"))).toBe(false);
    expect(notices.some((n) => n.includes("DEV_LOGIN"))).toBe(true);
  });
});

describe("MongoDB sin replica set (1.4)", () => {
  it("un servidor standalone se rechaza con la pista de rs.initiate", async () => {
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    const standalone = await MongoMemoryServer.create();
    try {
      const cfg = {
        ...configWith(dir, process.execPath),
        mongo: { uri: standalone.getUri(), dbName: "x" },
      };
      const report = await checkDependencies(cfg);
      const issue = report.issues.find((i) => i.variable === "MONGODB_URI");
      expect(issue?.problem).toContain("replica set");
      expect(issue?.hint).toContain("rs.initiate");
    } finally {
      await standalone.stop();
    }
  }, 120_000);
});
