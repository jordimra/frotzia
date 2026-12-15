/**
 * Lectura de la cabecera Z-machine (función pura, sin E/S).
 * Offsets según la especificación Z-machine: versión 0x00, release 0x02 (u16 BE),
 * serial 0x12 (6 bytes ASCII), checksum 0x1C (u16 BE).
 */
export interface ZHeader {
  readonly version: number;
  readonly release: number;
  readonly serial: string;
  readonly checksum: number;
}

export type ZHeaderError = "too_short" | "invalid_version" | "invalid_serial";

export type ZHeaderResult =
  | { readonly ok: true; readonly header: ZHeader }
  | { readonly ok: false; readonly error: ZHeaderError };

const HEADER_MIN_LENGTH = 0x40;

export function parseZHeader(buf: Uint8Array): ZHeaderResult {
  if (buf.length < HEADER_MIN_LENGTH) {
    return { ok: false, error: "too_short" };
  }
  const version = buf[0x00] ?? 0;
  if (version < 1 || version > 8) {
    return { ok: false, error: "invalid_version" };
  }
  const release = ((buf[0x02] ?? 0) << 8) | (buf[0x03] ?? 0);
  const serialBytes = buf.subarray(0x12, 0x18);
  if (serialBytes.some((b) => b < 0x20 || b > 0x7e)) {
    return { ok: false, error: "invalid_serial" };
  }
  const serial = Buffer.from(serialBytes).toString("ascii");
  const checksum = ((buf[0x1c] ?? 0) << 8) | (buf[0x1d] ?? 0);
  return { ok: true, header: { version, release, serial, checksum } };
}
