import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadDotEnvFile } from "../src/config.js";

let dir: string;
const KEYS = ["FROTZIA_TEST_FROM_FILE", "FROTZIA_TEST_PRESET"];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "frotzia-env-"));
  process.env.FROTZIA_TEST_PRESET = "desde-entorno";
});

afterEach(() => {
  for (const k of KEYS) delete process.env[k];
  rmSync(dir, { recursive: true, force: true });
});

describe("loadDotEnvFile", () => {
  it("devuelve false si no hay fichero .env", () => {
    expect(loadDotEnvFile(join(dir, ".env"))).toBe(false);
  });

  it("carga variables del fichero sin sobrescribir las ya definidas", () => {
    const file = join(dir, ".env");
    writeFileSync(file, "FROTZIA_TEST_FROM_FILE=valor\nFROTZIA_TEST_PRESET=desde-fichero\n");
    expect(loadDotEnvFile(file)).toBe(true);
    expect(process.env.FROTZIA_TEST_FROM_FILE).toBe("valor");
    expect(process.env.FROTZIA_TEST_PRESET).toBe("desde-entorno");
  });
});
