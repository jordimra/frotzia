import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkDependencies } from "../src/check.js";
import { loadConfig } from "../src/config.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "frotzia-ollama-check-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function ollamaConfig(baseUrl: string, model = "gemma4:e2b") {
  return loadConfig({
    NODE_ENV: "development",
    PUBLIC_ORIGIN: "http://localhost:3000",
    MONGODB_URI: "mongodb://localhost:27017/?replicaSet=rs0",
    STORIES_DIR: dir,
    DFROTZ_PATH: process.execPath,
    DEV_LOGIN: "true",
    LLM_PROVIDER: "ollama",
    LLM_BASE_URL: baseUrl,
    LLM_MODEL: model,
  });
}

describe("aviso de Ollama en la comprobación de dependencias (llm-provider)", () => {
  it("Ollama inaccesible: aviso, nunca incidencia", async () => {
    // Puerto sin servicio: la conexión se rechaza de inmediato.
    const report = await checkDependencies(ollamaConfig("http://127.0.0.1:1"), { mongo: false });
    expect(report.issues).toEqual([]);
    expect(report.warnings.some((w) => w.includes("LLM (Ollama) no responde"))).toBe(true);
  }, 15_000);

  it("sin provider ollama no consulta Ollama ni avisa", async () => {
    const cfg = loadConfig({
      NODE_ENV: "development",
      PUBLIC_ORIGIN: "http://localhost:3000",
      MONGODB_URI: "mongodb://localhost:27017/?replicaSet=rs0",
      STORIES_DIR: dir,
      DFROTZ_PATH: process.execPath,
      DEV_LOGIN: "true",
      LLM_BASE_URL: "http://127.0.0.1:1",
      LLM_MODEL: "m",
      LLM_API_KEY: "k",
    });
    const report = await checkDependencies(cfg, { mongo: false });
    expect(report.warnings.some((w) => w.includes("Ollama"))).toBe(false);
  });
});
