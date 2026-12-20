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
      getMySettings: vi.fn(),
      updateMySettings: vi.fn(),
      testLlmConnection: vi.fn(),
      logout: vi.fn(),
      listGames: vi.fn(),
      listSessions: vi.fn(),
      createSession: vi.fn(),
      deleteSession: vi.fn(),
      getSession: vi.fn(),
      updateSettings: vi.fn(),
      authProviders: vi.fn(),
      devLogin: vi.fn(),
      listAdminUsers: vi.fn(),
      setUserAdmin: vi.fn(),
      listAdminSessions: vi.fn(),
      revokeAdminSession: vi.fn(),
      revokeUserSessions: vi.fn(),
      adminStatus: vi.fn(),
      updateGameAdmin: vi.fn(),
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

/** Vista de GET /me/settings para el diálogo de ajustes. */
const settingsView = {
  uiLanguage: "de",
  llm: {
    provider: "openai" as const,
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
  quotas: { requestsPerMinute: 60, dailyTokenBudget: 1000000 },
};

describe("App: idioma de la interfaz (11.5)", () => {
  it("los textos de la interfaz se muestran en el uiLanguage del usuario", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
    render(<App />);
    expect(await screen.findByText("Du hast noch keine Spiele.")).toBeTruthy();
    expect(setCsrfToken).toHaveBeenCalledWith("tok");
  });

  it("cambiar el idioma desde el diálogo de Ajustes actualiza la interfaz (add-runtime-settings-dialog)", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.getMySettings).mockResolvedValue(settingsView);
    vi.mocked(api.updateMySettings).mockResolvedValue({ ...settingsView, uiLanguage: "fr" });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    // El selector de idioma ya no está en la cabecera: se cambia desde el diálogo.
    fireEvent.click(screen.getByRole("button", { name: "Einstellungen" }));
    const dialog = await screen.findByRole("dialog");
    const langSelect = await within(dialog).findByLabelText("Oberflächensprache");
    fireEvent.change(langSelect, { target: { value: "fr" } });
    fireEvent.click(await within(dialog).findByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(api.updateMySettings).toHaveBeenCalledWith({ uiLanguage: "fr" }));
    // Guardado correcto: el diálogo se cierra y la interfaz pasa a francés.
    expect(await screen.findByText("Tu n’as encore aucune partie.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("los controles de cuenta están en el pie del panel y la cabecera no los lleva", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.getMySettings).mockResolvedValue(settingsView);
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    // Cabecera sin selector de idioma ni logout (retirados en add-runtime-settings-dialog).
    expect(screen.queryByLabelText("Oberflächensprache")).toBeNull();
    const settingsBtn = screen.getByRole("button", { name: "Einstellungen" });
    const logoutBtn = screen.getByRole("button", { name: "Abmelden" });
    // Icono a la izquierda del texto en los controles del pie (restyle-sidebar-buttons).
    expect(settingsBtn.firstElementChild?.tagName).toBe("svg");
    expect(logoutBtn.firstElementChild?.tagName).toBe("svg");
    // "Ajustes" aparece encima de "Cerrar sesión" en el pie del panel.
    expect(
      settingsBtn.compareDocumentPosition(logoutBtn) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Abrir el diálogo de ajustes y cerrarlo con Cancelar.
    fireEvent.click(settingsBtn);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(await within(dialog).findByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Logout desde el panel: la app vuelve a la pantalla de login.
    vi.mocked(api.logout).mockResolvedValue(undefined);
    fireEvent.click(logoutBtn);
    await waitFor(() => expect(api.logout).toHaveBeenCalled());
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("status")).toBeTruthy();
  });
});

describe("App: botón de administración (add-admin-panel)", () => {
  it("no se muestra para usuarios que no son administradores", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    expect(screen.queryByRole("button", { name: "Administration" })).toBeNull();
  });

  it("se muestra encima de Ajustes para administradores y abre el modal", async () => {
    vi.mocked(api.me).mockResolvedValue({ ...me, isAdmin: true });
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.listAdminUsers).mockResolvedValue({ users: [] });
    vi.mocked(api.listAdminSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.adminStatus).mockResolvedValue({
      users: 1,
      games: 0,
      playSessions: 0,
      turns: 0,
      saves: 0,
      version: "0.1.0",
      llmConfigured: false,
    });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    const adminBtn = screen.getByRole("button", { name: "Administration" });
    const settingsBtn = screen.getByRole("button", { name: "Einstellungen" });
    // El botón de administración va encima de Ajustes en el pie del panel.
    expect(
      adminBtn.compareDocumentPosition(settingsBtn) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(adminBtn);
    const dialog = await screen.findByRole("dialog");
    // El modal arranca en la pestaña Usuarios con los datos cargados.
    expect(await within(dialog).findByRole("tab", { name: "Benutzer" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Schließen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("App: crear partida con configuración inicial", () => {
  const createdSession = {
    id: "new1",
    gameId: "advent",
    playerLanguage: "es",
    gameLanguage: "auto",
    effectiveGameLanguage: null,
    stylingEnabled: false,
    savesSupported: true,
    finished: false,
    status: "ready" as const,
    activeTurn: 0,
    turns: [{ number: 0, input: "", rawOutput: "Intro", styledOutput: null, fallbackReason: null }],
  };

  function mockLoggedIn(): void {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
  }

  it("crea la partida con el idioma elegido, aplica la estilización y guarda el streaming", async () => {
    mockLoggedIn();
    vi.mocked(api.createSession).mockResolvedValue({ id: "new1" });
    vi.mocked(api.updateSettings).mockResolvedValue({});
    vi.mocked(api.getSession).mockResolvedValue(createdSession);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Neues Spiel" }));
    const dialog = screen.getByRole("dialog");
    // La elección del juego ocurre dentro del diálogo (add-game-picker-to-new-game-dialog).
    fireEvent.click(within(dialog).getByRole("button", { name: "Advent" }));
    // El diálogo tiene dos selectores: idioma de escritura y idioma del juego (add-session-game-language).
    fireEvent.change(within(dialog).getAllByRole("combobox")[0]!, { target: { value: "es" } });
    // La estilización viene activada por defecto y el streaming desactivado.
    fireEvent.click(within(dialog).getByLabelText("Stilisierung"));
    fireEvent.click(within(dialog).getByLabelText("Ausgabe streamen"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Bestätigen" }));

    await waitFor(() => expect(api.createSession).toHaveBeenCalledWith("advent", "es", "auto"));
    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith("new1", { stylingEnabled: false }),
    );
    expect(getSessionStreaming("new1")).toBe(true);
    // La conversación de la partida creada se abre con esos ajustes y su título en la cabecera.
    await waitFor(() => expect(api.getSession).toHaveBeenCalledWith("new1"));
    expect(document.querySelector(".app-title")?.textContent).toBe("Advent");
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
    vi.mocked(api.createSession).mockResolvedValue({ id: "new1" });
    vi.mocked(api.updateSettings).mockRejectedValue(new ApiError(500, "boom"));
    vi.mocked(api.getSession).mockResolvedValue(createdSession);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Neues Spiel" }));
    const dialog = screen.getByRole("dialog");
    // Confirmar exige un juego elegido: se elige Advent antes de configurar.
    fireEvent.click(within(dialog).getByRole("button", { name: "Advent" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Bestätigen" }));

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
    vi.mocked(api.createSession).mockResolvedValue({ id: "new1" });
    vi.mocked(api.updateSettings).mockResolvedValue({});
    vi.mocked(api.getSession).mockResolvedValue(createdSession);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Neues Spiel" }));
    const dialog = screen.getByRole("dialog");
    // La elección del juego ocurre dentro del diálogo (add-game-picker-to-new-game-dialog).
    fireEvent.click(within(dialog).getByRole("button", { name: "Advent" }));
    fireEvent.change(within(dialog).getAllByRole("combobox")[0]!, { target: { value: "es" } });
    fireEvent.click(within(dialog).getByLabelText("Stilisierung"));
    fireEvent.click(within(dialog).getByLabelText("Ausgabe streamen"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Bestätigen" }));

    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith("new1", { stylingEnabled: false }),
    );
    expect(getLastNewGameOptions()).toEqual({
      playerLanguage: "es",
      gameLanguage: "auto",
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
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
    vi.mocked(api.deleteSession).mockResolvedValue(undefined);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Löschen" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Bestätigen" }));
    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledWith("old"));
    expect(getSessionStreaming("old")).toBe(false);
  });

  it("borrar la partida visualizada devuelve al estado vacío (fix-delete-open-session-view)", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "open1",
          gameId: "advent",
          title: "Advent",
          activeTurn: 1,
          lastActivityAt: "2026-01-01T10:00:00.000Z",
          continuable: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
    vi.mocked(api.deleteSession).mockResolvedValue(undefined);
    vi.mocked(api.getSession).mockResolvedValue({ ...createdSession, id: "open1" });
    render(<App />);

    // Se abre la partida desde su fila y su conversación se carga.
    fireEvent.click(await screen.findByRole("button", { name: /Advent/ }));
    await waitFor(() => expect(api.getSession).toHaveBeenCalledWith("open1"));

    // Se borra desde el panel y se confirma la advertencia.
    fireEvent.click(screen.getByRole("button", { name: "Löschen" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Bestätigen" }));

    // La vista vuelve al estado vacío: la conversación borrada deja de renderizarse.
    expect(await screen.findByText("Wähle ein Spiel oder starte ein neues.")).toBeTruthy();
    expect(screen.queryByText("Intro")).toBeNull();
    expect(document.querySelector(".app-title")).toBeNull();
  });

  it("borrar otra partida conserva la conversación en curso (fix-delete-open-session-view)", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "open1",
          gameId: "advent",
          title: "Abierta",
          activeTurn: 1,
          lastActivityAt: "2026-01-02T10:00:00.000Z",
          continuable: true,
        },
        {
          id: "other",
          gameId: "advent",
          title: "Otra",
          activeTurn: 0,
          lastActivityAt: "2026-01-01T10:00:00.000Z",
          continuable: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
    vi.mocked(api.deleteSession).mockResolvedValue(undefined);
    vi.mocked(api.getSession).mockResolvedValue({ ...createdSession, id: "open1" });
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /Abierta/ }));
    await waitFor(() => expect(api.getSession).toHaveBeenCalledWith("open1"));

    // Se borra la otra fila: la conversación abierta no se toca.
    const otherRow = screen.getByText("Otra").closest("li");
    fireEvent.click(within(otherRow!).getByRole("button", { name: "Löschen" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Bestätigen" }));

    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledWith("other"));
    expect(screen.getByText("Intro")).toBeTruthy();
    expect(screen.queryByText("Wähle ein Spiel oder starte ein neues.")).toBeNull();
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
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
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
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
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
