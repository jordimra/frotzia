import { describe, expect, it } from "vitest";
import { ollamaRootUrl, probeOllama } from "../src/llm/ollama-probe.js";

function tagsFetch(body: unknown, status = 200): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    expect(String(input)).toBe("http://127.0.0.1:11434/api/tags");
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

const base = "http://127.0.0.1:11434";

describe("ollamaRootUrl", () => {
  it("quita la barra final y el sufijo /api/chat", () => {
    expect(ollamaRootUrl("http://127.0.0.1:11434/")).toBe("http://127.0.0.1:11434");
    expect(ollamaRootUrl("http://127.0.0.1:11434/api/chat")).toBe("http://127.0.0.1:11434");
  });
});

describe("probeOllama", () => {
  it("ok cuando el modelo aparece en /api/tags", async () => {
    const r = await probeOllama({
      baseUrl: base,
      model: "gemma4:e2b",
      fetchImpl: tagsFetch({ models: [{ name: "llama3:8b" }, { name: "gemma4:e2b" }] }),
    });
    expect(r).toBe("ok");
  });

  it("ok cuando el nombre configurado sin etiqueta coincide con el sufijo :latest", async () => {
    const r = await probeOllama({
      baseUrl: base,
      model: "gemma4",
      fetchImpl: tagsFetch({ models: [{ name: "gemma4:latest" }] }),
    });
    expect(r).toBe("ok");
  });

  it("model_missing cuando el servidor responde sin ese modelo", async () => {
    const r = await probeOllama({
      baseUrl: base,
      model: "gemma4:e2b",
      fetchImpl: tagsFetch({ models: [{ name: "llama3:8b" }] }),
    });
    expect(r).toBe("model_missing");
  });

  it("unreachable cuando la conexión falla", async () => {
    const fetchImpl = (() => Promise.reject(new TypeError("fetch failed"))) as typeof fetch;
    expect(await probeOllama({ baseUrl: base, model: "x", fetchImpl })).toBe("unreachable");
  });

  it("unreachable cuando el timeout expira", async () => {
    const fetchImpl = ((_u: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener("abort", () =>
          rej(new DOMException("aborted", "TimeoutError")),
        );
      })) as typeof fetch;
    expect(
      await probeOllama({ baseUrl: base, model: "x", fetchImpl, timeoutMs: 20 }),
    ).toBe("unreachable");
  });

  it("unreachable cuando responde HTTP de error", async () => {
    expect(
      await probeOllama({ baseUrl: base, model: "x", fetchImpl: tagsFetch({}, 500) }),
    ).toBe("unreachable");
  });
});
