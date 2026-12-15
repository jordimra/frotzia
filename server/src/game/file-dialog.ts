/**
 * Detección y cancelación de diálogos de fichero iniciados por el juego (5.4).
 *
 * Comportamiento observado con dfrotz (docs/dfrotz-notes.md): el juego pregunta
 * "Please enter a filename [...]". Responder "." apunta a un directorio existente y el juego
 * pregunta "Overwrite existing file?". Responder "n" termina con "Save failed." sin crear
 * ningún fichero, y la partida continúa normal.
 */

export const FILE_DIALOG_PROMPT = /please enter a filename/i;
export const OVERWRITE_PROMPT = /overwrite existing file\?/i;

/** Indica si la salida de un turno abre un diálogo de fichero del juego. */
export function isFileDialog(output: string): boolean {
  return FILE_DIALOG_PROMPT.test(output);
}

/** Secuencia de respuestas que cancela un save sin crear ficheros. */
export const CANCEL_SAVE_DIALOG: readonly string[] = [".", "n"];

/** Interfaz mínima del intérprete que necesita la cancelación (permite probarla sin dfrotz). */
export interface DialogPort {
  send(line: string): Promise<{ output: string }>;
}

/**
 * Cancela un diálogo de save abierto por el juego. Devuelve la salida final del juego, o lanza
 * si la respuesta no corresponde al flujo esperado (en ese caso el llamador debe terminar la
 * partida, porque el protocolo no es fiable).
 */
export async function cancelSaveDialog(port: DialogPort): Promise<string> {
  const first = await port.send(CANCEL_SAVE_DIALOG[0] as string);
  if (!OVERWRITE_PROMPT.test(first.output)) {
    throw new Error("el diálogo de fichero no respondió como se esperaba al cancelar");
  }
  const second = await port.send(CANCEL_SAVE_DIALOG[1] as string);
  return second.output;
}
