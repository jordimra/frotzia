import { describe, expect, it } from "vitest";
import {
  createOllamaProvider,
  ollamaChatUrl,
  type OllamaProviderOptions,
} from "../src/llm/ollama-provider.js";
import { ProviderError } from "../src/llm/openai-compatible.js";

interface Seen {
  url: string;
  auth: string | null;
  body: {
    model: string;
    messages: Array<{ role: string; content: string }>;
    format: unknown;
    stream: boolean;
  };
}

function capture(respond: (seen: Seen) => Response | Promise<Response>): {
  fetchImpl: typeof fetch;
  seen: () => Seen | undefined;
} {
  let last: Seen | undefined;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    last = {
      url: String(input),
      auth: headers.get("authorization"),
      body: JSON.parse(String(init?.body)) as Seen["body"],
    };
    return respond(last);
  }) as typeof fetch;
  return { fetchImpl, seen: () => last };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function ndjsonResponse(lines: unknown[]): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) controller.enqueue(enc.encode(`${JSON.stringify(line)}\n`));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

function provider(fetchImpl: typeof fetch, over: Partial<OllamaProviderOptions> = {}) {
  return createOllamaProvider({
    baseUrl: "http://127.0.0.1:11434",
    model: "gemma4:e2b",
    timeoutMs: 2000,
    fetchImpl,
    ...over,
  });
}

const translateCtx = {
  gameLanguage: "en",
  playerLanguage: "es",
  recentOutput: "You see a mailbox.",
};
const styleCtx = { uiLanguage: "es", gameLanguage: "en", glossary: [] };

const translation = {
  command: "open mailbox",
  sourceLanguage: "es",
  confidence: 0.9,
  ambiguous: false,
  alternatives: [],
};

describe("ollamaChatUrl", () => {
  it("añade /api/chat a la raíz del servidor", () => {
    expect(ollamaChatUrl("http://127.0.0.1:11434")).toBe("http://127.0.0.1:11434/api/chat");
    expect(ollamaChatUrl("http://127.0.0.1:11434/")).toBe("http://127.0.0.1:11434/api/chat");
  });

  it("no duplica el sufijo si ya es la URL del endpoint", () => {
    expect(ollamaChatUrl("http://192.168.1.10:11434/api/chat")).toBe(
      "http://192.168.1.10:11434/api/chat",
    );
    expect(ollamaChatUrl("http://192.168.1.10:11434/api/chat/")).toBe(
      "http://192.168.1.10:11434/api/chat",
    );
  });
});

describe("createOllamaProvider: translate", () => {
  it("llama a /api/chat con format y sin cabecera de autorización si no hay clave", async () => {
    const c = capture(() =>
      jsonResponse({
        message: { content: JSON.stringify(translation) },
        done: true,
        prompt_eval_count: 120,
        eval_count: 45,
      }),
    );
    const usages: number[] = [];
    const out = await provider(c.fetchImpl, { onUsage: (t) => usages.push(t) }).translate(
      "abre el buzón",
      translateCtx,
    );
    expect(out).toEqual(translation);
    expect(c.seen()?.url).toBe("http://127.0.0.1:11434/api/chat");
    expect(c.seen()?.auth).toBeNull();
    expect(c.seen()?.body.model).toBe("gemma4:e2b");
    expect(c.seen()?.body.stream).toBe(false);
    expect(c.seen()?.body.format).toMatchObject({ type: "object" });
    expect(usages).toEqual([165]);
  });

  it("envía Bearer si se configuró clave y usa la URL completa sin duplicar /api/chat", async () => {
    const c = capture(() =>
      jsonResponse({ message: { content: JSON.stringify(translation) }, done: true }),
    );
    const usages: number[] = [];
    await provider(c.fetchImpl, {
      baseUrl: "http://192.168.1.10:11434/api/chat",
      apiKey: "k",
      onUsage: (t) => usages.push(t),
    }).translate("abre", translateCtx);
    expect(c.seen()?.url).toBe("http://192.168.1.10:11434/api/chat");
    expect(c.seen()?.auth).toBe("Bearer k");
    expect(usages).toEqual([0]);
  });

  it("contenido que no es JSON falla con invalid_response", async () => {
    const c = capture(() => jsonResponse({ message: { content: "no json" }, done: true }));
    await expect(provider(c.fetchImpl).translate("x", translateCtx)).rejects.toMatchObject({
      name: "ProviderError",
      code: "invalid_response",
    });
  });

  it("contenido fuera de esquema falla con invalid_response", async () => {
    const c = capture(() =>
      jsonResponse({
        message: { content: JSON.stringify({ ...translation, sourceLanguage: "spanish" }) },
        done: true,
      }),
    );
    await expect(provider(c.fetchImpl).translate("x", translateCtx)).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("respuesta sin contenido falla con invalid_response", async () => {
    const c = capture(() => jsonResponse({ done: true }));
    await expect(provider(c.fetchImpl).translate("x", translateCtx)).rejects.toBeInstanceOf(
      ProviderError,
    );
  });
});

describe("createOllamaProvider: styleTurn con streaming", () => {
  it("emite los tokens en orden, devuelve el resultado validado y contabiliza uso", async () => {
    const full = JSON.stringify({
      text: "Ves un buzón.",
      mappings: [{ source: "mailbox", target: "buzón", category: "object", forms: [] }],
    });
    const parts = [full.slice(0, 10), full.slice(10, 30), full.slice(30)];
    const c = capture(() =>
      ndjsonResponse([
        { message: { content: parts[0] }, done: false },
        { message: { content: "" }, done: false },
        { message: { content: parts[1] }, done: false },
        { message: { content: parts[2] }, done: true, prompt_eval_count: 80, eval_count: 20 },
      ]),
    );
    const tokens: string[] = [];
    const usages: number[] = [];
    const out = await provider(c.fetchImpl, { onUsage: (t) => usages.push(t) }).styleTurn(
      "You see a mailbox.",
      styleCtx,
      (t) => tokens.push(t),
    );
    expect(tokens).toEqual(parts);
    expect(out).toEqual({
      text: "Ves un buzón.",
      mappings: [{ source: "mailbox", target: "buzón", category: "object", forms: [] }],
    });
    expect(c.seen()?.body.stream).toBe(true);
    expect(usages).toEqual([100]);
  });

  it("un flujo truncado (sin done: true) falla con invalid_response", async () => {
    const c = capture(() =>
      ndjsonResponse([{ message: { content: '{"text":"hola"' }, done: false }]),
    );
    await expect(
      provider(c.fetchImpl).styleTurn("raw", styleCtx, () => undefined),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("un flujo cuyo contenido no cumple el esquema falla con invalid_response", async () => {
    const c = capture(() => ndjsonResponse([{ message: { content: '{"text": 3}' }, done: true }]));
    await expect(
      provider(c.fetchImpl).styleTurn("raw", styleCtx, () => undefined),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});

describe("createOllamaProvider: prompt de estilización", () => {
  it("el mensaje de sistema exige reescritura completa, nombra el idioma y acota mappings", async () => {
    const c = capture(() =>
      jsonResponse({ message: { content: '{"text":"x","mappings":[]}' }, done: true }),
    );
    await provider(c.fetchImpl).styleTurn("raw output", {
      uiLanguage: "es",
      gameLanguage: "en",
      glossary: [{ source: "mailbox", target: "buzón", category: "object", forms: [] }],
    });
    const messages = c.seen()?.body.messages ?? [];
    const system = messages.find((m) => m.role === "system")?.content ?? "";
    const user = messages.find((m) => m.role === "user")?.content ?? "";
    expect(system).toContain("Reescribe COMPLETA");
    expect(system).toContain("traduciéndola al español (código de idioma: es)");
    expect(system).toContain("sin resumir, omitir ni acortar");
    expect(system).toContain("si el glosario está vacío, devuelve mappings como lista vacía");
    expect(user).toContain("Salida cruda:\nraw output");
    expect(user).toContain("mailbox -> buzón");
  });
});

describe("createOllamaProvider: errores", () => {
  it("clasifica el timeout de AbortSignal como timeout", async () => {
    const fetchImpl = ((_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted.", "TimeoutError")),
        );
      })) as typeof fetch;
    await expect(
      provider(fetchImpl, { timeoutMs: 20 }).translate("x", translateCtx),
    ).rejects.toMatchObject({ code: "timeout" });
  });

  it("clasifica un fallo de conexión como network", async () => {
    const fetchImpl = (() => Promise.reject(new TypeError("fetch failed"))) as typeof fetch;
    await expect(provider(fetchImpl).translate("x", translateCtx)).rejects.toMatchObject({
      code: "network",
    });
  });

  it("clasifica una respuesta HTTP 404 como http_error", async () => {
    const c = capture(() => jsonResponse({ error: "model 'gemma4:e2b' not found" }, 404));
    const err = await provider(c.fetchImpl)
      .translate("x", translateCtx)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as ProviderError).code).toBe("http_error");
    expect((err as ProviderError).status).toBe(404);
    expect((err as ProviderError).message).toContain("404");
  });
});
