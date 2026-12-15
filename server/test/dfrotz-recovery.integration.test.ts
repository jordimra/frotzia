/**
 * Integración de recuperación con dfrotz real (5.3): truncado de salida sin desincronizar el
 * protocolo y detección de fin inesperado del proceso. Solo con DFROTZ_PATH.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Interpreter, InterpreterError } from "../src/game/interpreter.js";

const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");
const BASE = { turnTimeoutMs: 8000, turnQuiescenceMs: 500 };

describe.skipIf(!dfrotz || !existsSync(ADVENT))("dfrotz: truncado y fin inesperado (real)", () => {
  it("un turno truncado no desincroniza el siguiente turno", async () => {
    // Semilla fija: Advent elige al azar la sala a la que lleva "north" (ver docs/dfrotz-notes.md).
    const started = await Interpreter.start(
      { command: dfrotz as string, args: ["-m", "-q", "-s", "1", ADVENT] },
      { ...BASE, maxOutputChars: 120 },
    );
    try {
      const first = await started.interpreter.send("look");
      expect(first.truncated).toBe(true);
      // Si el protocolo se desincroniza, el siguiente turno devolvería restos del anterior.
      const second = await started.interpreter.send("north");
      expect(second.truncated).toBe(false);
      expect(second.endReason).toBe("prompt");
      expect(second.output).toContain("with a deep valley to one side");
    } finally {
      await started.interpreter.kill();
    }
  });

  it("el fin inesperado del proceso se detecta: el intérprete queda cerrado y el siguiente turno falla", async () => {
    const started = await Interpreter.start(
      { command: dfrotz as string, args: ["-m", "-q", ADVENT] },
      { ...BASE, maxOutputChars: 20_000 },
    );
    await started.interpreter.send("quit");
    // Confirma la salida de quit; dfrotz termina y el wrapper lo detecta.
    await started.interpreter.send("y").catch(() => undefined);

    expect(started.interpreter.isClosed).toBe(true);
    await expect(started.interpreter.send("look")).rejects.toBeInstanceOf(InterpreterError);
  });
});
