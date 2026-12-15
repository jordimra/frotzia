import { describe, expect, it } from "vitest";
import { createOpenAiCompatibleProvider } from "../src/llm/openai-compatible.js";

function sseResponse(chunks: unknown[], usageTotal?: number): Response {
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  void usageTotal;
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

describe("OpenAI-compatible: estilización en streaming (10.2)", () => {
  it("emite cada delta y devuelve el resultado validado al final", async () => {
    const chunks = [
      { choices: [{ delta: { content: '{"text":"Ho' } }] },
      { choices: [{ delta: { content: 'la","mappings":[]}' } }] },
      { choices: [], usage: { total_tokens: 42 } },
    ];
    const seen: string[] = [];
    const usage: number[] = [];
    const provider = createOpenAiCompatibleProvider({
      baseUrl: "http://llm.test/v1",
      apiKey: "k",
      model: "m",
      timeoutMs: 5000,
      onUsage: (t) => usage.push(t),
      fetchImpl: async () => sseResponse(chunks),
    });
    const out = await provider.styleTurn(
      "You are here.",
      { uiLanguage: "es", gameLanguage: "en", glossary: [] },
      (t) => seen.push(t),
    );
    expect(seen.join("")).toBe('{"text":"Hola","mappings":[]}');
    expect(out).toEqual({ text: "Hola", mappings: [] });
    expect(usage).toEqual([42]);
  });

  it("flujo truncado o JSON inválido: error del proveedor, nunca salida parcial", async () => {
    const provider = createOpenAiCompatibleProvider({
      baseUrl: "http://llm.test/v1",
      apiKey: "k",
      model: "m",
      timeoutMs: 5000,
      fetchImpl: async () => sseResponse([{ choices: [{ delta: { content: '{"text":' } }] }]),
    });
    await expect(
      provider.styleTurn(
        "x",
        { uiLanguage: "es", gameLanguage: "en", glossary: [] },
        () => undefined,
      ),
    ).rejects.toThrow();
  });
});
