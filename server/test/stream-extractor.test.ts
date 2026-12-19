import { describe, expect, it } from "vitest";
import { StyledTextExtractor } from "../src/style/stream-extractor.js";

function collector(): { extractor: StyledTextExtractor; tokens: string[] } {
  const tokens: string[] = [];
  return { extractor: new StyledTextExtractor((t) => tokens.push(t)), tokens };
}

describe("StyledTextExtractor (fix-styling-stream-and-validator)", () => {
  it("emite la prosa del campo text, no el JSON", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"text": "Hola mundo", "mappings": []}');
    expect(tokens).toEqual(["Hola mundo"]);
  });

  it("decodifica los escapes JSON", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"text": "sal\\to \\"cita\\" 5\\\\ 7 \\u00A1", "mappings": []}');
    expect(tokens).toEqual(['sal\to "cita" 5\\ 7 ¡']);
  });

  it("retiene las secuencias de escape partidas entre deltas", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"text": "a\\');
    expect(tokens).toEqual(["a"]);
    extractor.push("nb b\\u00");
    expect(tokens).toEqual(["a", "\nb b"]);
    extractor.push('A1 fin"}');
    expect(tokens).toEqual(["a", "\nb b", "¡ fin"]);
  });

  it("retiene la clave partida entre deltas", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"te');
    expect(tokens).toEqual([]);
    extractor.push('xt": "hola"}');
    expect(tokens).toEqual(["hola"]);
  });

  it("localiza la clave text aunque mappings vaya antes", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"mappings": [{"source": "lamp"}], "text": "Hola", "extra": 1}');
    expect(tokens).toEqual(["Hola"]);
  });

  it("tolera espacios entre la clave, los dos puntos y el valor", () => {
    const { extractor, tokens } = collector();
    extractor.push('{ "text" : "hola" }');
    expect(tokens).toEqual(["hola"]);
  });

  it("sin clave text no emite nada (conserva el fallback de replay)", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"mappings": []}');
    extractor.push('{"tex');
    expect(tokens).toEqual([]);
  });

  it("no emite tras cerrar la cadena", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"text": "Hola", "mappings": []}');
    extractor.push('{"text": "Otra cosa"}');
    expect(tokens).toEqual(["Hola"]);
  });

  it("una cadena vacía no emite", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"text": "", "mappings": []}');
    expect(tokens).toEqual([]);
  });

  it("emite la prosa disponible aunque la cadena aún no cierre", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"text": "sin cerrar');
    expect(tokens).toEqual(["sin cerrar"]);
  });

  it("un valor no string no emite", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"text": 5}');
    expect(tokens).toEqual([]);
  });

  it("un escape \\u malformado se salta sin emitir", () => {
    const { extractor, tokens } = collector();
    extractor.push('{"text": "a\\u00ZZ b"}');
    expect(tokens).toEqual(["a b"]);
  });

  it("los deltas vacíos son noop", () => {
    const { extractor, tokens } = collector();
    extractor.push("");
    extractor.push("");
    expect(tokens).toEqual([]);
  });
});
