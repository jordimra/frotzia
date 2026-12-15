import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseZHeader } from "../src/game/zheader.js";
import { checkSaveForStory, parseQuetzal } from "../src/save/quetzal.js";

const here = dirname(fileURLToPath(import.meta.url));
const aisle = readFileSync(join(here, "..", "..", "fixtures", "stories", "Aisle.z5"));
const header = (() => {
  const r = parseZHeader(aisle);
  if (!r.ok) throw new Error("cabecera de prueba inválida");
  return r.header;
})();

function chunk(id: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(id, 0, "latin1");
  head.writeUInt32BE(data.length, 4);
  const pad = data.length % 2 === 1 ? Buffer.alloc(1) : Buffer.alloc(0);
  return Buffer.concat([head, data, pad]);
}

/** Construye un save IFZS mínimo con IFhd coherente con la cabecera dada. */
function buildSave(
  opts: { release?: number; serial?: string; checksum?: number; extra?: Buffer[] } = {},
): Buffer {
  const ifhdData = Buffer.alloc(13);
  ifhdData.writeUInt16BE(opts.release ?? header.release, 0);
  ifhdData.write(opts.serial ?? header.serial, 2, "latin1");
  ifhdData.writeUInt16BE(opts.checksum ?? header.checksum, 8);
  ifhdData.writeUIntBE(0x4000, 10, 3);
  const body = Buffer.concat([
    Buffer.from("IFZS", "latin1"),
    chunk("IFhd", ifhdData),
    ...(opts.extra ?? [chunk("Stks", Buffer.from([1, 2, 3]))]),
  ]);
  const form = Buffer.alloc(8);
  form.write("FORM", 0, "latin1");
  form.writeUInt32BE(body.length, 4);
  return Buffer.concat([form, body]);
}

describe("parseQuetzal", () => {
  it("lee el chunk IFhd y lista los chunks sin interpretarlos", () => {
    const res = parseQuetzal(
      buildSave({ extra: [chunk("CMem", Buffer.from([9, 9])), chunk("Stks", Buffer.alloc(4))] }),
    );
    expect(res).toEqual({
      ok: true,
      ifhd: { release: 1, serial: "990528", checksum: 0x9252, pc: 0x4000 },
      chunkIds: ["IFhd", "CMem", "Stks"],
    });
  });

  it("rechaza ficheros que no son FORM/IFZS", () => {
    expect(parseQuetzal(Buffer.from("no es un save, en absoluto"))).toEqual({
      ok: false,
      error: "not_quetzal",
    });
  });

  it("rechaza saves sin chunk IFhd", () => {
    const form = Buffer.concat([Buffer.from("IFZS"), chunk("Stks", Buffer.alloc(2))]);
    const head = Buffer.alloc(8);
    head.write("FORM", 0, "latin1");
    head.writeUInt32BE(form.length, 4);
    expect(parseQuetzal(Buffer.concat([head, form]))).toEqual({ ok: false, error: "missing_ifhd" });
  });

  it("rechaza saves truncados", () => {
    const save = buildSave();
    expect(parseQuetzal(save.subarray(0, save.length - 5))).toEqual({
      ok: false,
      error: "truncated",
    });
  });

  it("rechaza un IFhd con longitud incorrecta", () => {
    const body = Buffer.concat([Buffer.from("IFZS"), chunk("IFhd", Buffer.alloc(7))]);
    const head = Buffer.alloc(8);
    head.write("FORM", 0, "latin1");
    head.writeUInt32BE(body.length, 4);
    expect(parseQuetzal(Buffer.concat([head, body]))).toEqual({ ok: false, error: "invalid_ifhd" });
  });
});

describe("checkSaveForStory", () => {
  it("acepta un save de la misma historia", () => {
    expect(checkSaveForStory(buildSave(), header)).toEqual({ ok: true });
  });

  it("rechaza un save de otro release", () => {
    expect(checkSaveForStory(buildSave({ release: 2 }), header)).toEqual({
      ok: false,
      reason: "release",
    });
  });

  it("rechaza un save de otro serial", () => {
    expect(checkSaveForStory(buildSave({ serial: "000000" }), header)).toEqual({
      ok: false,
      reason: "serial",
    });
  });

  it("rechaza un save con otro checksum", () => {
    expect(checkSaveForStory(buildSave({ checksum: 0x1234 }), header)).toEqual({
      ok: false,
      reason: "checksum",
    });
  });

  it("rechaza un save corrupto sin ejecutar la comparación", () => {
    expect(checkSaveForStory(Buffer.from("FORM....corrupt"), header)).toEqual({
      ok: false,
      reason: "not_quetzal",
    });
  });
});
