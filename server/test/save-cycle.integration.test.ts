/**
 * Ciclo de save/restore real con dfrotz (6.2): el save sale por -R con nombre único, los bytes
 * validan contra IFhd, el fichero se borra, y el restore con -L recupera la sala guardada.
 * Solo con DFROTZ_PATH. Semilla fija (-s 1) para que la sala sea determinista.
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dfrotzSaveArgs, Interpreter } from "../src/game/interpreter.js";
import { parseZHeader } from "../src/game/zheader.js";
import { saveGame, uniqueSaveName, writeSaveForRestore } from "../src/save/save-cycle.js";

const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");
const LIMITS = { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 };

describe.skipIf(!dfrotz || !existsSync(ADVENT))("save/restore por turno (real)", () => {
  let saveDir: string;

  beforeAll(async () => {
    saveDir = await mkdtemp(join(tmpdir(), "frotzia-cycle-"));
  });

  afterAll(async () => {
    await rm(saveDir, { recursive: true, force: true });
  });

  it("guarda, valida, borra el temporal y el restore recupera la sala", async () => {
    const story = parseZHeader(new Uint8Array(await readFile(ADVENT)));
    expect(story.ok).toBe(true);
    if (!story.ok) return;

    const name = uniqueSaveName("itest-cycle", 1);
    const started = await Interpreter.start(
      { command: dfrotz as string, args: dfrotzSaveArgs(ADVENT, saveDir, undefined, 1) },
      LIMITS,
    );
    await started.interpreter.send("north");
    const saved = await saveGame({
      port: started.interpreter,
      saveVerb: "save",
      saveDir,
      fileName: name,
      story: story.header,
    });
    await started.interpreter.kill();

    console.log("DBG", JSON.stringify({ wanted: name, dir: await readdir(saveDir), saved: saved.ok ? "ok" : saved.reason, out: saved.ok ? null : saved.output }));
    expect(saved.ok ? "ok" : saved.reason).toBe("ok");
    if (!saved.ok) return;
    // El temporal se borra siempre: el directorio queda vacío tras el save.
    expect(await readdir(saveDir)).toEqual([]);

    // Restore: se escriben los bytes validados y se arranca con -L.
    const path = await writeSaveForRestore(saveDir, name, saved.bytes, story.header);
    expect(Buffer.from(await readFile(path)).equals(Buffer.from(saved.bytes))).toBe(true);

    const restored = await Interpreter.start(
      { command: dfrotz as string, args: dfrotzSaveArgs(ADVENT, saveDir, path, 1) },
      LIMITS,
    );
    const look = await restored.interpreter.send("look");
    await restored.interpreter.kill();
    // Con -s 1 el primer north lleva a "with a deep valley to one side"; debe seguir ahí.
    expect(look.output).toContain("with a deep valley to one side");
  });
});
