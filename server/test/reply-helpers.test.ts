/**
 * Tests unitarios de las ayudas de respuesta HTTP compartidas (refactor-web-route-helpers):
 * secuencia SSE de turno/edición, curaduría de campos del manifiesto y validación → 400.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyReply } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createSerialQueue } from "../src/game/manifest.js";
import {
  curateManifestField,
  parseOrReply,
  streamTurnReply,
  type CurationParams,
  type Reply,
} from "../src/web/reply-helpers.js";

/** Respuesta falsa mínima: captura código/cuerpo y los eventos SSE escritos en el stream. */
function fakeReply() {
  const state = { status: 200, body: undefined as unknown };
  const events: Array<{ event: string; data: unknown }> = [];
  const reply = {
    hijack: () => undefined,
    raw: {
      writeHead: () => undefined,
      write: (chunk: string) => {
        const match = /^event: (\w+)\ndata: (.*)\n\n$/.exec(chunk);
        if (match) events.push({ event: match[1]!, data: JSON.parse(match[2]!) as unknown });
        return true;
      },
      end: () => undefined,
    },
    code: (status: number) => {
      state.status = status;
      return reply;
    },
    send: (body?: unknown) => {
      state.body = body;
      return reply;
    },
  };
  return { reply: reply as unknown as FastifyReply, state, events };
}

describe("streamTurnReply: secuencia SSE compartida (turno y edición)", () => {
  it("emite los tokens y cierra con turn + final", async () => {
    const { reply, events } = fakeReply();
    const result: Reply = { status: 200, body: { kind: "turn", ok: true } };
    await streamTurnReply(
      reply,
      async (onToken) => {
        onToken("Par");
        return result;
      },
      () => undefined,
    );
    expect(events.map((e) => e.event)).toEqual(["token", "turn", "final"]);
    expect(events[0]!.data).toEqual({ text: "Par" });
    expect(events[1]!.data).toEqual(result.body);
    expect(events[2]!.data).toEqual(result.body);
  });

  it("sin tokens reproduce el texto declarado en trozos antes de turn/final", async () => {
    const { reply, events } = fakeReply();
    await streamTurnReply(
      reply,
      async () => ({ status: 200, body: { kind: "turn" } }),
      () => "abc",
    );
    expect(events.map((e) => e.event)).toEqual(["token", "turn", "final"]);
    expect(events[0]!.data).toEqual({ text: "abc" });
  });

  it("con tokens enviados no reproduce trozos", async () => {
    const { reply, events } = fakeReply();
    await streamTurnReply(
      reply,
      async (onToken) => {
        onToken("x");
        return { status: 200, body: { kind: "turn" } };
      },
      () => "abc",
    );
    expect(events.map((e) => e.event)).toEqual(["token", "turn", "final"]);
  });

  it("un fallo informa por el evento error con el estado que se habría respondido", async () => {
    const { reply, events } = fakeReply();
    await streamTurnReply(
      reply,
      async () => ({ status: 409, body: { error: "busy" } }),
      () => "x",
    );
    expect(events.map((e) => e.event)).toEqual(["error"]);
    expect(events[0]!.data).toEqual({ error: "busy", status: 409 });
  });

  it("la excepción de la operación cierra con el error interno 500", async () => {
    const { reply, events } = fakeReply();
    await streamTurnReply(
      reply,
      async () => {
        throw new Error("boom");
      },
      () => "x",
    );
    expect(events.map((e) => e.event)).toEqual(["error"]);
    expect(events[0]!.data).toEqual({ error: "internal", message: "error interno", status: 500 });
  });
});

describe("curateManifestField: curaduría de campos del manifiesto", () => {
  let dir = "";
  afterEach(async () => {
    if (dir !== "") await rm(dir, { recursive: true, force: true });
    dir = "";
  });

  async function seed(stories: unknown[]): Promise<void> {
    dir = await mkdtemp(join(tmpdir(), "frotzia-curation-"));
    await writeFile(join(dir, "catalog.json"), JSON.stringify({ stories }, null, 2), "utf8");
  }

  async function readStories(): Promise<unknown[]> {
    const text = await readFile(join(dir, "catalog.json"), "utf8");
    return (JSON.parse(text) as { stories: unknown[] }).stories;
  }

  function curation(over: Partial<CurationParams>): CurationParams {
    return {
      queue: createSerialQueue(),
      storiesDir: dir,
      reloadCatalog: async () => undefined,
      gameId: "aisle",
      fileName: "Aisle.z5",
      field: "description",
      value: "",
      logLabel: "descripción",
      ...over,
    };
  }

  it("fusiona el campo en la entrada existente conservando el resto", async () => {
    await seed([{ file: "Aisle.z5", gameId: "aisle", title: "Aisle" }]);
    const { reply, state } = fakeReply();
    await curateManifestField(
      reply,
      curation({ field: "description", value: "Una casa junto al mar." }),
    );
    expect(state.body).toEqual({ gameId: "aisle", description: "Una casa junto al mar." });
    expect(await readStories()).toEqual([
      { file: "Aisle.z5", gameId: "aisle", title: "Aisle", description: "Una casa junto al mar." },
    ]);
  });

  it("el valor vacío borra la declaración de una entrada existente", async () => {
    await seed([{ file: "Aisle.z5", gameId: "aisle", description: "Vieja." }]);
    const { reply, state } = fakeReply();
    await curateManifestField(reply, curation({ field: "description", value: "" }));
    expect(state.body).toEqual({ gameId: "aisle", description: null });
    expect(await readStories()).toEqual([{ file: "Aisle.z5", gameId: "aisle" }]);
  });

  it("sin entrada previa y valor vacío no escribe nada", async () => {
    await seed([]);
    const { reply, state } = fakeReply();
    await curateManifestField(reply, curation({ field: "description", value: "" }));
    expect(state.body).toEqual({ gameId: "aisle", description: null });
    expect(await readStories()).toEqual([]);
  });

  it("introInputs: la lista vacía borra la declaración y la no vacía la escribe", async () => {
    await seed([{ file: "Aisle.z5", gameId: "aisle", introInputs: ["j", " "] }]);
    const first = fakeReply();
    await curateManifestField(
      first.reply,
      curation({ field: "introInputs", value: ["look"], logLabel: "introInputs" }),
    );
    expect(first.state.body).toEqual({ gameId: "aisle", introInputs: ["look"] });
    const second = fakeReply();
    await curateManifestField(
      second.reply,
      curation({ field: "introInputs", value: [], logLabel: "introInputs" }),
    );
    expect(second.state.body).toEqual({ gameId: "aisle", introInputs: null });
    expect(await readStories()).toEqual([{ file: "Aisle.z5", gameId: "aisle" }]);
  });

  it("un manifiesto ilegible responde 500 manifest_error sin escribir", async () => {
    dir = await mkdtemp(join(tmpdir(), "frotzia-curation-"));
    const raw = "{no json";
    await writeFile(join(dir, "catalog.json"), raw, "utf8");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { reply, state } = fakeReply();
      await curateManifestField(reply, curation({ value: "x" }));
      expect(state.status).toBe(500);
      expect(state.body).toEqual({
        error: "manifest_error",
        message: "catalog.json no es JSON válido",
      });
      expect(await readFile(join(dir, "catalog.json"), "utf8")).toBe(raw);
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe("parseOrReply: validación de esquema → 400", () => {
  const schema = z.object({ q: z.string().min(1) });

  it("devuelve los datos cuando el valor es válido", () => {
    const { reply, state } = fakeReply();
    const parsed = parseOrReply(schema, { q: "lamp" }, reply, {
      code: "invalid_request",
      message: "petición no válida",
    });
    expect(parsed).toEqual({ ok: true, data: { q: "lamp" } });
    expect(state.status).toBe(200);
  });

  it("envía el 400 con el código y el mensaje indicados", () => {
    const { reply, state } = fakeReply();
    const parsed = parseOrReply(schema, { q: "" }, reply, {
      code: "invalid_settings",
      message: "ajustes no válidos",
    });
    expect(parsed.ok).toBe(false);
    expect(state.status).toBe(400);
    expect(state.body).toEqual({ error: "invalid_settings", message: "ajustes no válidos" });
  });
});
