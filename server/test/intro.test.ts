/**
 * Secuencia de introducción (design.md, D2 y D3): las entradas de `introInputs` se envían en
 * orden, el turno 0 muestra solo la escena de inicio y los fallos se mapean a errores identificables.
 */
import { describe, expect, it, vi } from "vitest";
import { runIntroSequence, joinOutputs, IntroNotReachedError } from "../src/game/intro.js";

/** Intérprete falso: cada entrada devuelve la salida que el test le asigne. */
function fakeInterpreter(outputs: Record<string, string> = {}) {
  const sent: string[] = [];
  const send = vi.fn(async (line: string) => {
    sent.push(line);
    return { output: outputs[line] ?? `respuesta a ${line}` };
  });
  return { send, sent };
}

describe("joinOutputs", () => {
  it("une bloques con un salto de línea y descarta los vacíos", () => {
    expect(joinOutputs("intro", "", "salida")).toBe("intro\nsalida");
    expect(joinOutputs("", "solo")).toBe("solo");
  });
});

describe("runIntroSequence", () => {
  it("sin entradas devuelve la introducción sin tocar el intérprete", async () => {
    const interp = fakeInterpreter();
    const out = await runIntroSequence(interp, "Introducción", []);
    expect(out).toBe("Introducción");
    expect(interp.sent).toEqual([]);
  });

  it("envía las entradas en orden", async () => {
    const interp = fakeInterpreter();
    await runIntroSequence(interp, "Menú", ["j", "y"]);
    expect(interp.sent).toEqual(["j", "y"]);
  });

  it("acumula la salida de las entradas y descarta el menú previo", async () => {
    const interp = fakeInterpreter({ j: "Estás en un Pueblo Fantasma" });
    const out = await runIntroSequence(interp, "Menú", ["j"]);
    expect(out).toBe("Estás en un Pueblo Fantasma");
  });

  it("acumula la salida de varias entradas en orden", async () => {
    const interp = fakeInterpreter({ j: "escena", y: "siguiente" });
    const out = await runIntroSequence(interp, "Menú", ["j", "y"]);
    expect(out).toBe("escena\nsiguiente");
  });

  it("propaga el error si el intérprete se cierra durante la secuencia", async () => {
    const send = vi.fn(async () => {
      throw new Error("el intérprete ya está cerrado");
    });
    await expect(runIntroSequence({ send }, "Menú", ["j"])).rejects.toThrow(
      "el intérprete ya está cerrado",
    );
  });
});

describe("IntroNotReachedError", () => {
  it("lleva la salida acumulada para el log", () => {
    const err = new IntroNotReachedError("Menú\nalgo");
    expect(err.output).toBe("Menú\nalgo");
    expect(err.name).toBe("IntroNotReachedError");
  });
});
