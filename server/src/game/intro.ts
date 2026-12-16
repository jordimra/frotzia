/**
 * Secuencia de introducción (design.md, D2).
 *
 * Algunos juegos no empiezan en un prompt de juego: muestran un menú (PuebloFantasma) o piden
 * una pulsación para continuar (Aisle). El catálogo declara esas entradas (`introInputs`) y el
 * servidor las envía, en orden, tras la introducción y antes de guardar el turno 0.
 *
 * La salida de las entradas se acumula con la introducción: el turno 0 muestra la escena de
 * inicio, no el menú.
 */

/** Interfaz mínima del intérprete que necesita la secuencia (permite probarla sin dfrotz). */
export interface IntroPort {
  send(line: string): Promise<{ output: string }>;
}

/** Error de creación: la introducción no alcanzó un estado en el que el guardado funcione. */
export class IntroNotReachedError extends Error {
  /** Salida acumulada hasta el fallo, para el log del servidor. */
  readonly output: string;

  constructor(output: string, message = "la introducción no alcanzó un prompt de juego") {
    super(message);
    this.name = "IntroNotReachedError";
    this.output = output;
  }
}

/**
 * Envía las entradas de introducción en orden y devuelve la salida de la secuencia.
 *
 * Sin entradas, la salida es la introducción (comportamiento de antes). Con entradas, el turno 0
 * muestra solo la escena de inicio: el menú que precedía a la secuencia no se acumula, para que
 * el jugador no lo vea. Si el intérprete se cierra durante la secuencia, el error se propaga: el
 * llamador lo mapea a `session_ended`.
 */
export async function runIntroSequence(
  port: IntroPort,
  intro: string,
  inputs: readonly string[],
): Promise<string> {
  if (inputs.length === 0) return intro;
  let output = "";
  for (const input of inputs) {
    const played = await port.send(input);
    output = joinOutputs(output, played.output);
  }
  return output;
}

/** Une dos bloques de salida con un salto de línea, sin dejar líneas vacías en los bordes. */
export function joinOutputs(...parts: readonly string[]): string {
  return parts
    .map((p) => p.trim())
    .filter((p) => p !== "")
    .join("\n");
}
