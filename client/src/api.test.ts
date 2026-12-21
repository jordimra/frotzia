import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, setCsrfToken, streamEdit } from "./api.js";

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

describe("api: streamEdit (fix-edit-turn-parity)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setCsrfToken("");
  });

  const finalEvent = [
    'event: turn\ndata: {"ignored":true}\n\n',
    'event: final\ndata: {"turn":{"kind":"turn","ok":true,"turnNumber":2,"rawOutput":"r","styledOutput":null,"fallbackReason":null,"notices":[]},"notices":[]}\n\n',
  ].join("");

  it("entrega los tokens y el final del stream de edición", async () => {
    const body =
      'event: token\ndata: {"text":"Par"}\n\n' +
      'event: token\ndata: {"text":"cial"}\n\n' +
      finalEvent;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { headers: { "content-type": "text/event-stream" } })),
    );
    const events: string[] = [];
    await streamEdit("s1", 2, "south", {
      onToken: (t) => events.push(`token:${t}`),
      onFinal: (r) => events.push(`final:${"turn" in r ? r.turn.turnNumber : "clarify"}`),
      onError: (status, code) => events.push(`error:${status}:${code}`),
    });
    expect(events).toEqual(["token:Par", "token:cial", "final:2"]);
  });

  it("POSTea la edición con stream:true y la cabecera SSE; JSON ajeno al stream llega como final", async () => {
    setCsrfToken("tok");
    const editResult = {
      turn: {
        kind: "turn",
        ok: true,
        turnNumber: 2,
        rawOutput: "r",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      },
      notices: [],
    };
    const fetchMock = mockFetch(editResult);
    let final: unknown = null;
    await streamEdit("s1", 2, "south", {
      onToken: () => undefined,
      onFinal: (r) => {
        final = r;
      },
      onError: () => undefined,
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/sessions/s1/turns/2/edit");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["x-csrf-token"]).toBe("tok");
    expect((init.headers as Record<string, string>).accept).toBe("text/event-stream");
    expect(init.body).toBe(JSON.stringify({ input: "south", stream: true }));
    expect(final).toEqual(editResult);
  });

  it("un error HTTP previo al stream informa por onError", async () => {
    mockFetch({ error: "invalid_request" }, 400);
    let reported: string | null = null;
    await streamEdit("s1", 2, "south", {
      onToken: () => undefined,
      onFinal: () => undefined,
      onError: (status, code) => {
        reported = `${status}:${code}`;
      },
    });
    expect(reported).toBe("400:invalid_request");
  });

  it("el final del stream de edición puede ser la desambiguación de la entrada", async () => {
    // fix-edit-input-translation: una edición ambigua llega por el mismo canal (turn + final).
    const clarify = {
      kind: "clarify",
      alternatives: [
        { command: "open mailbox", display: "abrir el buzón" },
        { command: "open box", display: "abrir la caja" },
      ],
    };
    const body =
      `event: turn\ndata: ${JSON.stringify(clarify)}\n\n` +
      `event: final\ndata: ${JSON.stringify(clarify)}\n\n`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { headers: { "content-type": "text/event-stream" } })),
    );
    let final: unknown = null;
    await streamEdit("s1", 2, "sur", {
      onToken: () => undefined,
      onFinal: (r) => {
        final = r;
      },
      onError: () => undefined,
    });
    expect(final).toEqual(clarify);
  });

  it("api.editTurn entrega la desambiguación de la resolución", async () => {
    const clarify = {
      kind: "clarify",
      alternatives: [
        { command: "open mailbox", display: "abrir el buzón" },
        { command: "open box", display: "abrir la caja" },
      ],
    };
    mockFetch(clarify);
    await expect(api.editTurn("s1", 2, "sur")).resolves.toEqual(clarify);
  });
});

describe("api: creación de partida (add-session-game-language)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setCsrfToken("");
  });

  it("createSession envía el idioma del juego y la normalización elegidos", async () => {
    setCsrfToken("tok");
    const fetchMock = mockFetch({ id: "s1" });
    await api.createSession("advent", "es", "en", false);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/sessions");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(
      JSON.stringify({
        gameId: "advent",
        playerLanguage: "es",
        gameLanguage: "en",
        normalizationEnabled: false,
      }),
    );
  });
});
