/**
 * Ciclo de save y restore de un turno con dfrotz (6.2).
 *
 * Save: se envía el verbo de guardar, se responde al diálogo con un nombre único dentro del
 * directorio -R, se leen los bytes, se validan contra la cabecera de la historia y se borra el
 * fichero. Restore: se escriben los bytes validados en -R y se arranca dfrotz con -L.
 *
 * Los bytes Quetzal son opacos: solo se comprueba la cabecera IFhd antes de entregarlos a dfrotz.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FILE_DIALOG_PROMPT, OVERWRITE_PROMPT } from "../game/file-dialog.js";
import type { ZHeader } from "../game/zheader.js";
import { checkSaveForStory } from "./quetzal.js";

/**
 * Crea el directorio de saves de una partida si no existe. Tras recrear el contenedor, /tmp se
 * vacía pero la partida sigue en Mongo: sin esto, restaurar o arrancar dfrotz falla (500 al editar).
 */
export async function ensureSaveDir(saveDir: string): Promise<void> {
  await mkdir(saveDir, { recursive: true });
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/** Nombre de fichero único por partida y turno: `<sesión>-<turno>.qzl`, sin separadores de ruta. */
export function uniqueSaveName(sessionId: string, turnNumber: number): string {
  if (!SESSION_ID_PATTERN.test(sessionId)) {
    throw new Error("identificador de sesión inválido para un nombre de fichero");
  }
  if (!Number.isInteger(turnNumber) || turnNumber < 0) {
    throw new Error("número de turno inválido para un nombre de fichero");
  }
  return `${sessionId}-${turnNumber}.qzl`;
}

/** Interfaz mínima del intérprete que necesita el save (permite probarlo sin dfrotz). */
export interface SavePort {
  send(line: string): Promise<{ output: string }>;
}

export type SaveFailure = "no_dialog" | "overwrite" | "not_written" | "invalid_save";

export type SaveResult =
  { ok: true; bytes: Uint8Array } | { ok: false; reason: SaveFailure; output: string };

export interface SaveOptions {
  port: SavePort;
  saveVerb: string;
  saveDir: string;
  fileName: string;
  story: ZHeader;
}

/**
 * Ejecuta el save de un turno. Siempre intenta borrar el fichero temporal, incluso si la
 * validación falla. Si el juego pide sobrescribir (no debería con nombre único), cancela el diálogo.
 */
export async function saveGame(opts: SaveOptions): Promise<SaveResult> {
  const path = join(opts.saveDir, opts.fileName);
  try {
    const opened = await opts.port.send(opts.saveVerb);
    if (!FILE_DIALOG_PROMPT.test(opened.output)) {
      return { ok: false, reason: "no_dialog", output: opened.output };
    }
    const answered = await opts.port.send(opts.fileName);
    if (OVERWRITE_PROMPT.test(answered.output)) {
      // Ya estamos en "Overwrite existing file?": basta responder "n" para cancelar.
      await opts.port.send("n").catch(() => undefined);
      return { ok: false, reason: "overwrite", output: answered.output };
    }

    let bytes: Uint8Array;
    try {
      bytes = await readWhenWritten(path);
    } catch {
      return { ok: false, reason: "not_written", output: answered.output };
    }
    const check = checkSaveForStory(bytes, opts.story);
    if (!check.ok) return { ok: false, reason: "invalid_save", output: answered.output };
    return { ok: true, bytes };
  } finally {
    await rm(path, { force: true });
  }
}

/** Tiempo máximo que se espera a que dfrotz cierre el fichero tras imprimir "Ok.". */
const WRITE_WAIT_MS = 2000;
const WRITE_POLL_MS = 50;

/**
 * Lee el fichero del save. dfrotz imprime "Ok." antes de cerrar el fichero, así que el turno
 * puede resolverse un instante antes de que los bytes estén completos en disco: se sondea hasta
 * WRITE_WAIT_MS. Si nunca aparece, se lanza el error de lectura.
 */
async function readWhenWritten(path: string): Promise<Uint8Array> {
  const deadline = Date.now() + WRITE_WAIT_MS;
  for (;;) {
    try {
      return new Uint8Array(await readFile(path));
    } catch (err) {
      if (Date.now() >= deadline) throw err;
      await new Promise((resolve) => setTimeout(resolve, WRITE_POLL_MS));
    }
  }
}

/**
 * Valida los bytes contra la historia y los escribe en -R para un restore con -L.
 * Lanza si la validación falla: un save que no supera IFhd no se entrega a dfrotz.
 */
export async function writeSaveForRestore(
  saveDir: string,
  fileName: string,
  bytes: Uint8Array,
  story: ZHeader,
): Promise<string> {
  const check = checkSaveForStory(bytes, story);
  if (!check.ok) throw new Error(`save no válido para esta historia: ${check.reason}`);
  const path = join(saveDir, fileName);
  await writeFile(path, bytes);
  return path;
}
