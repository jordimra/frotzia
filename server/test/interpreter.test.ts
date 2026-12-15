import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  Interpreter,
  InterpreterError,
  normalizeOutput,
  type InterpreterLimits,
} from "../src/game/interpreter.js";

const fake = fileURLToPath(new URL("./fixtures/fake-interpreter.mjs", import.meta.url));
const LIMITS: InterpreterLimits = {
  turnTimeoutMs: 3000,
  turnQuiescenceMs: 150,
  maxOutputChars: 20_000,
};

const open: Interpreter[] = [];

async function start(limits: Partial<InterpreterLimits> = {}) {
  const res = await Interpreter.start(
    { command: process.execPath, args: [fake] },
    { ...LIMITS, ...limits },
  );
  open.push(res.interpreter);
  return res;
}

afterEach(async () => {
  for (const i of open.splice(0)) await i.kill();
});

describe("Interpreter", () => {
  it("lee la introducción hasta el prompt sin incluirlo", async () => {
    const { intro } = await start();
    expect(intro).toEqual({ output: "Bienvenido", endReason: "prompt", truncated: false });
  });

  it("devuelve la salida de cada turno sin el prompt", async () => {
    const { interpreter } = await start();
    expect(await interpreter.send("look")).toEqual({
      output: "Has dicho: look",
      endReason: "prompt",
      truncated: false,
    });
  });

  it("conserva caracteres acentuados en UTF-8", async () => {
    const { interpreter } = await start();
    expect((await interpreter.send("accent")).output).toBe("Aquí está ñandú");
  });

  it("no quita un '>' que forma parte del texto", async () => {
    const { interpreter } = await start();
    expect((await interpreter.send("gt")).output).toBe("valor > 3");
  });

  it("trunca la salida larga y mantiene el protocolo sincronizado", async () => {
    const { interpreter } = await start({ maxOutputChars: 100 });
    const big = await interpreter.send("big");
    expect(big.truncated).toBe(true);
    expect(big.output).toHaveLength(100);
    expect(big.endReason).toBe("prompt");
    expect((await interpreter.send("look")).output).toBe("Has dicho: look");
  });

  it("termina el turno por quiescencia en juegos sin prompt", async () => {
    const { interpreter } = await start();
    expect(await interpreter.send("silent")).toEqual({
      output: "pausa",
      endReason: "quiescence",
      truncated: false,
    });
  });

  it("mata el proceso y rechaza con timeout si el turno excede el límite", async () => {
    const { interpreter } = await start({ turnTimeoutMs: 300 });
    const err = await interpreter.send("hang").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(InterpreterError);
    expect((err as InterpreterError).code).toBe("timeout");
    await interpreter.kill();
    expect(interpreter.isClosed).toBe(true);
  });

  it("rechaza con exited si el proceso termina durante un turno", async () => {
    const { interpreter } = await start();
    const err = await interpreter.send("crash").catch((e: unknown) => e);
    expect((err as InterpreterError).code).toBe("exited");
    expect(interpreter.isClosed).toBe(true);
  });

  it("rechaza enviar tras cerrarse el proceso", async () => {
    const { interpreter } = await start();
    await interpreter.send("quit").catch(() => undefined);
    await interpreter.kill();
    const err = await interpreter.send("look").catch((e: unknown) => e);
    expect((err as InterpreterError).code).toBe("closed");
  });

  it("no admite dos turnos a la vez", async () => {
    const { interpreter } = await start();
    const first = interpreter.send("look");
    const err = await interpreter.send("otra").catch((e: unknown) => e);
    expect((err as InterpreterError).code).toBe("busy");
    await first;
  });

  it("rechaza entradas con saltos de línea", async () => {
    const { interpreter } = await start();
    const err = await interpreter.send("a\nb").catch((e: unknown) => e);
    expect((err as InterpreterError).code).toBe("invalid_input");
  });

  it("informa de spawn_failed si el ejecutable no existe", async () => {
    const err = await Interpreter.start({ command: "/no/existe/dfrotz", args: [] }, LIMITS).catch(
      (e: unknown) => e,
    );
    expect((err as InterpreterError).code).toBe("spawn_failed");
  });
});

describe("sincronización tras quiescencia", () => {
  it("la salida tardía del turno anterior no contamina el siguiente turno", async () => {
    const res = await Interpreter.start(
      { command: process.execPath, args: [fake] },
      { ...LIMITS, turnQuiescenceMs: 300 },
    );
    try {
      const late = await res.interpreter.send("late");
      expect(late.endReason).toBe("quiescence");
      const next = await res.interpreter.send("look");
      expect(next.output).not.toContain("tarde");
      expect(next.output).toContain("Has dicho: look");
    } finally {
      await res.interpreter.kill();
    }
  });
});

describe("normalizeOutput", () => {
  it("no quita el prompt cuando la salida está truncada", () => {
    expect(normalizeOutput("abc>", "prompt", true)).toBe("abc>");
  });

  it("quita el prompt y los espacios finales en salida completa", () => {
    expect(normalizeOutput("hola\n\n>", "prompt", false)).toBe("hola");
  });
});
