import { describe, expect, it } from "vitest";
import { splitSseEvents } from "./sse.js";

describe("splitSseEvents", () => {
  it("separa eventos completos y conserva el fragmento incompleto", () => {
    const parsed = splitSseEvents('event: token\ndata: {"text":"Hola"}\n\nevent: fin');
    expect(parsed.events).toEqual([{ event: "token", data: '{"text":"Hola"}' }]);
    expect(parsed.rest).toBe("event: fin");
  });

  it("acepta finales de línea CRLF y datos multilínea", () => {
    const parsed = splitSseEvents("event: final\r\ndata: a\r\ndata: b\r\n\r\n");
    expect(parsed.events).toEqual([{ event: "final", data: "a\nb" }]);
    expect(parsed.rest).toBe("");
  });

  it("un bloque sin datos no produce evento", () => {
    expect(splitSseEvents("event: ping\n\n").events).toEqual([]);
  });
});
