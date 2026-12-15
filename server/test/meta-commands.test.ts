import { describe, expect, it } from "vitest";
import { parseMetaCommand } from "../src/game/meta-commands.js";

describe("parseMetaCommand", () => {
  it("reconoce comandos y alias sin distinguir mayúsculas ni espacios exteriores", () => {
    expect(parseMetaCommand(" /Deshacer ")).toEqual({ kind: "meta", command: "undo" });
    expect(parseMetaCommand("/undo")).toEqual({ kind: "meta", command: "undo" });
    expect(parseMetaCommand("/GUARDAR")).toEqual({ kind: "meta", command: "save" });
    expect(parseMetaCommand("/save")).toEqual({ kind: "meta", command: "save" });
    expect(parseMetaCommand("/reiniciar")).toEqual({ kind: "meta", command: "restart" });
    expect(parseMetaCommand("/restart")).toEqual({ kind: "meta", command: "restart" });
  });

  it("una entrada normal no es meta-comando", () => {
    expect(parseMetaCommand("mirar")).toEqual({ kind: "none" });
    expect(parseMetaCommand("guardar")).toEqual({ kind: "none" });
  });

  it("una barra con texto desconocido no se envía al juego: es unknown", () => {
    expect(parseMetaCommand("/foo")).toEqual({ kind: "unknown" });
    expect(parseMetaCommand("/guardar ahora")).toEqual({ kind: "unknown" });
  });
});
