/**
 * Integración con dfrotz real. Solo se ejecuta si DFROTZ_PATH está definido, p. ej.:
 *   DFROTZ_PATH=/usr/games/dfrotz npm --workspace server test
 * La historia por defecto es fixtures/stories/Advent.z5 (o STORY_PATH si se indica). Aisle no produce
 * salida con dfrotz por tubería, por eso no se usa aquí.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { dfrotzArgs, Interpreter } from "../src/game/interpreter.js";

const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const story = process.env.STORY_PATH ?? join(here, "..", "..", "fixtures", "stories", "Advent.z5");
const LIMITS = { turnTimeoutMs: 5000, turnQuiescenceMs: 500, maxOutputChars: 20_000 };

describe.skipIf(!dfrotz || !existsSync(story))("dfrotz real", () => {
  let interpreter: Interpreter | undefined;

  afterAll(async () => {
    await interpreter?.kill();
  });

  it("lee la introducción completa y sin el prompt", async () => {
    const res = await Interpreter.start(
      { command: dfrotz as string, args: dfrotzArgs(story) },
      LIMITS,
    );
    interpreter = res.interpreter;
    expect(res.intro.endReason).toBe("prompt");
    expect(res.intro.output.length).toBeGreaterThan(0);
    expect(res.intro.output.endsWith(">")).toBe(false);
  });

  it("devuelve la salida de 'look' sin el prompt", async () => {
    expect(interpreter).toBeDefined();
    const res = await (interpreter as Interpreter).send("look");
    expect(res.output.length).toBeGreaterThan(0);
    expect(res.output.endsWith(">")).toBe(false);
  });
});
