import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOpenAiCompatibleProvider } from "../src/llm/openai-compatible.js";
import { ProviderError } from "../src/llm/provider.js";

interface SeenBody {
  model: string;
  messages?: Array<{ role: string; content: string }>;
  response_format: { type: string; json_schema: { strict: boolean } };
}
interface SeenRequest {
  body: SeenBody;
  auth: string | undefined;
}
type Handler = (req: SeenRequest, res: import("node:http").ServerResponse) => void;

let server: Server;
let baseUrl: string;
let handler: Handler = () => undefined;

beforeAll(async () => {
  server = createServer((req, res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () =>
      handler({ body: JSON.parse(data || "{}"), auth: req.headers.authorization }, res),
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}/v1`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

function reply(content: unknown, usage = { total_tokens: 42 }) {
  return (_req: unknown, res: import("node:http").ServerResponse) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        choices: [
          { message: { content: typeof content === "string" ? content : JSON.stringify(content) } },
        ],
        usage,
      }),
    );
  };
}

const provider = (over: Partial<Parameters<typeof createOpenAiCompatibleProvider>[0]> = {}) =>
  createOpenAiCompatibleProvider({
    baseUrl,
    apiKey: "k-test",
    model: "m-test",
    timeoutMs: 2000,
    ...over,
  });

const ctx = { gameLanguage: "en", playerLanguage: "es", recentOutput: "You are in a room." };

describe("createOpenAiCompatibleProvider", () => {
  it("envía modelo, cabecera de autorización y esquema estructurado, y devuelve la traducción validada", async () => {
    let seen: SeenRequest | undefined;
    handler = (req, res) => {
      seen = req;
      reply({
        command: "open mailbox",
        sourceLanguage: "es",
        confidence: 0.93,
        ambiguous: false,
        alternatives: [],
      })(null, res);
    };
    const usages: number[] = [];
    const out = await provider({ onUsage: (t) => usages.push(t) }).translate("abre el buzón", ctx);
    expect(out).toEqual({
      command: "open mailbox",
      sourceLanguage: "es",
      confidence: 0.93,
      ambiguous: false,
      alternatives: [],
    });
    expect(seen?.auth).toBe("Bearer k-test");
    expect(seen?.body.model).toBe("m-test");
    expect(seen?.body.response_format.type).toBe("json_schema");
    expect(seen?.body.response_format.json_schema.strict).toBe(true);
    expect(usages).toEqual([42]);
  });

  it("rechaza una respuesta con JSON que no cumple el esquema", async () => {
    handler = reply({ command: "x", sourceLanguage: "spanish", confidence: 3, ambiguous: false });
    await expect(provider().translate("x", ctx)).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("rechaza contenido que no es JSON", async () => {
    handler = reply("esto no es json");
    await expect(provider().translate("x", ctx)).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("traduce un error HTTP en ProviderError http_error", async () => {
    handler = (_req, res) => {
      res.writeHead(500);
      res.end("boom");
    };
    const err = await provider()
      .translate("x", ctx)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as ProviderError).code).toBe("http_error");
    expect((err as ProviderError).status).toBe(500);
  });

  it("aplica el timeout y devuelve ProviderError timeout", async () => {
    handler = (_req, res) => {
      setTimeout(() => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
      }, 1500);
    };
    const err = await provider({ timeoutMs: 100 })
      .translate("x", ctx)
      .catch((e: unknown) => e);
    expect((err as ProviderError).code).toBe("timeout");
  });

  it("estiliza y devuelve mappings validados", async () => {
    handler = reply({
      text: "Ves un buzón.",
      mappings: [{ source: "mailbox", target: "buzón", category: "object", forms: [] }],
    });
    const out = await provider().styleTurn("You see a mailbox.", {
      uiLanguage: "es",
      gameLanguage: "en",
      glossary: [],
    });
    expect(out.text).toBe("Ves un buzón.");
    expect(out.mappings).toHaveLength(1);
  });

  it("el mensaje de sistema de estilización exige reescritura completa, nombra el idioma y acota mappings", async () => {
    let seen: SeenRequest | undefined;
    handler = (req, res) => {
      seen = req;
      reply({ text: "x", mappings: [] })(null, res);
    };
    await provider().styleTurn("raw output", {
      uiLanguage: "es",
      gameLanguage: "en",
      glossary: [{ source: "mailbox", target: "buzón", category: "object", forms: [] }],
    });
    const messages = seen?.body.messages ?? [];
    const system = messages.find((m) => m.role === "system")?.content ?? "";
    const user = messages.find((m) => m.role === "user")?.content ?? "";
    expect(system).toContain("Reescribe COMPLETA");
    expect(system).toContain("traduciéndola al español (código de idioma: es)");
    expect(system).toContain("sin resumir, omitir ni acortar");
    expect(system).toContain("si el glosario está vacío, devuelve mappings como lista vacía");
    expect(user).toContain("Salida cruda:\nraw output");
    expect(user).toContain("mailbox -> buzón");
  });

  it("sin clave no envía cabecera Authorization y con clave sí la envía", async () => {
    let seen: SeenRequest | undefined;
    handler = (req, res) => {
      seen = req;
      reply({ text: "x", mappings: [] })(null, res);
    };
    const styleCtx = { uiLanguage: "es", gameLanguage: "en", glossary: [] };
    const base = { baseUrl, model: "m-test", timeoutMs: 2000 };
    await createOpenAiCompatibleProvider(base).styleTurn("raw", styleCtx);
    expect(seen?.auth).toBeUndefined();
    await createOpenAiCompatibleProvider({ ...base, apiKey: "k-test" }).styleTurn("raw", styleCtx);
    expect(seen?.auth).toBe("Bearer k-test");
  });

  it("rechaza una estilización con categoría fuera de enumeración", async () => {
    handler = reply({
      text: "x",
      mappings: [{ source: "a", target: "b", category: "weather", forms: [] }],
    });
    await expect(
      provider().styleTurn("x", { uiLanguage: "es", gameLanguage: "en", glossary: [] }),
    ).rejects.toMatchObject({
      code: "invalid_response",
    });
  });
});
