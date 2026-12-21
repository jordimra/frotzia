import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, streamEdit, streamIntro, streamTurn, type SessionDetail } from "../api.js";
import { dictFor } from "../i18n.js";
import { getSessionStreaming, setSessionStreaming } from "../session-prefs.js";
import { Conversation } from "./Conversation.js";

vi.mock("../api.js", async () => {
  const actual = await vi.importActual<typeof import("../api.js")>("../api.js");
  return {
    ...actual,
    api: { getSession: vi.fn(), postTurn: vi.fn(), editTurn: vi.fn(), updateSettings: vi.fn() },
    streamTurn: vi.fn(),
    streamIntro: vi.fn(),
    streamEdit: vi.fn(),
  };
});

const dict = dictFor("en");

function detailWith(turns: SessionDetail["turns"]): SessionDetail {
  return {
    id: "s1",
    gameId: "advent",
    playerLanguage: "auto",
    gameLanguage: "auto",
    effectiveGameLanguage: null,
    stylingEnabled: false,
    normalizationEnabled: true,
    savesSupported: true,
    readOnly: false,
    finished: false,
    status: "ready",
    activeTurn: turns.length - 1,
    turns,
  };
}

const base: SessionDetail["turns"] = [
  {
    number: 0,
    input: "",
    command: "",
    rawOutput: "Intro",
    styledOutput: null,
    fallbackReason: null,
  },
  {
    number: 1,
    input: "north",
    command: "north",
    rawOutput: "Forest",
    styledOutput: "Bosque",
    fallbackReason: null,
  },
  {
    number: 2,
    input: "look",
    command: "look",
    rawOutput: "<script>alert(1)</script>",
    styledOutput: null,
    fallbackReason: "validation_failed",
  },
];

beforeEach(() => {
  vi.mocked(api.getSession).mockResolvedValue(detailWith(base));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
});

async function open(): Promise<void> {
  render(<Conversation dict={dict} sessionId="s1" />);
  await screen.findByRole("textbox", { name: dict.inputPlaceholder });
}

function typeAndSend(text: string): void {
  fireEvent.change(screen.getByRole("textbox", { name: dict.inputPlaceholder }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

describe("Conversation: historial y render seguro (11.2, 11.5)", () => {
  it("muestra la salida estilizada y el aviso RAW en el turno con fallback", async () => {
    await open();
    expect(screen.getByText("Bosque")).toBeTruthy();
    expect(screen.getByText(dict.rawNotice)).toBeTruthy();
  });

  it("renderiza <script> como texto literal y no ejecuta nada", async () => {
    await open();
    expect(screen.getByText("<script>alert(1)</script>")).toBeTruthy();
    expect(document.querySelector("script")).toBeNull();
  });
});

describe("Conversation: envío (11.2)", () => {
  it("bloquea la entrada mientras la operación está en curso", async () => {
    vi.mocked(api.postTurn).mockReturnValue(new Promise(() => {}));
    await open();
    typeAndSend("take lamp");
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: dict.inputPlaceholder })).toHaveProperty(
        "disabled",
        true,
      ),
    );
    expect(screen.getByRole("button", { name: "Send" })).toHaveProperty("disabled", true);
  });

  it("un 409 informa de la operación en curso y conserva el texto escrito", async () => {
    vi.mocked(api.postTurn).mockRejectedValue(new ApiError(409, "busy"));
    await open();
    typeAndSend("take lamp");
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", dict.busy);
    expect(
      (screen.getByRole("textbox", { name: dict.inputPlaceholder }) as HTMLInputElement).value,
    ).toBe("take lamp");
  });

  it("la desambiguación muestra alternativas y al elegir una la envía sin añadir turno", async () => {
    vi.mocked(api.postTurn)
      .mockResolvedValueOnce({
        kind: "clarify",
        alternatives: [
          { command: "take lamp", display: "coger la lámpara" },
          { command: "take lantern", display: "coger el farol" },
        ],
      })
      .mockResolvedValueOnce({
        kind: "turn",
        ok: true,
        turnNumber: 3,
        rawOutput: "Taken.",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      });
    await open();
    typeAndSend("take l");
    const group = await screen.findByRole("group", { name: dict.alternatives });
    expect(vi.mocked(api.getSession)).toHaveBeenCalledTimes(1);
    // El botón muestra el display (idioma de escritura) y envía el command como entrada resuelta.
    fireEvent.click(within(group).getByRole("button", { name: "coger la lámpara" }));
    await waitFor(() =>
      expect(api.postTurn).toHaveBeenLastCalledWith("s1", "take lamp", false, true),
    );
  });
});

describe("Conversation: streaming (11.3)", () => {
  it("el texto provisional se sustituye por la salida validada final", async () => {
    vi.mocked(streamTurn).mockImplementation(async (_id, _input, h) => {
      h.onToken("Hel");
      h.onToken("lo");
      h.onFinal({
        kind: "turn",
        ok: true,
        turnNumber: 3,
        rawOutput: "Hello",
        styledOutput: "Hola",
        fallbackReason: null,
        notices: [],
      });
    });
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(detailWith(base))
      .mockResolvedValue(
        detailWith([
          ...base,
          {
            number: 3,
            input: "look",
            command: "look",
            rawOutput: "Hello",
            styledOutput: "Hola",
            fallbackReason: null,
          },
        ]),
      );
    await open();
    fireEvent.click(screen.getByRole("button", { name: dict.streaming }));
    typeAndSend("look");
    expect(await screen.findByText("Hola")).toBeTruthy();
    expect(screen.queryByText("Hel")).toBeNull();
    expect(document.querySelector(".provisional")).toBeNull();
  });

  it("con fallback el provisional se reemplaza por la salida cruda con aviso RAW", async () => {
    vi.mocked(streamTurn).mockImplementation(async (_id, _input, h) => {
      h.onToken("Hel");
      h.onFinal({
        kind: "turn",
        ok: true,
        turnNumber: 3,
        rawOutput: "Hello",
        styledOutput: null,
        fallbackReason: "provider_unavailable",
        notices: [],
      });
    });
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(detailWith(base))
      .mockResolvedValue(
        detailWith([
          ...base,
          {
            number: 3,
            input: "look",
            command: "look",
            rawOutput: "Hello",
            styledOutput: null,
            fallbackReason: "provider_unavailable",
          },
        ]),
      );
    await open();
    fireEvent.click(screen.getByRole("button", { name: dict.streaming }));
    typeAndSend("look");
    await waitFor(() => expect(screen.getAllByText(dict.rawNotice).length).toBeGreaterThan(0));
    expect(screen.getByText("Hello")).toBeTruthy();
    expect(screen.queryByText("Hel")).toBeNull();
  });

  it("alternar el streaming en medio de un turno no borra el provisional en curso", async () => {
    vi.mocked(api.getSession).mockResolvedValue(detailWith(base));
    vi.mocked(streamTurn).mockImplementation(async (_id, _input, h) => {
      h.onToken("Parcial");
      await new Promise(() => {}); // el turno nunca termina
    });
    await open();
    fireEvent.click(screen.getByRole("button", { name: dict.streaming }));
    typeAndSend("look");
    await waitFor(() => expect(screen.getByText("Parcial")).toBeTruthy());
    // El checkbox de streaming no depende de `busy`: alternarlo re-ejecuta los efectos de la
    // conversación, pero solo el terminal del stream de intro debe tocar el provisional
    // (fix-intro-stream-duplication, design.md D1).
    fireEvent.click(screen.getByRole("button", { name: dict.streaming }));
    expect(screen.getByText("Parcial")).toBeTruthy();
    expect(document.querySelector(".provisional")).not.toBeNull();
  });
});

describe("Conversation: indicador de progreso de estilización", () => {
  const styledDetail = (): SessionDetail => ({ ...detailWith(base), stylingEnabled: true });

  function indicator(): HTMLElement | null {
    return document.querySelector(".styling-progress");
  }

  async function openStyled(): Promise<void> {
    vi.mocked(api.getSession).mockResolvedValue(styledDetail());
    await open();
  }

  function enableStreaming(): void {
    fireEvent.click(screen.getByRole("button", { name: dict.streaming }));
  }

  it("aparece con contador en 0 al enviar con streaming y estilización activos", async () => {
    vi.mocked(streamTurn).mockImplementation(() => new Promise(() => {}));
    await openStyled();
    vi.useFakeTimers();
    enableStreaming();
    typeAndSend("look");
    const el = indicator();
    expect(el).not.toBeNull();
    expect(el?.getAttribute("role")).toBe("status");
    expect(el?.getAttribute("aria-live")).toBe("polite");
    expect(el?.querySelector("svg[aria-hidden]")).not.toBeNull();
    expect(el?.textContent).toContain(dict.styling);
    expect(el?.textContent).toContain(dict.elapsedSeconds);
    expect(el?.textContent).toContain("0s");
  });

  it("el contador se incrementa cada segundo mientras continúa la espera", async () => {
    vi.mocked(streamTurn).mockImplementation(() => new Promise(() => {}));
    await openStyled();
    vi.useFakeTimers();
    enableStreaming();
    typeAndSend("look");
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(indicator()?.textContent).toContain(`${dict.elapsedSeconds}: 3s`);
  });

  it("el contador vuelve a empezar en 0 en el turno siguiente", async () => {
    let finishFirst: (() => void) | null = null;
    vi.mocked(streamTurn)
      .mockImplementationOnce((_id, _input, h) => {
        return new Promise<void>((resolve) => {
          finishFirst = () => {
            h.onFinal({
              kind: "turn",
              ok: true,
              turnNumber: 3,
              rawOutput: "Hello",
              styledOutput: "Hola",
              fallbackReason: null,
              notices: [],
            });
            resolve();
          };
        });
      })
      .mockImplementation(() => new Promise(() => {}));
    await openStyled();
    vi.useFakeTimers();
    enableStreaming();
    typeAndSend("look");
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(indicator()?.textContent).toContain(`${dict.elapsedSeconds}: 2s`);
    // El primer turno termina y el indicador desaparece.
    await act(async () => {
      finishFirst?.();
    });
    expect(indicator()).toBeNull();
    // El turno siguiente reinicia el contador.
    typeAndSend("look");
    expect(indicator()?.textContent).toContain(`${dict.elapsedSeconds}: 0s`);
  });

  it("desaparece en cuanto llega texto provisional", async () => {
    vi.mocked(streamTurn).mockImplementation(async (_id, _input, h) => {
      h.onToken("Hel");
      return new Promise(() => {});
    });
    await openStyled();
    vi.useFakeTimers();
    enableStreaming();
    typeAndSend("look");
    expect(indicator()).toBeNull();
    expect(document.querySelector(".provisional")?.textContent).toBe("Hel");
  });

  it("desaparece al recibir el evento final", async () => {
    vi.mocked(streamTurn).mockImplementation(async (_id, _input, h) => {
      h.onFinal({
        kind: "turn",
        ok: true,
        turnNumber: 3,
        rawOutput: "Hello",
        styledOutput: "Hola",
        fallbackReason: null,
        notices: [],
      });
    });
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(styledDetail())
      .mockResolvedValue({
        ...styledDetail(),
        turns: [
          ...base,
          {
            number: 3,
            input: "look",
            command: "look",
            rawOutput: "Hello",
            styledOutput: "Hola",
            fallbackReason: null,
          },
        ],
      });
    await open();
    vi.useFakeTimers();
    enableStreaming();
    typeAndSend("look");
    vi.useRealTimers();
    expect(await screen.findByText("Hola")).toBeTruthy();
    expect(indicator()).toBeNull();
  });

  it("desaparece al recibir un error", async () => {
    vi.mocked(streamTurn).mockImplementation(async (_id, _input, h) => {
      h.onError(409, "busy");
    });
    await openStyled();
    vi.useFakeTimers();
    enableStreaming();
    typeAndSend("look");
    vi.useRealTimers();
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", dict.busy);
    expect(indicator()).toBeNull();
  });

  it("no hay indicador si el streaming está desactivado", async () => {
    vi.mocked(api.postTurn).mockReturnValue(new Promise(() => {}));
    await openStyled();
    typeAndSend("look");
    expect(indicator()).toBeNull();
  });

  it("no hay indicador si la estilización está desactivada", async () => {
    vi.mocked(api.getSession).mockResolvedValue(detailWith(base));
    vi.mocked(streamTurn).mockImplementation(() => new Promise(() => {}));
    await open();
    vi.useFakeTimers();
    enableStreaming();
    typeAndSend("look");
    expect(indicator()).toBeNull();
  });

  it("el toggle de streaming se conserva por partida en localStorage", async () => {
    vi.mocked(api.getSession).mockResolvedValue(detailWith(base));
    render(<Conversation dict={dict} sessionId="s1" />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    fireEvent.click(screen.getByRole("button", { name: dict.streaming }));
    expect(getSessionStreaming("s1")).toBe(true);
    cleanup();

    render(<Conversation dict={dict} sessionId="s2" />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    expect(screen.getByRole("button", { name: dict.streaming }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    cleanup();

    render(<Conversation dict={dict} sessionId="s1" />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    expect(screen.getByRole("button", { name: dict.streaming }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });
});

describe("Conversation: cabecera fusionada y toggles icono (redesign-main-layout, D1/D2)", () => {
  it("muestra el título en la cabecera única junto a los ajustes", async () => {
    render(<Conversation dict={dict} sessionId="s1" title="Mi aventura" />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    const title = document.querySelector(".app-title");
    expect(title?.textContent).toBe("Mi aventura");
    // La cabecera contiene título y ajustes: una sola cabecera en la conversación.
    const header = title?.closest("header");
    expect(header).not.toBeNull();
    expect(within(header!).getByRole("button", { name: dict.styling })).toBeTruthy();
    // Cabecera única: la conversación solo renderiza un <header>.
    expect(document.querySelectorAll("header")).toHaveLength(1);
  });

  it("sin título la cabecera no muestra .app-title", async () => {
    render(<Conversation dict={dict} sessionId="s1" />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    expect(document.querySelector(".app-title")).toBeNull();
  });

  it("muestra el control del panel solo cuando se indica", async () => {
    const onShowNav = vi.fn();
    render(<Conversation dict={dict} sessionId="s1" showNavToggle onShowNav={onShowNav} />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    fireEvent.click(screen.getByRole("button", { name: dict.games }));
    expect(onShowNav).toHaveBeenCalled();

    cleanup();
    render(<Conversation dict={dict} sessionId="s1" />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    expect(screen.queryByRole("button", { name: dict.games })).toBeNull();
  });

  it("los toggles de estilización, normalización y streaming son botones-icono con tooltip y aria-pressed", async () => {
    vi.mocked(api.updateSettings).mockResolvedValue({});
    // Tras cada cambio, la recarga devuelve la partida con el ajuste aplicado.
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(detailWith(base))
      .mockResolvedValueOnce({ ...detailWith(base), stylingEnabled: true })
      .mockResolvedValue({
        ...detailWith(base),
        stylingEnabled: true,
        normalizationEnabled: false,
      });
    render(<Conversation dict={dict} sessionId="s1" />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });

    const styling = screen.getByRole("button", { name: dict.styling });
    expect(styling).toHaveProperty("title", dict.styling);
    expect(styling.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(styling);
    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith("s1", { stylingEnabled: true }),
    );
    expect(styling.getAttribute("aria-pressed")).toBe("true");

    // La normalización viene activada por defecto (add-input-normalization, D2).
    const normalization = screen.getByRole("button", { name: dict.normalization });
    expect(normalization).toHaveProperty("title", dict.normalization);
    expect(normalization.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(normalization);
    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith("s1", { normalizationEnabled: false }),
    );
    expect(normalization.getAttribute("aria-pressed")).toBe("false");

    const streaming = screen.getByRole("button", { name: dict.streaming });
    expect(streaming).toHaveProperty("title", dict.streaming);
    expect(streaming.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(streaming);
    expect(streaming.getAttribute("aria-pressed")).toBe("true");
  });

  it("informa del estado ocupado con onBusyChange", async () => {
    const onBusyChange = vi.fn();
    vi.mocked(api.postTurn).mockReturnValue(new Promise(() => {})); // el turno nunca termina
    render(<Conversation dict={dict} sessionId="s1" onBusyChange={onBusyChange} />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    // En el montaje no se notifica (ya se arranca libre).
    expect(onBusyChange).not.toHaveBeenCalled();
    typeAndSend("look");
    await waitFor(() => expect(onBusyChange).toHaveBeenCalledWith(true));
  });
});

describe("Conversation: creación asíncrona de la partida (fix-new-game-startup-and-header-title)", () => {
  const creatingDetail = (): SessionDetail => ({
    ...detailWith([]),
    status: "creating",
    activeTurn: -1,
  });

  it("muestra el progreso y bloquea la entrada mientras la partida se crea", async () => {
    vi.mocked(api.getSession).mockResolvedValue(creatingDetail());
    vi.mocked(streamIntro).mockReturnValue(new Promise(() => {}));
    render(<Conversation dict={dict} sessionId="s1" />);
    expect(await screen.findByText(dict.creatingGame)).toBeTruthy();
    expect(screen.getByRole("textbox", { name: dict.inputPlaceholder })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByRole("button", { name: "Send" })).toHaveProperty("disabled", true);
  });

  it("el terminal final de la intro refresca la partida con el turno 0", async () => {
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(creatingDetail())
      .mockResolvedValue(detailWith(base));
    vi.mocked(streamIntro).mockImplementation(async (_id, _stream, h) => {
      h.onFinal({
        number: 0,
        input: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      });
    });
    render(<Conversation dict={dict} sessionId="s1" />);
    await waitFor(() => expect(api.getSession).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Intro")).toBeTruthy();
    expect(screen.queryByText(dict.creatingGame)).toBeNull();
  });

  it("el final de la intro con idioma detectado muestra el aviso con su mensaje legible", async () => {
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(creatingDetail())
      .mockResolvedValue(detailWith(base));
    vi.mocked(streamIntro).mockImplementation(async (_id, _stream, h) => {
      h.onFinal({
        number: 0,
        input: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
        notices: [{ code: "game_language_detected", severity: "info", activeTurn: 0 }],
      });
    });
    render(<Conversation dict={dict} sessionId="s1" />);
    await waitFor(() => expect(api.getSession).toHaveBeenCalledTimes(2));
    // El aviso se muestra con su mensaje legible (no el código crudo), con su turno de referencia.
    const notice = await screen.findByText(new RegExp(dict.noticeGameLanguageDetected));
    expect(notice.textContent).toContain("(0)");
    expect(screen.queryByText(/game_language_detected/)).toBeNull();
  });

  it("un fallo de preparación muestra el error de creación y bloquea la entrada", async () => {
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(creatingDetail())
      .mockResolvedValue({ ...creatingDetail(), status: "failed", statusError: "spawn_failed" });
    vi.mocked(streamIntro).mockImplementation(async (_id, _stream, h) => {
      h.onError(500, "spawn_failed");
    });
    render(<Conversation dict={dict} sessionId="s1" />);
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      dict.errorCreationFailed,
    );
    expect(screen.getByRole("textbox", { name: dict.inputPlaceholder })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("el terminal final sustituye el provisional sin duplicar la introducción", async () => {
    setSessionStreaming("s1", true);
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(creatingDetail())
      .mockResolvedValue(detailWith(base));
    vi.mocked(streamIntro).mockImplementation(async (_id, _stream, h) => {
      h.onToken("Intro");
      h.onFinal({
        number: 0,
        input: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      });
    });
    render(<Conversation dict={dict} sessionId="s1" />);
    // El turno 0 persistido sustituye al texto provisional: la introducción aparece una sola vez.
    await waitFor(() => expect(screen.getAllByText("Intro").length).toBe(1));
    expect(document.querySelector(".provisional")).toBeNull();
    expect(screen.queryByText(dict.creatingGame)).toBeNull();
  });

  it("el terminal de error retira el texto provisional de la intro", async () => {
    setSessionStreaming("s1", true);
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(creatingDetail())
      .mockResolvedValue({ ...creatingDetail(), status: "failed", statusError: "spawn_failed" });
    vi.mocked(streamIntro).mockImplementation(async (_id, _stream, h) => {
      h.onToken("Intro parcial");
      h.onError(500, "spawn_failed");
    });
    render(<Conversation dict={dict} sessionId="s1" />);
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      dict.errorCreationFailed,
    );
    expect(document.querySelector(".provisional")).toBeNull();
  });
});

describe("Conversation: edición (11.4)", () => {
  it("cancelar la advertencia no cambia la conversación", async () => {
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    const form = screen.getByRole("form", { name: "Edit 2" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Edit" }), {
      target: { value: "south" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(api.editTurn).not.toHaveBeenCalled();
    // La edición sigue abierta en el turno, con el texto escrito y sin enviar.
    expect((within(form).getByRole("textbox", { name: "Edit" }) as HTMLTextAreaElement).value).toBe(
      "south",
    );
  });

  it("confirmar envía la edición del turno", async () => {
    vi.mocked(api.editTurn).mockResolvedValue({
      turn: {
        kind: "turn",
        ok: true,
        turnNumber: 2,
        rawOutput: "",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      },
      notices: [],
    });
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    const form = screen.getByRole("form", { name: "Edit 2" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Edit" }), {
      target: { value: "south" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(api.editTurn).toHaveBeenCalledWith("s1", 2, "south"));
  });

  it("al confirmar oculta los turnos a descartar y muestra el spinner hasta el resultado", async () => {
    // fix-edit-turn-parity (D3): retiro optimista de los turnos posteriores + spinner de proceso.
    vi.mocked(api.editTurn).mockReturnValue(new Promise(() => {})); // la edición nunca termina
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    const form = screen.getByRole("form", { name: "Edit 2" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Edit" }), {
      target: { value: "south" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
    // El turno 2 (el editado) y su aviso RAW dejan de mostrarse; el turno 1 sigue.
    await waitFor(() => expect(screen.queryByText(dict.rawNotice)).toBeNull());
    expect(screen.getByText("Bosque")).toBeTruthy();
    const spinner = document.querySelector(".edit-progress");
    expect(spinner).not.toBeNull();
    expect(spinner).toHaveProperty("textContent", dict.editInProgress);
    expect(spinner?.getAttribute("role")).toBe("status");
  });

  it("con streaming la edición streamea provisional y el final lo sustituye", async () => {
    setSessionStreaming("s1", true);
    vi.mocked(streamEdit).mockImplementation(async (_id, _n, _input, h) => {
      h.onToken("Parcial");
      await new Promise((r) => setTimeout(r, 10));
      h.onFinal({
        turn: {
          kind: "turn",
          ok: true,
          turnNumber: 2,
          rawOutput: "Final",
          styledOutput: "Final estilado",
          fallbackReason: null,
          notices: [],
        },
        notices: [],
      });
    });
    vi.mocked(api.getSession)
      .mockResolvedValueOnce(detailWith(base))
      .mockResolvedValue(
        detailWith([
          ...base.slice(0, 2),
          {
            number: 2,
            input: "south",
            command: "south",
            rawOutput: "Final",
            styledOutput: "Final estilado",
            fallbackReason: null,
          },
        ]),
      );
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    const form = screen.getByRole("form", { name: "Edit 2" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Edit" }), {
      target: { value: "south" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
    // Mientras fluyen tokens: provisional visible y el spinner de edición retirado (D4).
    await waitFor(() => expect(screen.getByText("Parcial")).toBeTruthy());
    expect(document.querySelector(".provisional")).not.toBeNull();
    expect(document.querySelector(".edit-progress")).toBeNull();
    // El final sustituye el provisional y la recarga pinta el turno reejecutado.
    await waitFor(() => expect(screen.getByText("Final estilado")).toBeTruthy());
    expect(screen.queryByText("Parcial")).toBeNull();
    expect(document.querySelector(".provisional")).toBeNull();
  });

  it("un error de la edición restaura la conversación e informa", async () => {
    // fix-edit-turn-parity (D3): ante error el reload restaura el estado real y se muestra el error.
    setSessionStreaming("s1", true);
    vi.mocked(streamEdit).mockImplementation(async (_id, _n, _input, h) => {
      h.onError(500, "internal");
    });
    vi.mocked(api.getSession).mockResolvedValue(detailWith(base));
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    const form = screen.getByRole("form", { name: "Edit 2" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Edit" }), {
      target: { value: "south" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", dict.errorGeneric);
    // La conversación vuelve al estado vigente: el turno 2 y su aviso RAW reaparecen.
    await waitFor(() => expect(screen.getByText(dict.rawNotice)).toBeTruthy());
    expect(document.querySelector(".edit-progress")).toBeNull();
  });

  it("una edición ambigua muestra las alternativas sin recargar ni descartar turnos", async () => {
    // fix-edit-input-translation (D4): la desambiguación no aplica la edición; la partida no
    // cambió, así que no hay recarga y el spinner se libera.
    vi.mocked(api.editTurn).mockResolvedValue({
      kind: "clarify",
      alternatives: [
        { command: "open mailbox", display: "abrir el buzón" },
        { command: "open box", display: "abrir la caja" },
      ],
    });
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    const form = screen.getByRole("form", { name: "Edit 2" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Edit" }), {
      target: { value: "sur" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
    const group = await screen.findByRole("group", { name: dict.alternatives });
    expect(within(group).getByRole("button", { name: "abrir el buzón" })).toBeTruthy();
    expect(within(group).getByRole("button", { name: "abrir la caja" })).toBeTruthy();
    // Sin recarga (una sola carga inicial) y el turno 2 reaparece con su aviso RAW.
    expect(vi.mocked(api.getSession)).toHaveBeenCalledTimes(1);
    expect(screen.getByText(dict.rawNotice)).toBeTruthy();
    expect(document.querySelector(".edit-progress")).toBeNull();
  });

  it("una edición ambigua con streaming entrega la desambiguación en el final", async () => {
    setSessionStreaming("s1", true);
    vi.mocked(streamEdit).mockImplementation(async (_id, _n, _input, h) => {
      h.onFinal({
        kind: "clarify",
        alternatives: [
          { command: "open mailbox", display: "abrir el buzón" },
          { command: "open box", display: "abrir la caja" },
        ],
      });
    });
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    const form = screen.getByRole("form", { name: "Edit 2" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Edit" }), {
      target: { value: "sur" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
    const group = await screen.findByRole("group", { name: dict.alternatives });
    expect(within(group).getByRole("button", { name: "abrir la caja" })).toBeTruthy();
    expect(vi.mocked(api.getSession)).toHaveBeenCalledTimes(1);
    expect(screen.getByText(dict.rawNotice)).toBeTruthy();
    expect(document.querySelector(".provisional")).toBeNull();
    expect(document.querySelector(".edit-progress")).toBeNull();
  });
});

describe("Conversation: reinicio (11.4)", () => {
  it("/reiniciar pide confirmación y no llama al servidor si se cancela", async () => {
    await open();
    typeAndSend("/reiniciar");
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(api.postTurn).not.toHaveBeenCalled();
  });

  it("/reiniciar confirmado envía la confirmación al servidor", async () => {
    vi.mocked(api.postTurn).mockResolvedValue({ kind: "meta", command: "restart" });
    await open();
    typeAndSend("/reiniciar");
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm" }),
    );
    await waitFor(() => expect(api.postTurn).toHaveBeenCalledWith("s1", "/reiniciar", true, false));
  });
});

describe("Conversation: ajustes (11.5)", () => {
  it("cambiar playerLanguage llama a PATCH de ajustes", async () => {
    vi.mocked(api.updateSettings).mockResolvedValue({});
    await open();
    // Selector 1: idioma de escritura; selector 2: idioma del juego (add-session-game-language).
    fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "en" } });
    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith("s1", { playerLanguage: "en" }),
    );
  });

  it("cambiar el idioma del juego llama a PATCH de ajustes", async () => {
    vi.mocked(api.updateSettings).mockResolvedValue({});
    await open();
    fireEvent.change(screen.getAllByRole("combobox")[1]!, { target: { value: "es" } });
    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith("s1", { gameLanguage: "es" }),
    );
  });
});

describe("Conversation: visibilidad del idioma efectivo (show-effective-game-language-on-auto)", () => {
  /** Selector 2: idioma del juego (add-session-game-language). */
  const gameSelect = () => screen.getAllByRole("combobox")[1]!;

  it("con auto y idioma efectivo conocido la opción se muestra «auto (código)»", async () => {
    vi.mocked(api.getSession).mockResolvedValue({
      ...detailWith(base),
      effectiveGameLanguage: "es",
    });
    await open();
    expect(within(gameSelect()).getByText("auto (es)")).toBeTruthy();
    // La configuración guardada sigue siendo auto: el valor del selector no cambia.
    expect(gameSelect()).toHaveProperty("value", "auto");
  });

  it("con auto y idioma efectivo desconocido la opción se muestra solo «auto»", async () => {
    vi.mocked(api.getSession).mockResolvedValue(detailWith(base));
    await open();
    expect(within(gameSelect()).getByText("auto")).toBeTruthy();
    expect(within(gameSelect()).queryByText(/auto \(/)).toBeNull();
  });

  it("con idioma del juego configurado la opción auto no lleva sufijo", async () => {
    vi.mocked(api.getSession).mockResolvedValue({
      ...detailWith(base),
      gameLanguage: "es",
      effectiveGameLanguage: "es",
    });
    await open();
    expect(gameSelect()).toHaveProperty("value", "es");
    expect(within(gameSelect()).queryByText("auto (es)")).toBeNull();
  });
});

describe("Conversation: avisos (11.6)", () => {
  it("un aviso de contratiempo se muestra diferenciado y refleja el turno indicado", async () => {
    vi.mocked(api.postTurn).mockResolvedValue({
      kind: "turn",
      ok: true,
      turnNumber: 3,
      rawOutput: "Back.",
      styledOutput: "Volviste.",
      fallbackReason: null,
      notices: [{ code: "resumed_from_turn", severity: "warning", activeTurn: 2 }],
    });
    await open();
    typeAndSend("look");
    const notice = await screen.findByText(/resumed_from_turn/);
    expect(notice.className).toContain("notice-warning");
    expect(notice.textContent).toContain("(2)");
  });

  it("el aviso de entrada no normalizada muestra su texto traducido y el turno", async () => {
    vi.mocked(api.postTurn).mockResolvedValue({
      kind: "turn",
      ok: true,
      turnNumber: 2,
      rawOutput: "Back.",
      styledOutput: null,
      fallbackReason: null,
      notices: [{ code: "input_not_normalized", severity: "info", activeTurn: 1 }],
    });
    await open();
    typeAndSend("look");
    // add-input-normalization, D6: el código se traduce con la clave i18n del aviso.
    const notice = await screen.findByText(/could not be normalized/);
    expect(notice.textContent).toContain("(1)");
  });
});

describe("Conversation: juegos sin guardado (4b.6, 4b.8)", () => {
  it("muestra el aviso permanente de que la partida no se guarda", async () => {
    vi.mocked(api.getSession).mockResolvedValue({
      ...detailWith(base),
      savesSupported: false,
    });
    await open();
    expect(screen.getByText(dict.noSaveNotice)).toBeTruthy();
  });

  it("oculta el icono de editar en una partida sin guardado", async () => {
    vi.mocked(api.getSession).mockResolvedValue({
      ...detailWith(base),
      savesSupported: false,
    });
    await open();
    expect(screen.queryByRole("button", { name: dict.edit })).toBeNull();
  });

  it("una partida finalizada informa de que no puede continuarse", async () => {
    vi.mocked(api.getSession).mockResolvedValue({
      ...detailWith(base),
      finished: true,
    });
    await open();
    expect(screen.getByText(dict.errorSessionEnded)).toBeTruthy();
  });
});

describe("Conversation: partida archivada en solo lectura (add-session-archive, D3)", () => {
  it("oculta la entrada y el envío, muestra el aviso y deshabilita la edición", async () => {
    render(<Conversation dict={dict} sessionId="s1" readOnly />);
    // El historial se carga igual, pero sin campo de entrada ni botón de envío.
    await screen.findByText("Bosque");
    expect(screen.queryByRole("textbox", { name: dict.inputPlaceholder })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    expect(screen.getByText(dict.archivedReadOnly)).toBeTruthy();
    // La edición de mensajes queda deshabilitada: no hay botón de lápiz en los turnos.
    expect(screen.queryByRole("button", { name: dict.edit })).toBeNull();
  });

  it("sin readOnly la entrada y la edición siguen disponibles", async () => {
    await open();
    expect(screen.getByRole("textbox", { name: dict.inputPlaceholder })).toBeTruthy();
    // Un botón de edición por turno con entrada (el fixture base tiene dos).
    const editButtons = screen.getAllByRole("button", { name: dict.edit });
    expect(editButtons.length).toBe(2);
    // En dispositivos sin hover el icono de edición permanece visible
    // (fix-touch-action-visibility).
    expect(editButtons[0]!.className).toContain("no-hover:opacity-100");
    expect(screen.queryByText(dict.archivedReadOnly)).toBeNull();
  });
});

describe("Conversation: partida de juego deshabilitado (disable-games-from-admin, D7)", () => {
  it("muestra el aviso permanente en la cabecera y deshabilita la entrada", async () => {
    render(<Conversation dict={dict} sessionId="s1" gameDisabled />);
    // El aviso no depende de hover y convive con el historial.
    expect(await screen.findByText(dict.readOnlyNotice)).toBeTruthy();
    expect(screen.getByText("Bosque")).toBeTruthy();
    // A diferencia de las archivadas, el campo se muestra deshabilitado (no oculto).
    expect(screen.getByRole("textbox", { name: dict.inputPlaceholder })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByRole("button", { name: dict.send })).toHaveProperty("disabled", true);
  });

  it("oculta la edición de mensajes y no muestra el aviso de archivada", async () => {
    render(<Conversation dict={dict} sessionId="s1" gameDisabled />);
    await screen.findByText("Bosque");
    expect(screen.queryByRole("button", { name: dict.edit })).toBeNull();
    expect(screen.queryByText(dict.archivedReadOnly)).toBeNull();
  });
});

describe("Conversation: comando enviado junto a la edición (preserve-original-input, D4)", () => {
  it("muestra el comando cuando difiere de la entrada, con la visibilidad por hover del edit", async () => {
    vi.mocked(api.getSession).mockResolvedValue(
      detailWith([
        ...base,
        {
          number: 3,
          input: "mira el poster y luego elmacetero",
          command: "examine poster",
          rawOutput: "Hello",
          styledOutput: null,
          fallbackReason: null,
        },
      ]),
    );
    await open();
    const command = screen.getByText("examine poster");
    // Oculto hasta el hover; siempre visible sin soporte de hover, como el icono de edición.
    expect(command.className).toContain("opacity-0");
    expect(command.className).toContain("group-hover:opacity-100");
    expect(command.className).toContain("no-hover:opacity-100");
    // El title completo respalda el texto truncado.
    expect(command.getAttribute("title")).toBe("examine poster");
    // Junto al control de edición del mismo turno.
    const turn = command.closest("li");
    expect(turn).toBeTruthy();
    expect(within(turn!).getByRole("button", { name: dict.edit })).toBeTruthy();
  });

  it("no muestra comando adicional cuando coincide con la entrada", async () => {
    await open();
    // El fixture base tiene los turnos 1 y 2 con command == input: solo se muestra la entrada.
    expect(screen.getAllByText("north").length).toBe(1);
    expect(screen.getAllByText("look").length).toBe(1);
  });
});

describe("Conversation: lápiz de título en la cabecera (polish-conversation-ui)", () => {
  async function openWithTitle(
    title: string,
  ): Promise<ReturnType<typeof vi.fn<(t: string) => Promise<void>>>> {
    const onRenameTitle = vi.fn<(t: string) => Promise<void>>().mockResolvedValue(undefined);
    render(<Conversation dict={dict} sessionId="s1" title={title} onRenameTitle={onRenameTitle} />);
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    return onRenameTitle;
  }

  function pencil(): HTMLElement {
    return screen.getByRole("button", { name: dict.renameTitle });
  }

  function renameInput(): HTMLElement {
    return screen.getByRole("textbox", { name: dict.renameTitle });
  }

  it("el lápiz junto al título lleva visibilidad hover/foco y tooltip", async () => {
    await openWithTitle("Mi partida");
    const btn = pencil();
    expect(btn.getAttribute("title")).toBe(dict.renameTitle);
    expect(btn.className).toContain("opacity-0");
    expect(btn.className).toContain("group-hover:opacity-100");
    expect(btn.className).toContain("no-hover:opacity-100");
  });

  it("pulsar el lápiz abre la edición en línea prellenada con el título vigente", async () => {
    await openWithTitle("Mi partida");
    fireEvent.click(pencil());
    expect((renameInput() as HTMLInputElement).value).toBe("Mi partida");
  });

  it("Enter confirma y envía el título nuevo recortado", async () => {
    const onRenameTitle = await openWithTitle("Mi partida");
    fireEvent.click(pencil());
    const input = renameInput();
    fireEvent.change(input, { target: { value: "  Nueva partida  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(onRenameTitle).toHaveBeenCalledWith("Nueva partida"));
    expect(screen.queryByRole("textbox", { name: dict.renameTitle })).toBeNull();
  });

  it("Escape cancela y conserva el título sin enviar", async () => {
    const onRenameTitle = await openWithTitle("Mi partida");
    fireEvent.click(pencil());
    const input = renameInput();
    fireEvent.change(input, { target: { value: "Otra" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: dict.renameTitle })).toBeNull();
    expect(screen.getByText("Mi partida")).toBeTruthy();
    expect(onRenameTitle).not.toHaveBeenCalled();
  });

  it("un título vacío o igual al vigente no se envía (Enter y blur)", async () => {
    const onRenameTitle = await openWithTitle("Mi partida");
    fireEvent.click(pencil());
    let input = renameInput();
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByRole("textbox", { name: dict.renameTitle })).toBeNull();
    fireEvent.click(pencil());
    input = renameInput();
    fireEvent.change(input, { target: { value: "Mi partida" } });
    fireEvent.blur(input);
    expect(screen.queryByRole("textbox", { name: dict.renameTitle })).toBeNull();
    expect(onRenameTitle).not.toHaveBeenCalled();
  });

  it("el rechazo conserva el título e informa del error", async () => {
    const onRenameTitle = vi
      .fn<(t: string) => Promise<void>>()
      .mockRejectedValue(new Error("boom"));
    render(
      <Conversation dict={dict} sessionId="s1" title="Mi partida" onRenameTitle={onRenameTitle} />,
    );
    await screen.findByRole("textbox", { name: dict.inputPlaceholder });
    fireEvent.click(screen.getByRole("button", { name: dict.renameTitle }));
    const input = screen.getByRole("textbox", { name: dict.renameTitle });
    fireEvent.change(input, { target: { value: "Nueva" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Mi partida")).toBeTruthy();
  });
});
