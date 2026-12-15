import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseZHeader } from "../src/game/zheader.js";

const here = dirname(fileURLToPath(import.meta.url));
const aisle = readFileSync(join(here, "..", "..", "fixtures", "stories", "Aisle.z5"));

describe("parseZHeader", () => {
  it("lee versión, release, serial y checksum de la historia de prueba", () => {
    const res = parseZHeader(aisle);
    expect(res).toEqual({
      ok: true,
      header: { version: 5, release: 1, serial: "990528", checksum: 0x9252 },
    });
  });

  it("rechaza buffers demasiado cortos", () => {
    expect(parseZHeader(aisle.subarray(0, 32))).toEqual({ ok: false, error: "too_short" });
  });

  it("rechaza versiones fuera de 1..8", () => {
    const bad = Buffer.from(aisle);
    bad[0] = 9;
    expect(parseZHeader(bad)).toEqual({ ok: false, error: "invalid_version" });
    bad[0] = 0;
    expect(parseZHeader(bad)).toEqual({ ok: false, error: "invalid_version" });
  });

  it("rechaza un serial con caracteres no imprimibles", () => {
    const bad = Buffer.from(aisle);
    bad[0x12] = 0x01;
    expect(parseZHeader(bad)).toEqual({ ok: false, error: "invalid_serial" });
  });
});
