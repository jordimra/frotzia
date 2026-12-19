import { describe, expect, it } from "vitest";
import type { LlmConfig } from "../src/config.js";
import { createProviderFor } from "../src/llm/create-provider.js";

const base: LlmConfig = {
  provider: "openai",
  baseUrl: "http://llm.example/v1",
  model: "model-x",
  apiKey: "k",
  timeoutMs: 2000,
  requestsPerMinute: 20,
  dailyTokenBudget: 1000,
};

interface Seen {
  url: string;
  body: Record<string, unknown>;
}

function fakeFetch(responseBody: unknown) {
  let last: Seen | undefined;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    last = { url: String(input), body: JSON.parse(String(init?.body)) as Record<string, unknown> };
    return new Response(JSON.stringify(responseBody), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { fetchImpl, seen: () => last };
}

const ctx = { gameLanguage: "en", playerLanguage: "es", recentOutput: "" };
const translation = {
  command: "open mailbox",
  sourceLanguage: "es",
  confidence: 0.9,
  ambiguous: false,
  alternatives: [],
};

describe("createProviderFor", () => {
  it("provider openai usa /chat/completions con response_format", async () => {
    const f = fakeFetch({
      choices: [{ message: { content: JSON.stringify(translation) } }],
      usage: { total_tokens: 10 },
    });
    const usages: number[] = [];
    await createProviderFor(base, { fetchImpl: f.fetchImpl, onUsage: (t) => usages.push(t) }).translate(
      "abre",
      ctx,
    );
    expect(f.seen()?.url).toBe("http://llm.example/v1/chat/completions");
    expect(f.seen()?.body.response_format).toBeDefined();
    expect(usages).toEqual([10]);
  });

  it("provider ollama usa /api/chat con format y sin clave", async () => {
    const f = fakeFetch({
      message: { content: JSON.stringify(translation) },
      done: true,
      prompt_eval_count: 7,
      eval_count: 3,
    });
    const usages: number[] = [];
    const ollama: LlmConfig = { ...base, provider: "ollama", baseUrl: "http://127.0.0.1:11434" };
    delete (ollama as { apiKey?: string }).apiKey;
    await createProviderFor(ollama, {
      fetchImpl: f.fetchImpl,
      onUsage: (t) => usages.push(t),
    }).translate("abre", ctx);
    expect(f.seen()?.url).toBe("http://127.0.0.1:11434/api/chat");
    expect(f.seen()?.body.format).toBeDefined();
    expect(usages).toEqual([10]);
  });

  it("openai sin clave es un error de programación", () => {
    const openai: LlmConfig = { ...base };
    delete (openai as { apiKey?: string }).apiKey;
    expect(() => createProviderFor(openai)).toThrow(/LLM_API_KEY/);
  });
});
