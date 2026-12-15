/**
 * Integración de dfrotz con -R (restricción de ficheros), -L (carga de save) y salida en UTF-8.
 * Solo se ejecuta si DFROTZ_PATH está definido, p. ej.:
 *   DFROTZ_PATH=/usr/games/dfrotz npm --workspace server test
 * Resultados documentados en docs/dfrotz-notes.md.
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Interpreter } from "../src/game/interpreter.js";
import { parseZHeader } from "../src/game/zheader.js";
import { checkSaveForStory } from "../src/save/quetzal.js";

const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const STORIES = join(here, "..", "..", "fixtures", "stories");
const ADVENT = join(STORIES, "Advent.z5");
const PUEBLO = join(STORIES, "PuebloFantasma.z5");
const LIMITS = { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 };

/** Argumentos de dfrotz con salida limpia (-q), sin MORE (-m), restringido a saveDir (-R). */
function argv(storyPath: string, saveDir: string, extra: readonly string[] = []): string[] {
  return ["-m", "-q", "-R", saveDir, ...extra, storyPath];
}

describe.skipIf(!dfrotz || !existsSync(ADVENT) || !existsSync(PUEBLO))(
  "dfrotz -R, -L y UTF-8 (real)",
  () => {
    let saveDir: string;
    let outsideDir: string;

    beforeAll(async () => {
      saveDir = await mkdtemp(join(tmpdir(), "frotzia-saves-"));
      outsideDir = await mkdtemp(join(tmpdir(), "frotzia-outside-"));
    });

    afterAll(async () => {
      await rm(saveDir, { recursive: true, force: true });
      await rm(outsideDir, { recursive: true, force: true });
    });

    it("un save con nombre relativo queda dentro de -R y es un Quetzal válido para la historia", async () => {
      const started = await Interpreter.start(
        { command: dfrotz as string, args: argv(ADVENT, saveDir) },
        LIMITS,
      );
      await started.interpreter.send("north");
      await started.interpreter.send("save");
      await started.interpreter.send("norte");
      await started.interpreter.kill();

      const save = new Uint8Array(await readFile(join(saveDir, "norte")));
      const story = parseZHeader(new Uint8Array(await readFile(ADVENT)));
      expect(story.ok).toBe(true);
      if (!story.ok) return;
      expect(checkSaveForStory(save, story.header)).toMatchObject({ ok: true });
    });

    it("-L carga la partida guardada: look describe el bosque, no la carretera inicial", async () => {
      const started = await Interpreter.start(
        { command: dfrotz as string, args: argv(ADVENT, saveDir, ["-L", join(saveDir, "norte")]) },
        LIMITS,
      );
      const res = await started.interpreter.send("look");
      await started.interpreter.kill();
      expect(res.output).toContain("open forest");
    });

    it("guardar con ruta absoluta fuera de -R no crea el fichero en esa ruta", async () => {
      const target = join(outsideDir, "fuera.sav");
      const started = await Interpreter.start(
        { command: dfrotz as string, args: argv(ADVENT, saveDir) },
        LIMITS,
      );
      await started.interpreter.send("save");
      await started.interpreter.send(target);
      await started.interpreter.kill();
      expect(existsSync(target)).toBe(false);
    });

    it("la salida de una historia en español llega en UTF-8 con acentos", async () => {
      const started = await Interpreter.start(
        { command: dfrotz as string, args: argv(PUEBLO, saveDir) },
        LIMITS,
      );
      await started.interpreter.kill();
      expect(started.intro.output).toContain("Créditos");
    });
  },
);
