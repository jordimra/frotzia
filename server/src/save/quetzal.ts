/**
 * Validación de saves Quetzal (IFZS) frente a la cabecera de la historia.
 * Función pura: trata el resto de chunks (CMem, UMem, Stks...) como opacos.
 */
import type { ZHeader } from "../game/zheader.js";

export interface IfhdChunk {
  readonly release: number;
  readonly serial: string;
  readonly checksum: number;
  readonly pc: number;
}

export type QuetzalParseError = "not_quetzal" | "truncated" | "missing_ifhd" | "invalid_ifhd";

export type QuetzalParseResult =
  | { readonly ok: true; readonly ifhd: IfhdChunk; readonly chunkIds: readonly string[] }
  | { readonly ok: false; readonly error: QuetzalParseError };

export type SaveMismatch = "release" | "serial" | "checksum";

export type SaveCheck =
  { readonly ok: true } | { readonly ok: false; readonly reason: QuetzalParseError | SaveMismatch };

const IFHD_LENGTH = 13;

function readAscii(buf: Uint8Array, start: number, length: number): string {
  return Buffer.from(buf.subarray(start, start + length)).toString("latin1");
}

export function parseQuetzal(buf: Uint8Array): QuetzalParseResult {
  if (buf.length < 12 || readAscii(buf, 0, 4) !== "FORM" || readAscii(buf, 8, 4) !== "IFZS") {
    return { ok: false, error: "not_quetzal" };
  }
  const formLength = readU32(buf, 4);
  const end = 8 + formLength;
  if (formLength < 4 || end > buf.length) {
    return { ok: false, error: "truncated" };
  }

  let ifhd: IfhdChunk | undefined;
  const chunkIds: string[] = [];
  let pos = 12;
  while (pos < end) {
    if (pos + 8 > end) {
      return { ok: false, error: "truncated" };
    }
    const id = readAscii(buf, pos, 4);
    const length = readU32(buf, pos + 4);
    const dataStart = pos + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > end) {
      return { ok: false, error: "truncated" };
    }
    chunkIds.push(id);
    if (id === "IFhd" && ifhd === undefined) {
      if (length !== IFHD_LENGTH) {
        return { ok: false, error: "invalid_ifhd" };
      }
      ifhd = {
        release: (buf[dataStart] ?? 0) * 256 + (buf[dataStart + 1] ?? 0),
        serial: readAscii(buf, dataStart + 2, 6),
        checksum: (buf[dataStart + 8] ?? 0) * 256 + (buf[dataStart + 9] ?? 0),
        pc:
          ((buf[dataStart + 10] ?? 0) << 16) |
          ((buf[dataStart + 11] ?? 0) << 8) |
          (buf[dataStart + 12] ?? 0),
      };
    }
    // Los chunks de longitud impar van seguidos de un byte de relleno.
    pos = dataEnd + (length % 2);
  }

  if (ifhd === undefined) {
    return { ok: false, error: "missing_ifhd" };
  }
  return { ok: true, ifhd, chunkIds };
}

/** Comprueba que el save pertenece a la historia descrita por la cabecera. */
export function checkSaveForStory(save: Uint8Array, header: ZHeader): SaveCheck {
  const parsed = parseQuetzal(save);
  if (!parsed.ok) {
    return { ok: false, reason: parsed.error };
  }
  const { ifhd } = parsed;
  if (ifhd.release !== header.release) return { ok: false, reason: "release" };
  if (ifhd.serial !== header.serial) return { ok: false, reason: "serial" };
  if (ifhd.checksum !== header.checksum) return { ok: false, reason: "checksum" };
  return { ok: true };
}

function readU32(buf: Uint8Array, start: number): number {
  return (
    (buf[start] ?? 0) * 0x1000000 +
    (((buf[start + 1] ?? 0) << 16) | ((buf[start + 2] ?? 0) << 8) | (buf[start + 3] ?? 0))
  );
}
