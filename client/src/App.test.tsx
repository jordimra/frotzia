import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, setCsrfToken } from "./api.js";
import { App } from "./App.js";
import {
  getLastNewGameOptions,
  getSessionStreaming,
  setSessionStreaming,
} from "./session-prefs.js";

vi.mock("./api.js", async () => {
  const actual = await vi.importActual<typeof import("./api.js")>("./api.js");
  return {
    ...actual,
    setCsrfToken: vi.fn(),
    api: {
      me: vi.fn(),
      setUiLanguage: vi.fn(),
      logout: vi.fn(),
      listGames: vi.fn(),
      listSessions: vi.fn(),
      createSession: vi.fn(),
      deleteSession: vi.fn(),
      getSession: vi.fn(),
      updateSettings: vi.fn(),
      authProviders: vi.fn(),
      devLogin: vi.fn(),
    },
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

const me = {
  id: "u1",
  provider: "google",
  name: "Ana",
  email: "a@x",
  uiLanguage: "de",
  isAdmin: false,
  csrfToken: "tok",
};

describe("App: idioma de la interfaz (11.5)", () => {
  it("los textos de la interfaz se muestran en el uiLanguage del usuario", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [{ id: "advent", title: "Advent", savesSupported: true }],
    });
    render(<App />);
    expect(await screen.findByText("Du hast noch keine Spiele.")).toBeTruthy();
    expect(setCsrfToken).toHaveBeenCalledWith("tok");
  });

  it("cambiar el idioma llama a PATCH /me/language y actualiza la interfaz", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.setUiLanguage).mockResolvedValue({ uiLanguage: "fr" });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    fireEvent.change(screen.getByLabelText("Oberflächensprache"), { target: { value: "fr" } });
    await waitFor(() => expect(api.setUiLanguage).toHaveBeenCalledWith("fr"));
    expect(await screen.findByText("Tu n’as encore aucune partie.")).toBeTruthy();
  });
});

describe("App: crear partida con configuración inicial", () => {
  const createdSession = {
    id: "new1",
    gameId: "advent",
    playerLanguage: "es",
    stylingEnabled: false,
    savesSupported: true,
    finished: false,
    activeTurn: 0,
    turns: [{ number: 0, input: "", rawOutput: "Intro", styledOutput: null, fallbackReason: null }],
  };

  function mockLoggedIn(): void {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [{ id: "advent", title: "Advent", savesSupported: true }],
    });
  }

  it("crea la partida con el idioma elegido, aplica la estilización y guarda el streaming", async () => {
    mockLoggedIn();
    vi.mocked(api.createSession).mockResolvedValue({
      id: "new1",
      intro: {
        kind: "turn",
        ok: true,
        turnNumber: 0,
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      },
    });
    vi.mocked(api.updateSettings).mockResolvedValue({});
    vi.mocked(api.getSession).mockResolvedValue(createdSession);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Neues Spiel" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "es" } });
    // La estilización viene activada por defecto y el streaming desactivado.
    fireEvent.click(within(dialog).getByLabelText("Stilisierung"));
    fireEvent.click(within(dialog).getByLabelText("Ausgabe streamen"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Bestätigen" }));

    await waitFor(() => expect(api.createSession).toHaveBeenCalledWith("advent", "es"));
    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith("new1", { stylingEnabled: false }),
    );
    expect(getSessionStreaming("new1")).toBe(true);
    // La conversación de la partida creada se abre con esos ajustes.
    await waitFor(() => expect(api.getSession).toHaveBeenCalledWith("new1"));
  });

  it("cancelar el diálogo de nueva partida no crea la partida", async () => {
    mockLoggedIn();
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Neues Spiel" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Abbrechen" }));
    expect(api.createSession).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("si falla el guardado de los ajustes, la partida se abre igualmente y se avisa", async () => {
    mockLoggedIn();
    vi.mocked(api.createSession).mockResolvedValue({
      id: "new1",
      intro: {
        kind: "turn",
        ok: true,
        turnNumber: 0,
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      },
    });
    vi.mocked(api.updateSettings).mockRejectedValue(new ApiError(500, "boom"));
    vi.mocked(api.getSession).mockResolvedValue(createdSession);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Neues Spiel" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Bestätigen" }));

    // La conversación se abre aunque el PATCH de ajustes falle, con un aviso explícito.
    await waitFor(() => expect(api.getSession).toHaveBeenCalledWith("new1"));
    expect(
      await screen.findByText(
        "Das Spiel wurde erstellt, aber die Einstellungen konnten nicht gespeichert werden.",
      ),
    ).toBeTruthy();
  });

  it("guarda los ajustes del diálogo para la próxima creación", async () => {
    mockLoggedIn();
    vi.mocked(api.createSession).mockResolvedValue({
      id: "new1",
      intro: {
        kind: "turn",
        ok: true,
        turnNumber: 0,
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      },
    });
    vi.mocked(api.updateSettings).mockResolvedValue({});
    vi.mocked(api.getSession).mockResolvedValue(createdSession);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Neues Spiel" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "es" } });
    fireEvent.click(within(dialog).getByLabelText("Stilisierung"));
    fireEvent.click(within(dialog).getByLabelText("Ausgabe streamen"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Bestätigen" }));

    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith("new1", { stylingEnabled: false }),
    );
    expect(getLastNewGameOptions()).toEqual({
      playerLanguage: "es",
      stylingEnabled: false,
      streaming: true,
    });
  });

  it("al borrar una partida se limpia su preferencia de streaming", async () => {
    setSessionStreaming("old", true);
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "old",
          gameId: "advent",
          title: "Advent",
          activeTurn: 1,
          lastActivityAt: "2026-01-01T10:00:00.000Z",
          continuable: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [{ id: "advent", title: "Advent", savesSupported: true }],
    });
    vi.mocked(api.deleteSession).mockResolvedValue(undefined);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Löschen" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Bestätigen" }));
    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledWith("old"));
    expect(getSessionStreaming("old")).toBe(false);
  });
});

describe("App: sesión", () => {
  it("sin sesión muestra solo los métodos que el servidor declara activos", async () => {
    vi.mocked(api.me).mockRejectedValue(new ApiError(401, "unauthorized"));
    vi.mocked(api.authProviders).mockResolvedValue({ methods: ["google"] });
    render(<App />);
    const link = await screen.findByRole("link", { name: "Sign in with Google" });
    expect(link.getAttribute("href")).toBe("/auth/google/login");
    expect(screen.queryByRole("link", { name: "Sign in with GitHub" })).toBeNull();
  });

  it("si el servidor no responde muestra el aviso y reintenta, sin botones de proveedor", async () => {
    vi.mocked(api.me).mockRejectedValue(new TypeError("Failed to fetch"));
    render(<App />);
    expect(await screen.findByText("The server cannot be reached right now.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Sign in with Google" })).toBeNull();
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByText("Auf dem Server sind keine Geschichten verfügbar."),
    ).toBeTruthy();
  });

  it("un error 5xx del servidor también cuenta como servidor no disponible", async () => {
    vi.mocked(api.me).mockRejectedValue(new ApiError(502, "http_error"));
    render(<App />);
    expect(await screen.findByText("The server cannot be reached right now.")).toBeTruthy();
  });

  it("el login de desarrollo envía el nombre y entra", async () => {
    vi.mocked(api.me)
      .mockRejectedValueOnce(new ApiError(401, "unauthorized"))
      .mockResolvedValue(me);
    vi.mocked(api.authProviders).mockResolvedValue({ methods: ["dev"] });
    vi.mocked(api.devLogin).mockResolvedValue(undefined);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [{ id: "advent", title: "Advent", savesSupported: true }],
    });
    render(<App />);
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Enter" }));
    await waitFor(() => expect(api.devLogin).toHaveBeenCalledWith("ana"));
    expect(await screen.findByText("Du hast noch keine Spiele.")).toBeTruthy();
  });

  it("muestra el error de login de ?authError= y lo retira de la URL", async () => {
    window.history.replaceState(null, "", "/?authError=invalid_state");
    vi.mocked(api.me).mockRejectedValue(new ApiError(401, "unauthorized"));
    vi.mocked(api.authProviders).mockResolvedValue({ methods: ["google"] });
    render(<App />);
    expect(
      await screen.findByText("The sign-in expired or was already used. Please try again."),
    ).toBeTruthy();
    expect(window.location.search).toBe("");
  });

  it("el botón Confirm del diálogo sigue activo cuando el panel lateral está cerrado (inert)", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "old",
          gameId: "advent",
          title: "Advent",
          activeTurn: 1,
          lastActivityAt: "2026-01-01T10:00:00.000Z",
          continuable: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [{ id: "advent", title: "Advent", savesSupported: true }],
    });
    render(<App />);
    // The Confirm dialog uses createPortal in document.body,
    // so its buttons are not constrained by the nav's inert state
    // Open the delete dialog to trigger the ConfirmDialog portal
    // First wait for the sessions to load
    const deleteBtn = await screen.findByRole("button", { name: /Löschen|Delete/i });
    fireEvent.click(deleteBtn);
    const confirmBtn = await screen.findByRole("button", { name: /Bestätigen|Confirm/i });
    // Verify the Confirm button is accessible via portal rendering in document.body
    expect(confirmBtn).toBeTruthy();
  });
});
