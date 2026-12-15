/**
 * Cancelación real del diálogo de save con dfrotz (5.4). Solo con DFROTZ_PATH.
 */
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Interpreter } from "../src/game/interpreter.js";
import { cancelSaveDialog, isFileDialog } from "../src/game/file-dialog.js";

const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");
const LIMITS = { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 };

describe.skipIf(!dfrotz || !existsSync(ADVENT))("cancelación del diálogo de save (real)", () => {
  let saveDir: string;

  beforeAll(async () => {
    saveDir = await mkdtemp(join(tmpdir(), "frotzia-dialog-"));
  });

  afterAll(async () => {
    await rm(saveDir, { recursive: true, force: true });
  });

  it("el verbo de guardar abre el diálogo, se cancela sin crear ficheros y la partida sigue", async () => {
    const started = await Interpreter.start(
      { command: dfrotz as string, args: ["-m", "-q", "-R", saveDir, ADVENT] },
      LIMITS,
    );
    try {
      const opened = await started.interpreter.send("save");
      expect(isFileDialog(opened.output)).toBe(true);

      const finalOutput = await cancelSaveDialog(started.interpreter);
      expect(finalOutput).toContain("Save failed.");

      const after = await started.interpreter.send("look");
      expect(after.output).toContain("forest");
    } finally {
      await started.interpreter.kill();
    }

    expect(await readdir(saveDir)).toEqual([]);
  });
});
