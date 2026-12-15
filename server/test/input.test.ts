import { describe, expect, it } from "vitest";
import { sanitizeCommand } from "../src/lang/input.js";

describe("sanitizeCommand", () => {
  it("convierte entradas multilínea en una sola línea", () => {
    expect(sanitizeCommand("abrir buzón\nsalir", 300)).toEqual({
      ok: true,
      command: "abrir buzón salir",
    });
    expect(sanitizeCommand("a\r\nb\rc", 300)).toEqual({ ok: true, command: "a b c" });
  });

  it("elimina caracteres de control", () => {
    expect(sanitizeCommand("look\u0007 \u001b[31m", 300)).toEqual({
      ok: true,
      command: "look [31m",
    });
  });

  it("rechaza entradas vacías o solo con espacios", () => {
    expect(sanitizeCommand("   \n\t ", 300)).toEqual({ ok: false, error: "empty" });
  });

  it("rechaza entradas por encima del máximo sin truncarlas", () => {
    expect(sanitizeCommand("x".repeat(301), 300)).toEqual({ ok: false, error: "too_long" });
    expect(sanitizeCommand("x".repeat(300), 300)).toEqual({ ok: true, command: "x".repeat(300) });
  });
});
