import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, setCsrfToken } from "./api.js";

/** Respuesta JSON falsa para inspeccionar rutas y cuerpos enviados por la api. */
function mockFetch(response: unknown, status = 200) {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify(response), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const settingsView = {
  uiLanguage: "es",
  llm: {
    provider: "openai",
    baseUrl: "https://llm.example/v1",
    model: "model-x",
    timeoutMs: 15000,
    hasApiKey: true,
  },
  thresholds: {
    gameLangMinTextChars: 400,
    gameLangConfidence: 0.8,
    inputTranslationConfidence: 0.7,
  },
  quotas: { requestsPerMinute: 20, dailyTokenBudget: 1000000 },
};

describe("api: ajustes runtime (add-runtime-settings-dialog)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setCsrfToken("");
  });

  it("getMySettings hace GET /me/settings y devuelve la vista", async () => {
    const fetchMock = mockFetch(settingsView);
    const s = await api.getMySettings();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/me/settings");
    expect(init.method).toBe("GET");
    expect(s.llm.hasApiKey).toBe(true);
    expect(s.llm).not.toHaveProperty("apiKey");
  });

  it("updateMySettings envía el patch a PATCH /me/settings con la cabecera CSRF", async () => {
    setCsrfToken("tok");
    const fetchMock = mockFetch(settingsView);
    await api.updateMySettings({ llm: { model: "x" }, quotas: { requestsPerMinute: null } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/me/settings");
    expect(init.method).toBe("PATCH");
    expect((init.headers as Record<string, string>)["x-csrf-token"]).toBe("tok");
    expect(init.body).toBe(
      JSON.stringify({ llm: { model: "x" }, quotas: { requestsPerMinute: null } }),
    );
  });

  it("testLlmConnection envía los candidatos envueltos en el grupo llm; sin candidato envía un cuerpo vacío", async () => {
    const fetchMock = mockFetch({ ok: true });
    await api.testLlmConnection({ provider: "ollama", model: "gemma4:e2b" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/me/settings/llm/test");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ llm: { provider: "ollama", model: "gemma4:e2b" } }));

    fetchMock.mockClear();
    await api.testLlmConnection();
    const empty = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(empty[1].body).toBe("{}");
  });

  it("un error del servidor lanza ApiError con estado y código", async () => {
    mockFetch({ error: "invalid_settings" }, 400);
    await expect(api.updateMySettings({ llm: { timeoutMs: 0 } })).rejects.toEqual(
      new ApiError(400, "invalid_settings"),
    );
  });
});
