import { describe, expect, it } from "vitest";
import { cancelSaveDialog, isFileDialog } from "../src/game/file-dialog.js";

describe("diálogos de fichero del juego (5.4)", () => {
  it("detecta el prompt de nombre de fichero", () => {
    expect(isFileDialog("Please enter a filename [Advent.qzl]: ")).toBe(true);
    expect(isFileDialog("You are in a forest.")).toBe(false);
  });

  it("cancela enviando '.' y 'n' y devuelve la salida final", async () => {
    const sent: string[] = [];
    const port = {
      async send(line: string) {
        sent.push(line);
        return { output: line === "." ? "Overwrite existing file?" : "Save failed." };
      },
    };
    await expect(cancelSaveDialog(port)).resolves.toBe("Save failed.");
    expect(sent).toEqual([".", "n"]);
  });

  it("si la respuesta no es la esperada, lanza para que el llamador termine la partida", async () => {
    const port = { send: async () => ({ output: "Ok." }) };
    await expect(cancelSaveDialog(port)).rejects.toThrow("no respondió como se esperaba");
  });
});
