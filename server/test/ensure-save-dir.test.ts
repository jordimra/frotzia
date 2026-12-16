import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ensureSaveDir } from "../src/save/save-cycle.js";

describe("ensureSaveDir", () => {
  let base: string;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "frotzia-ensure-"));
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it("crea el directorio de saves de la sesión, incluidos los padres, si no existe", async () => {
    const saveDir = join(base, "frotzia-saves", "sesion-1");
    await ensureSaveDir(saveDir);
    const info = await stat(saveDir);
    expect(info.isDirectory()).toBe(true);
  });

  it("es idempotente cuando el directorio ya existe", async () => {
    const saveDir = join(base, "sesion-2");
    await ensureSaveDir(saveDir);
    await expect(ensureSaveDir(saveDir)).resolves.toBeUndefined();
    expect((await stat(saveDir)).isDirectory()).toBe(true);
  });
});
