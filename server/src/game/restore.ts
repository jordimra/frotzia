/**
 * Arranque de dfrotz desde un save (restore con -L) compartido por rehidratación (6.4) y rollback (6.5).
 * Escribe los bytes validados en el directorio de saves, arranca el proceso y borra el temporal.
 */
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { dfrotzSaveArgs, Interpreter, type InterpreterLimits } from "./interpreter.js";
import type { LiveGame } from "./turn-engine.js";
import type { ZHeader } from "./zheader.js";
import { ensureSaveDir, uniqueSaveName, writeSaveForRestore } from "../save/save-cycle.js";

export interface RestoreOptions {
  readonly story: ZHeader;
  readonly storyPath: string;
  readonly dfrotzPath: string;
  readonly saveDir: string;
  readonly saveVerb: string;
  readonly limits: InterpreterLimits;
  readonly seed?: number;
  /** false en los juegos sin guardado: la partida no se puede rehidratar. */
  readonly savesSupported?: boolean;
}

/**
 * Lanza un proceso nuevo desde el save de `turnNumber`. Lanza si el save no supera la validación
 * IFhd (no se entrega a dfrotz) o si el arranque falla. No toca ningún proceso existente.
 */
export async function startFromSave(
  opts: RestoreOptions,
  sessionId: string,
  turnNumber: number,
  bytes: Uint8Array,
): Promise<LiveGame> {
  const fileName = uniqueSaveName(sessionId, turnNumber);
  await ensureSaveDir(opts.saveDir);
  await writeSaveForRestore(opts.saveDir, fileName, bytes, opts.story);
  try {
    const started = await Interpreter.start(
      {
        command: opts.dfrotzPath,
        args: dfrotzSaveArgs(opts.storyPath, fileName, opts.seed),
        cwd: opts.saveDir,
      },
      opts.limits,
    );
    return {
      interpreter: started.interpreter,
      story: opts.story,
      saveVerb: opts.saveVerb,
      saveDir: opts.saveDir,
      savesSupported: opts.savesSupported !== false,
    };
  } finally {
    // dfrotz ya leyó el fichero al arrancar; no debe quedar en el directorio.
    await rm(join(opts.saveDir, fileName), { force: true });
  }
}
