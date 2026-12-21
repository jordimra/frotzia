import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, setCsrfToken, type GameItem, type Me, type SessionDetail } from "./api.js";
import { App } from "./App.js";
import { dictFor } from "./i18n.js";
import {
  getLastNewGameOptions,
  getSessionLastSeen,
  getSessionStreaming,
  setSessionStreaming,
} from "./session-prefs.js";
import {
  makeSessionSummary,
  MockIntersectionObserver,
  stubIntersectionObserver,
} from "./test-helpers.js";

vi.mock("./api.js", async () => {
  const { mockApiMethods } =
    await vi.importActual<typeof import("./test-helpers.js")>("./test-helpers.js");
  return mockApiMethods(
    {
      me: vi.fn(),
      setUiLanguage: vi.fn(),
      getMySettings: vi.fn(),
      updateMySettings: vi.fn(),
      testLlmConnection: vi.fn(),
      logout: vi.fn(),
      listGames: vi.fn(),
      listAdminGames: vi.fn(),
      setGameDisabled: vi.fn(),
      getGame: vi.fn(),
      listSessions: vi.fn(),
      searchSessions: vi.fn(),
      createSession: vi.fn(),
      deleteSession: vi.fn(),
      renameSession: vi.fn(),
      exportSessionSave: vi.fn(),
      importSessionSave: vi.fn(),
      getSession: vi.fn(),
      updateSettings: vi.fn(),
      setSessionArchived: vi.fn(),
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
    { setCsrfToken: vi.fn() },
  );
});

afterEach(() => {
  window.localStorage.clear();
});

const me = {
  id: "u1",
  provider: "google",
  name: "Ana",
  email: "a@x",
  avatarUrl: null,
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
          version: 5,
          release: 287,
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
    // Los controles de cuenta viven en el menú de la sección de usuario (redesign-main-layout, D6).
    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Einstellungen" }));
    const dialog = await screen.findByRole("dialog");
    const langSelect = await within(dialog).findByLabelText("Oberflächensprache");
    fireEvent.change(langSelect, { target: { value: "fr" } });
    fireEvent.click(await within(dialog).findByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(api.updateMySettings).toHaveBeenCalledWith({ uiLanguage: "fr" }));
    // Guardado correcto: el diálogo se cierra y la interfaz pasa a francés.
    expect(await screen.findByText("Tu n’as encore aucune partie.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("la sección de usuario muestra el nombre y los controles de cuenta viven en su menú (D6)", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.getMySettings).mockResolvedValue(settingsView);
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    // La sección de usuario muestra el nombre; sin etiqueta de administrador.
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.queryByText("Administrator")).toBeNull();
    // Ya no hay botones fijos de cuenta en el pie del panel.
    expect(screen.queryByRole("button", { name: "Einstellungen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Abmelden" })).toBeNull();
    // La cabecera no lleva controles de cuenta.
    expect(screen.queryByLabelText("Oberflächensprache")).toBeNull();

    // El menú abre con «Ajustes» y «Cerrar sesión» (sin «Administration» para no admin).
    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Einstellungen" })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "Abmelden" })).toBeTruthy();
    expect(within(menu).queryByRole("menuitem", { name: "Administration" })).toBeNull();
    // Icono a la izquierda del texto en los elementos del menú.
    expect(
      within(menu).getByRole("menuitem", { name: "Einstellungen" }).firstElementChild?.tagName,
    ).toBe("svg");

    // Abrir el diálogo de ajustes desde el menú y cerrarlo con Cancelar.
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Einstellungen" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(await within(dialog).findByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Logout desde el menú: la app vuelve a la pantalla de login con los métodos ya cargados
    // (regresión: sin volver a pedirlos, quedaba el estado «…» hasta pulsar F5).
    vi.mocked(api.logout).mockResolvedValue(undefined);
    vi.mocked(api.authProviders).mockResolvedValue({ methods: ["google", "github"] });
    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Abmelden" }));
    await waitFor(() => expect(api.logout).toHaveBeenCalled());
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(await screen.findByRole("link", { name: "Sign in with Google" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in with GitHub" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("el menú de usuario se cierra con Escape y con click fuera", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    expect(await screen.findByRole("menu")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    expect(await screen.findByRole("menu")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("App: acceso rápido y cabecera (redesign-main-layout, D1/D7)", () => {
  /** Detalle de sesión para montar la conversación en las pruebas de cabecera. */
  const sessionDetail = {
    id: "open1",
    gameId: "advent",
    playerLanguage: "es",
    gameLanguage: "auto",
    effectiveGameLanguage: null,
    stylingEnabled: false,
    normalizationEnabled: true,
    savesSupported: true,
    readOnly: false,
    finished: false,
    status: "ready" as const,
    activeTurn: 0,
    turns: [
      {
        number: 0,
        input: "",
        command: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
      },
    ],
  };

  it("«Buscar» junto al panel y «Biblioteca» debajo de «Nueva partida», ambos activos", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    // «Buscar» es un botón-icono junto al control del panel, activo con estado expandido
    // (add-global-search: el campo de búsqueda vive en el panel).
    const search = screen.getByRole("button", { name: "Suchen" });
    expect(search).toHaveProperty("disabled", false);
    expect(search.getAttribute("aria-expanded")).toBe("false");
    expect(search).toHaveProperty("title", "Suchen");
    // «Biblioteca» es un botón completo con el aspecto de «Nueva partida», justo debajo;
    // desde add-game-library también está activo.
    const library = screen.getByRole("button", { name: "Bibliothek" });
    expect(library).toHaveProperty("disabled", false);
    expect(library).toHaveProperty("title", "Bibliothek");
    const newGame = screen.getByRole("button", { name: "Neues Spiel" });
    expect(newGame.parentElement).toBe(library.parentElement);
    expect(library.className).toContain("text-left");
    // Mismo tono de texto que «Nueva partida».
    expect(library.className).toContain("text-zinc-800");
    expect(library.firstElementChild?.tagName).toBe("svg");
  });

  it("sin partida abierta la cabecera de la app solo aparece con el panel oculto y en móvil", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    // Panel abierto (ancho de prueba >= 768): no hay cabecera de la app.
    expect(document.querySelector("header")).toBeNull();
    // Al ocultar el panel aparece la cabecera con su control para reabrirlo. En escritorio el
    // minisidebar ya trae el toggle del panel, así que la cabecera se oculta a partir de md;
    // en móvil (donde el panel empieza cerrado) es la única vía de apertura del panel.
    fireEvent.click(screen.getByRole("button", { name: "Deine Spiele" }));
    const header = document.querySelector("header");
    expect(header).not.toBeNull();
    expect(header!.className).toContain("md:hidden");
    expect(within(header!).getByRole("button", { name: "Deine Spiele" })).toBeTruthy();
    // Su control reabre el panel (y la cabecera se desmonta al volver a abrirse).
    fireEvent.click(within(header!).getByRole("button", { name: "Deine Spiele" }));
    expect(screen.queryByRole("navigation")!.className).not.toContain("-translate-x-full");
    expect(document.querySelector("header")).toBeNull();
  });

  it("el panel superpuesto se ajusta al viewport y su contenido es fluido", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    const nav = screen.getByRole("navigation");
    // Abierto: el panel ocupa min(85vw, 340px) —nunca más que el viewport— y 340 px en
    // escritorio; su contenido interno es fluido (w-full), no una anchura fija (add-responsive-ui).
    expect(nav.className).toContain("w-[min(85vw,340px)]");
    expect(nav.className).toContain("md:w-[340px]");
    expect((nav.firstElementChild as HTMLElement).className).toContain("w-full");
    // Colapsado: desplazado fuera de la pantalla y, en escritorio, ancho cero.
    fireEvent.click(screen.getByRole("button", { name: "Deine Spiele" }));
    expect(nav.className).toContain("-translate-x-full");
    expect(nav.className).toContain("md:w-0");
  });

  it("al colapsar el panel, el minisidebar conserva el toggle, Nueva partida, Biblioteca y Usuario", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    // El panel abre colapsable con el control del panel (ancho de prueba >= 768).
    fireEvent.click(screen.getByRole("button", { name: "Deine Spiele" }));
    // El riel es el hermano siguiente del nav: sus botones duplican los del panel (que sigue
    // montado, oculto e inert), así que las consultas se acotan al riel.
    const rail = screen.getByRole("navigation").nextElementSibling as HTMLElement;
    // Oculto bajo md (el panel es allí una superposición) y visible en escritorio.
    expect(rail.className).toContain("hidden");
    expect(rail.className).toContain("md:flex");
    // El toggle del panel encabeza el riel: primer botón, encima de «Nueva partida».
    const railButtons = within(rail).getAllByRole("button");
    expect(railButtons[0]!.getAttribute("aria-label")).toBe("Deine Spiele");
    // «Nueva partida» del riel abre el diálogo de creación.
    fireEvent.click(within(rail).getByRole("button", { name: "Neues Spiel" }));
    expect(
      within(screen.getByRole("dialog")).getByRole("heading", { name: "Neues Spiel" }),
    ).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Abbrechen" }));
    // «Biblioteca» del riel abre la biblioteca.
    fireEvent.click(within(rail).getByRole("button", { name: "Bibliothek" }));
    expect(
      within(screen.getByRole("dialog")).getByRole("heading", { name: "Bibliothek" }),
    ).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Schließen" }));
    // El usuario del riel abre su menú con las mismas acciones que en el panel.
    fireEvent.click(within(rail).getByRole("button", { name: "Ana" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Einstellungen" })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "Abmelden" })).toBeTruthy();
    // El toggle del riel reabre el panel: el riel se desmonta y la cabecera colapsada también.
    fireEvent.click(railButtons[0]!);
    expect(screen.queryByRole("navigation")!.className).not.toContain("-translate-x-full");
    expect(document.querySelector("header")).toBeNull();
  });

  it("con partida abierta la cabecera la renderiza la conversación (cabecera única)", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "open1",
          gameId: "advent",
          title: "Abierta",
          activeTurn: 1,
          lastActivityAt: "2026-01-02T10:00:00.000Z",
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.getSession).mockResolvedValue({ ...sessionDetail, id: "open1" });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Abierta/ }));
    await waitFor(() => expect(api.getSession).toHaveBeenCalledWith("open1"));
    // Una sola cabecera, con el título de la partida.
    expect(document.querySelectorAll("header")).toHaveLength(1);
    expect(document.querySelector(".app-title")?.textContent).toBe("Abierta");
  });

  it("una partida de juego deshabilitado se abre en solo lectura con aviso (disable-games-from-admin)", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "off1",
          gameId: "advent",
          title: "Apagada",
          activeTurn: 1,
          lastActivityAt: "2026-01-02T10:00:00.000Z",
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: true,
          savesSupported: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.getSession).mockResolvedValue({ ...sessionDetail, id: "off1" });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Apagada/ }));
    // Aviso permanente en la cabecera (alemán: uiLanguage del fixture) y campo deshabilitado.
    expect(
      await screen.findByText("Das Spiel ist deaktiviert und die Partie ist nur lesbar."),
    ).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Befehl eingeben" })).toHaveProperty(
      "disabled",
      true,
    );
  });
});

describe("App: búsqueda global en un modal (move-search-to-modal)", () => {
  /** Juego del catálogo que coincide con la consulta «lamp». */
  const lampGame = {
    id: "lampworld",
    title: "Lamp World",
    savesSupported: true,
    version: 5,
    release: 1,
    gameLanguage: null,
    languageStatus: "pending",
    saveVerb: "save",
  };
  /** Partida devuelta por la búsqueda de partidas. */
  const lampHit = {
    id: "s1",
    gameId: "advent",
    title: "La lámpara",
    lastActivityAt: "2026-01-02T10:00:00.000Z",
    excerpt: "…la lámpara brilla en la cueva…",
  };
  /** Detalle de la partida para montar su conversación al abrirla. */
  const sessionDetail = {
    id: "s1",
    gameId: "advent",
    playerLanguage: "es",
    gameLanguage: "auto",
    effectiveGameLanguage: null,
    stylingEnabled: false,
    normalizationEnabled: true,
    savesSupported: true,
    readOnly: false,
    finished: false,
    status: "ready" as const,
    activeTurn: 0,
    turns: [
      {
        number: 0,
        input: "",
        command: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
      },
    ],
  };

  function mockLoggedIn(games: GameItem[]): void {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games });
  }

  it("«Buscar» abre un modal con el campo enfocado; Escape o re-clic cierran y limpian", async () => {
    mockLoggedIn([]);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Suchen" }));
    const dialog = screen.getByRole("dialog");
    const input = within(dialog).getByRole("searchbox", { name: "Suchen" });
    expect(screen.getByRole("button", { name: "Suchen" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
    // El campo se abre con el foco puesto (autoFocus) y el panel conserva su listado detrás.
    expect(document.activeElement).toBe(input);
    expect(screen.getByText("Du hast noch keine Spiele.")).toBeTruthy();
    fireEvent.change(input, { target: { value: "lamp" } });
    // Escape cierra el modal.
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    // Al reabrir, el campo vuelve vacío: la consulta vive en el modal y se descarta al montar.
    fireEvent.click(screen.getByRole("button", { name: "Suchen" }));
    expect(
      within(screen.getByRole("dialog")).getByRole("searchbox", { name: "Suchen" }),
    ).toHaveProperty("value", "");
    // Re-clic en «Buscar» también cierra.
    fireEvent.click(screen.getByRole("button", { name: "Suchen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Sin consulta activa no se consulta el endpoint.
    expect(api.searchSessions).not.toHaveBeenCalled();
  });

  it("un resultado de partida abre su conversación y cierra el modal", async () => {
    mockLoggedIn([lampGame]);
    vi.mocked(api.searchSessions).mockResolvedValue({ results: [lampHit] });
    vi.mocked(api.getSession).mockResolvedValue(sessionDetail);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Suchen" }));
    fireEvent.change(
      within(screen.getByRole("dialog")).getByRole("searchbox", { name: "Suchen" }),
      {
        target: { value: "lamp" },
      },
    );
    fireEvent.click(
      await within(screen.getByRole("dialog")).findByRole("button", { name: /La lámpara/ }),
    );
    // El modal se cierra y la conversación se abre con su título.
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(api.getSession).toHaveBeenCalledWith("s1"));
    expect(document.querySelector(".app-title")?.textContent).toBe("La lámpara");
  });

  it("un resultado de juego abre «Nueva partida» con el juego preseleccionado", async () => {
    mockLoggedIn([lampGame]);
    vi.mocked(api.searchSessions).mockResolvedValue({ results: [] });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Suchen" }));
    fireEvent.change(
      within(screen.getByRole("dialog")).getByRole("searchbox", { name: "Suchen" }),
      {
        target: { value: "lamp" },
      },
    );
    fireEvent.click(
      await within(screen.getByRole("dialog")).findByRole("button", { name: "Lamp World" }),
    );
    // El modal de búsqueda se cierra y se abre «Nueva partida» con el juego elegido ya marcado,
    // igual que el «Jugar» de la biblioteca (add-game-library, D3).
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Neues Spiel" })).toBeTruthy();
    // El nombre accesible de la entrada incluye sus datos (versión Z): se busca por regex.
    expect(
      within(dialog)
        .getByRole("button", { name: /Lamp World/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });
});

describe("App: biblioteca de juegos (add-game-library)", () => {
  const createdSession = {
    id: "new1",
    gameId: "aisle",
    playerLanguage: "auto",
    gameLanguage: "auto",
    effectiveGameLanguage: null,
    stylingEnabled: true,
    normalizationEnabled: true,
    savesSupported: false,
    readOnly: false,
    finished: false,
    status: "ready" as const,
    activeTurn: 0,
    turns: [
      {
        number: 0,
        input: "",
        command: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
      },
    ],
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
          version: 5,
          release: 287,
          gameLanguage: "en",
          languageStatus: "confirmed",
          saveVerb: "save",
        },
        {
          id: "aisle",
          title: "Aisle",
          savesSupported: false,
          version: 5,
          release: 1,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
  }

  it("«Biblioteca» abre el diálogo y en ventana estrecha cierra el panel", async () => {
    mockLoggedIn();
    render(<App />);
    // Timeout ampliado: la cadena me → loadList → render puede exceder el budget por defecto
    // (1000 ms) bajo contention de workers sin que haya regresión (estabilización de flakiness).
    await screen.findByText("Du hast noch keine Spiele.", undefined, { timeout: 3000 });
    const library = screen.getByRole("button", { name: "Bibliothek" });
    expect(library).toHaveProperty("disabled", false);
    fireEvent.click(library);
    // El diálogo lista el catálogo del servidor. Consulta sondeada tras la apertura (estabilización).
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Bibliothek" })).toBeTruthy();
    expect(within(dialog).getByText("Advent")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Schließen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Ventana estrecha: abrir la biblioteca cierra el panel como superposición (D9).
    Object.defineProperty(window, "innerWidth", { value: 500, configurable: true });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Bibliothek" }));
      const nav = screen.getByRole("navigation", { name: "Deine Spiele" });
      expect(nav.className).toContain("-translate-x-full");
      fireEvent.click(
        within(await screen.findByRole("dialog")).getByRole("button", { name: "Schließen" }),
      );
    } finally {
      Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
    }
  });

  it("«Jugar» abre «Nueva partida» preseleccionada; cancelar no crea partidas", async () => {
    mockLoggedIn();
    render(<App />);
    // Timeout ampliado por contention de workers (mismo motivo que en «Biblioteca…»).
    await screen.findByText("Du hast noch keine Spiele.", undefined, { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: "Bibliothek" }));
    // «Spielen: Aisle» cierra la biblioteca y abre la creación con el juego preseleccionado.
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Spielen: Aisle" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Bibliothek" })).toBeNull());
    const newGame = await screen.findByRole("dialog");
    expect(within(newGame).getByRole("heading", { name: "Neues Spiel" })).toBeTruthy();
    // El nombre accesible de la entrada incluye sus datos (versión Z): se busca por regex.
    expect(
      within(newGame).getByRole("button", { name: /Aisle/ }).getAttribute("aria-pressed"),
    ).toBe("true");
    // Cancelar la creación no crea partidas.
    fireEvent.click(within(newGame).getByRole("button", { name: "Abbrechen" }));
    expect(api.createSession).not.toHaveBeenCalled();
    // Confirmar sí crea la partida con el juego preseleccionado.
    vi.mocked(api.createSession).mockResolvedValue({ id: "new1" });
    vi.mocked(api.updateSettings).mockResolvedValue({});
    vi.mocked(api.getSession).mockResolvedValue(createdSession);
    fireEvent.click(screen.getByRole("button", { name: "Bibliothek" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Spielen: Aisle" }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Bestätigen" }),
    );
    await waitFor(
      () => expect(api.createSession).toHaveBeenCalledWith("aisle", "auto", "auto", true),
      { timeout: 3000 },
    );
  });
});

describe("App: ventana inicial (logotipo)", () => {
  it("muestra el logotipo encima del aviso de elección de partida", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    // El SVG vive en client/src/assets y se importa como módulo (URL con hash en el build).
    const logo = Array.from(document.querySelectorAll("img")).find((img) =>
      img.getAttribute("src")?.endsWith("frotzia.svg"),
    );
    expect(logo).toBeTruthy();
    // Encima del aviso: el texto lo sigue en el DOM.
    const aviso = screen.getByText("Wähle ein Spiel oder starte ein neues.");
    expect(logo!.compareDocumentPosition(aviso) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("App: avatar de usuario (add-user-avatar)", () => {
  const avatarUrl = "https://avatars.example/ana.png";

  async function renderApp(meValue: Me = me) {
    vi.mocked(api.me).mockResolvedValue(meValue);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
  }

  it("la sección de usuario muestra la imagen del avatar cuando /me informa avatarUrl", async () => {
    await renderApp({ ...me, avatarUrl });
    const button = screen.getByRole("button", { name: "Ana" });
    const img = button.querySelector("img");
    expect(img?.getAttribute("src")).toBe(avatarUrl);
    // La imagen es decorativa: el nombre accesible lo da el botón (label de usuario).
    expect(img?.getAttribute("alt")).toBe("");
  });

  it("el control de usuario del minirrail muestra la imagen con el panel colapsado", async () => {
    await renderApp({ ...me, avatarUrl });
    fireEvent.click(screen.getByRole("button", { name: "Deine Spiele" }));
    const rail = screen.getByRole("navigation").nextElementSibling as HTMLElement;
    const railUser = within(rail).getByRole("button", { name: "Ana" });
    expect(railUser.querySelector("img")?.getAttribute("src")).toBe(avatarUrl);
  });

  it("sin avatar la sección de usuario y el minirrail muestran el icono genérico", async () => {
    await renderApp();
    const button = screen.getByRole("button", { name: "Ana" });
    expect(button.querySelector("img")).toBeNull();
    expect(button.querySelector("svg")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Deine Spiele" }));
    const rail = screen.getByRole("navigation").nextElementSibling as HTMLElement;
    const railUser = within(rail).getByRole("button", { name: "Ana" });
    expect(railUser.querySelector("img")).toBeNull();
    expect(railUser.querySelector("svg")).toBeTruthy();
  });

  it("una imagen que falla al cargar conmuta al icono genérico", async () => {
    await renderApp({ ...me, avatarUrl });
    const button = screen.getByRole("button", { name: "Ana" });
    const img = button.querySelector("img");
    expect(img).toBeTruthy();
    fireEvent.error(img!);
    expect(button.querySelector("img")).toBeNull();
    expect(button.querySelector("svg")).toBeTruthy();
  });
});

describe("App: administración en el menú de usuario (add-admin-panel, redesign-main-layout D6)", () => {
  it("«Administration» no aparece en el menú para usuarios que no son administradores", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: "Administration" })).toBeNull();
  });

  it("la etiqueta «Administrator» y el menú con «Administration» solo aparecen para administradores", async () => {
    vi.mocked(api.me).mockResolvedValue({ ...me, isAdmin: true });
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.listAdminUsers).mockResolvedValue({ users: [] });
    vi.mocked(api.listAdminSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listAdminGames).mockResolvedValue({ games: [] });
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
    // Bajo el nombre, la etiqueta de administrador.
    expect(screen.getByText("Administrator")).toBeTruthy();

    // El nombre accesible del botón combina nombre y etiqueta: «Ana Administrator».
    fireEvent.click(screen.getByRole("button", { name: /Ana/ }));
    const menu = await screen.findByRole("menu");
    const adminItem = within(menu).getByRole("menuitem", { name: "Administration" });
    const settingsItem = within(menu).getByRole("menuitem", { name: "Einstellungen" });
    const logoutItem = within(menu).getByRole("menuitem", { name: "Abmelden" });
    // Orden del menú: Administración, Ajustes y Cerrar sesión.
    expect(
      adminItem.compareDocumentPosition(settingsItem) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      settingsItem.compareDocumentPosition(logoutItem) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // El item de administración abre el modal.
    fireEvent.click(adminItem);
    const dialog = await screen.findByRole("dialog");
    // El modal arranca en la pestaña Usuarios con los datos cargados.
    expect(await within(dialog).findByRole("tab", { name: "Benutzer" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Schließen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("deshabilitar un juego refresca el listado de partidas del panel lateral", async () => {
    const dict = dictFor("de");
    vi.mocked(api.me).mockResolvedValue({ ...me, isAdmin: true });
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "off1",
          gameId: "advent",
          title: "Apagada",
          activeTurn: 1,
          lastActivityAt: "2026-01-02T10:00:00.000Z",
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: 5,
          release: 287,
          gameLanguage: "en",
          languageStatus: "resolved",
          saveVerb: "save",
        },
      ],
    });
    vi.mocked(api.listAdminUsers).mockResolvedValue({ users: [] });
    vi.mocked(api.listAdminSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listAdminGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: 5,
          release: 287,
          gameLanguage: "en",
          languageStatus: "resolved",
          saveVerb: "save",
          disabled: false,
        },
      ],
    });
    vi.mocked(api.adminStatus).mockResolvedValue({
      users: 1,
      games: 1,
      playSessions: 1,
      turns: 0,
      saves: 0,
      version: "0.1.0",
      llmConfigured: false,
    });
    vi.mocked(api.setGameDisabled).mockResolvedValue({ gameId: "advent", disabled: true });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Ana/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Administration" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("tab", { name: dict.adminTabGames }));
    fireEvent.click(within(dialog).getByRole("button", { name: dict.disableGame }));
    const confirmDialog = await screen.findByRole("dialog", { name: dict.disableGame });
    fireEvent.click(within(confirmDialog).getByRole("button", { name: dict.confirm }));
    const input = within(confirmDialog).getByRole("textbox", {
      name: dict.disableGameConfirmPrompt,
    }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Advent" } });
    fireEvent.click(within(confirmDialog).getByRole("button", { name: dict.confirm }));
    await waitFor(() => expect(api.setGameDisabled).toHaveBeenCalledWith("advent", true));
    // El panel lateral se refresca: el listado se vuelve a pedir tras conmutar.
    await waitFor(() =>
      expect(vi.mocked(api.listSessions).mock.calls.length).toBeGreaterThanOrEqual(2),
    );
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
    normalizationEnabled: true,
    savesSupported: true,
    readOnly: false,
    finished: false,
    status: "ready" as const,
    activeTurn: 0,
    turns: [
      {
        number: 0,
        input: "",
        command: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
      },
    ],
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
          version: 5,
          release: 287,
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
    // La elección del juego ocurre dentro del diálogo (add-game-picker-to-new-game-dialog). El
    // catálogo llega con loadList, asíncrono respecto a la detección del diálogo: consulta sondeada.
    fireEvent.click(await within(dialog).findByRole("button", { name: /Advent/ }));
    // El diálogo tiene dos selectores: idioma de escritura y idioma del juego (add-session-game-language).
    fireEvent.change(within(dialog).getAllByRole("combobox")[0]!, { target: { value: "es" } });
    // La estilización viene activada por defecto y el streaming desactivado.
    fireEvent.click(within(dialog).getByLabelText("Stilisierung"));
    fireEvent.click(within(dialog).getByLabelText("Ausgabe streamen"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Bestätigen" }));

    await waitFor(() =>
      expect(api.createSession).toHaveBeenCalledWith("advent", "es", "auto", true),
    );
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
    // Confirmar exige un juego elegido: se elige Advent antes de configurar. El catálogo llega
    // con loadList, asíncrono respecto a la detección del diálogo: consulta sondeada.
    fireEvent.click(await within(dialog).findByRole("button", { name: /Advent/ }));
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
    // La elección del juego ocurre dentro del diálogo (add-game-picker-to-new-game-dialog). El
    // catálogo llega con loadList, asíncrono respecto a la detección del diálogo: consulta sondeada.
    fireEvent.click(await within(dialog).findByRole("button", { name: /Advent/ }));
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
      normalizationEnabled: true,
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
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: 5,
          release: 287,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
    vi.mocked(api.deleteSession).mockResolvedValue(undefined);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Partimenü" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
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
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: 5,
          release: 287,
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

    // Se borra desde el panel (menú de la fila) y se confirma la advertencia.
    fireEvent.click(screen.getByRole("button", { name: "Partimenü" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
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
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
        {
          id: "other",
          gameId: "advent",
          title: "Otra",
          activeTurn: 0,
          lastActivityAt: "2026-01-01T10:00:00.000Z",
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: 5,
          release: 287,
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

    // Se borra la otra fila (menú de la fila): la conversación abierta no se toca.
    const otherRow = screen.getByText("Otra").closest("li");
    fireEvent.click(within(otherRow!).getByRole("button", { name: "Partimenü" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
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
          version: 5,
          release: 287,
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
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
      ],
    });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: 5,
          release: 287,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
    render(<App />);
    // El menú de fila y el Confirm dialog usan createPortal en document.body, de modo que sus
    // botones no quedan limitados por el estado inert del nav.
    // First wait for the sessions to load
    const menuBtn = await screen.findByRole("button", { name: "Partimenü" });
    fireEvent.click(menuBtn);
    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
    const confirmBtn = await screen.findByRole("button", { name: /Bestätigen|Confirm/i });
    // Verify the Confirm button is accessible via portal rendering in document.body
    expect(confirmBtn).toBeTruthy();
  });
});

describe("App: archivo de partidas (add-session-archive)", () => {
  /** Resumen de la partida del listado, con el estado archivado configurable. */
  const summary = (archived: boolean) => ({
    id: "s1",
    gameId: "advent",
    title: "Partida",
    activeTurn: 1,
    lastActivityAt: "2026-01-02T10:00:00.000Z",
    pinned: false,
    archived,
    continuable: true,
    readOnly: false,
    savesSupported: true,
  });
  /** Detalle de la partida para montar su conversación al abrirla. */
  const sessionDetail = {
    id: "s1",
    gameId: "advent",
    playerLanguage: "es",
    gameLanguage: "auto",
    effectiveGameLanguage: null,
    stylingEnabled: false,
    normalizationEnabled: true,
    savesSupported: true,
    readOnly: false,
    finished: false,
    status: "ready" as const,
    activeTurn: 1,
    turns: [
      {
        number: 0,
        input: "",
        command: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
      },
    ],
  };

  it("archivar la partida abierta la vuelve de solo lectura; desarchivar la restaura", async () => {
    // El listado refleja el estado vigente del flag: setSessionArchived lo alterna y el
    // refresco posterior mueve la fila de subsección y el modo de la conversación.
    let archivedFlag = false;
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.getSession).mockResolvedValue(sessionDetail);
    vi.mocked(api.listSessions).mockImplementation(async () => ({
      sessions: [summary(archivedFlag)],
    }));
    vi.mocked(api.setSessionArchived).mockImplementation(async (_id, archived) => {
      archivedFlag = archived;
      return { archived };
    });
    render(<App />);
    // Abrir la partida: la conversación acepta entrada.
    fireEvent.click(await screen.findByRole("button", { name: /Partida/ }));
    await screen.findByRole("textbox", { name: "Befehl eingeben" });

    // Menú de la fila → «Archivieren» (el título también sale en la cabecera de la
    // conversación, así que la fila se busca dentro del panel lateral).
    const nav = screen.getByRole("navigation", { name: "Deine Spiele" });
    fireEvent.click(within(nav).getByRole("button", { name: "Partimenü" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Archivieren" }));

    // Solo lectura: sin campo de entrada, con aviso y la fila en «Archivierte Partien».
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Befehl eingeben" })).toBeNull(),
    );
    expect(api.setSessionArchived).toHaveBeenCalledWith("s1", true);
    expect(screen.getByText("Diese Partie ist archiviert und nur lesbar.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Archivierte Partien" })).toBeTruthy();
    // La fila archivada no ofrece fijado.
    const row = within(nav).getByText("Partida").closest("li");
    expect(within(row!).queryByRole("button", { name: /Anheften|Lösen/ })).toBeNull();

    // Desarchivar desde el menú de la fila archivada restaura la entrada.
    fireEvent.click(within(row!).getByRole("button", { name: "Partimenü" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Dearchivieren" }));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Befehl eingeben" })).toBeTruthy(),
    );
    expect(api.setSessionArchived).toHaveBeenCalledWith("s1", false);
    expect(screen.queryByText("Diese Partie ist archiviert und nur lesbar.")).toBeNull();
  });
});

describe("App: exportación e importación de saves (add-save-export-import)", () => {
  const dict = dictFor("de");
  const summary = {
    id: "s1",
    gameId: "advent",
    title: "Partida",
    activeTurn: 1,
    lastActivityAt: "2026-01-02T10:00:00.000Z",
    pinned: false,
    archived: false,
    continuable: true,
    readOnly: false,
    savesSupported: true,
  };

  /** App con una partida de juego con guardado; devuelve el botón del menú de la fila. */
  async function renderWithSession(): Promise<HTMLElement> {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [summary] });
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: 5,
          release: 287,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
    render(<App />);
    return screen.findByRole("button", { name: "Partimenü" });
  }

  /** El selector de fichero oculto del flujo de restauración. */
  function fileInput(): HTMLInputElement {
    const el = document.querySelector('input[type="file"]');
    expect(el).toBeTruthy();
    return el as HTMLInputElement;
  }

  /** Elige un fichero en el selector oculto (dispara la lectura de bytes). */
  function chooseFile(bytes: number[]): void {
    const file = new File([new Uint8Array(bytes)], "partida.qzl", {
      type: "application/octet-stream",
    });
    // jsdom no implementa Blob.arrayBuffer: se sustituye por una lectura directa de los bytes.
    file.arrayBuffer = async () => new Uint8Array(bytes).buffer as ArrayBuffer;
    fireEvent.change(fileInput(), { target: { files: [file] } });
  }

  it("«Export save» descarga el último save de la partida como fichero", async () => {
    vi.mocked(api.exportSessionSave).mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      filename: "s1-1.qzl",
    });
    // jsdom no implementa createObjectURL/revokeObjectURL: se sustituyen directamente.
    const urlWithStubs = URL as unknown as {
      createObjectURL?: unknown;
      revokeObjectURL?: unknown;
    };
    const createObjectURL = vi.fn(() => "blob:fake");
    const revokeObjectURL = vi.fn();
    urlWithStubs.createObjectURL = createObjectURL;
    urlWithStubs.revokeObjectURL = revokeObjectURL;
    let anchorDownload = "";
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      anchorDownload = this.download;
    });
    try {
      const menuBtn = await renderWithSession();
      fireEvent.click(menuBtn);
      fireEvent.click(screen.getByRole("menuitem", { name: dict.exportSave }));
      await waitFor(() => expect(api.exportSessionSave).toHaveBeenCalledWith("s1"));
      expect(createObjectURL).toHaveBeenCalled();
      expect(anchorClick).toHaveBeenCalled();
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:fake");
      // Nombre del fichero: título como prefijo y última actividad como sufijo _yyyyMMdd_hhmmss
      // (la marca se formatea en hora local, así que se recalcula con la misma fuente).
      const d = new Date(summary.lastActivityAt);
      const pad = (n: number): string => String(n).padStart(2, "0");
      const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
      expect(anchorDownload).toBe(`Partida_${stamp}.qzl`);
    } finally {
      delete urlWithStubs.createObjectURL;
      delete urlWithStubs.revokeObjectURL;
      anchorClick.mockRestore();
    }
  });

  it("«Restaurar save» pide confirmación, importa y avisa de la restauración", async () => {
    vi.mocked(api.importSessionSave).mockResolvedValue(undefined);
    const menuBtn = await renderWithSession();
    fireEvent.click(menuBtn);
    fireEvent.click(screen.getByRole("menuitem", { name: dict.restoreSave }));
    chooseFile([9, 8, 7]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(dict.restoreSaveWarning)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: dict.confirm }));
    await waitFor(() => expect(api.importSessionSave).toHaveBeenCalled());
    const [id, sent] = vi.mocked(api.importSessionSave).mock.calls[0]!;
    expect(id).toBe("s1");
    expect([...sent]).toEqual([9, 8, 7]);
    expect(await screen.findByText(dict.restoredNotice)).toBeTruthy();
  });

  it("cancelar la confirmación no envía nada al servidor", async () => {
    const menuBtn = await renderWithSession();
    fireEvent.click(menuBtn);
    fireEvent.click(screen.getByRole("menuitem", { name: dict.restoreSave }));
    chooseFile([1, 2]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.importSessionSave).not.toHaveBeenCalled();
  });

  it("un fichero que no es un save válido (400) se comunica con restoreSaveInvalid", async () => {
    vi.mocked(api.importSessionSave).mockRejectedValue(new ApiError(400, "invalid_save"));
    const menuBtn = await renderWithSession();
    fireEvent.click(menuBtn);
    fireEvent.click(screen.getByRole("menuitem", { name: dict.restoreSave }));
    chooseFile([1, 2]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.confirm }));
    expect(await screen.findByText(dict.restoreSaveInvalid)).toBeTruthy();
    expect(screen.queryByText(dict.restoredNotice)).toBeNull();
  });
});

describe("App: carga progresiva del listado (add-session-infinite-scroll)", () => {
  stubIntersectionObserver();

  /** Resumen de partida con actividad creciente respecto a n (la página 1 llega ordenada). */
  const makeSummary = (n: number) =>
    makeSessionSummary({
      id: `s${n}`,
      title: `Partida ${n}`,
      lastActivityAt: new Date(Date.parse("2026-01-01T00:00:00.000Z") + n * 60_000).toISOString(),
    });

  /** Primera página completa (50) y una segunda parcial (3): el acumulado llega a 53. */
  const page1 = Array.from({ length: 50 }, (_, n) => makeSummary(n));
  const page2 = [makeSummary(50), makeSummary(51), makeSummary(52)];

  function mockPages(): void {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockImplementation(async (page) =>
      page?.offset === 0 ? { sessions: page1 } : { sessions: page2 },
    );
    vi.mocked(api.listGames).mockResolvedValue({
      games: [
        {
          id: "advent",
          title: "Advent",
          savesSupported: true,
          version: 5,
          release: 287,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
        },
      ],
    });
  }

  /** Renderiza y espera a que la primera página (50 partidas) esté en el panel. */
  async function renderWithFullPage(): Promise<void> {
    mockPages();
    render(<App />);
    // Con 50 filas hay 50 botones de menú: se espera directamente por el listado completo.
    // Timeout ampliado: la cadena de carga puede exceder el budget por defecto (1000 ms) bajo
    // contention de workers sin que haya regresión (estabilización de flakiness).
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(50), {
      timeout: 3000,
    });
  }

  /**
   * Espera a que el centinela quede conectado al observer mock: el efecto pasivo que lo crea
   * (GameList: construcción + `observe()` en el mismo efecto) corre en una tarea del scheduler
   * que puede ser posterior a la detección del test, dejando `instances` vacía o sin `targets`
   * (estabilización de flakiness).
   */
  async function sentinelReady(): Promise<void> {
    await waitFor(() => expect(MockIntersectionObserver.instances[0]?.targets).toHaveLength(1), {
      timeout: 3000,
    });
  }

  it("el centinela acumula la página siguiente sin reiniciar el listado", async () => {
    await renderWithFullPage();
    await sentinelReady();
    MockIntersectionObserver.instances[0]!.intersect();
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(53), {
      timeout: 3000,
    });
    expect(api.listSessions).toHaveBeenLastCalledWith({ limit: 50, offset: 50 });
    // Fin del listado: la segunda página es parcial, el centinela deja de observarse (D3).
    expect(MockIntersectionObserver.instances[0]?.targets).toHaveLength(0);
    expect(api.listSessions).toHaveBeenCalledTimes(2);
  });

  it("un refresco fusiona la primera página con el acumulado sin perder páginas (D4)", async () => {
    await renderWithFullPage();
    await sentinelReady();
    MockIntersectionObserver.instances[0]!.intersect();
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(53), {
      timeout: 3000,
    });
    // El refresco (foco de ventana) devuelve la primera página con un título actualizado.
    vi.mocked(api.listSessions).mockImplementation(async (page) =>
      page?.offset === 0
        ? { sessions: page1.map((s) => (s.id === "s10" ? { ...s, title: "Actualizada" } : s)) }
        : { sessions: page2 },
    );
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(await screen.findByText("Actualizada")).toBeTruthy();
    // El acumulado se conserva: ni se pierden las páginas previas ni se duplican filas.
    expect(screen.getAllByRole("listitem")).toHaveLength(53);
    expect(screen.getByText("Partida 52")).toBeTruthy();
  });

  it("una partida borrada se retira del acumulado aunque fuera de la primera página", async () => {
    await renderWithFullPage();
    await sentinelReady();
    MockIntersectionObserver.instances[0]!.intersect();
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(53), {
      timeout: 3000,
    });
    vi.mocked(api.deleteSession).mockResolvedValue(undefined);
    // «Partida 52» solo existe en el acumulado (página 2): debe desaparecer al borrarla.
    const row = screen.getByText("Partida 52").closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Partimenü" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
    fireEvent.click(await screen.findByRole("button", { name: "Bestätigen" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(52), {
      timeout: 3000,
    });
    expect(screen.queryByText("Partida 52")).toBeNull();
    expect(api.deleteSession).toHaveBeenCalledWith("s52");
  });
});

describe("App: versión y build junto al título", () => {
  it("el panel muestra la versión y el build en letra pequeña junto a «frotzia»", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    render(<App />);
    // Versión canónica (server/src/version.ts) y build del bundle (epoch inyectado en tiempo de
    // compilación, formateado en hora local), ambos por client/vite.config.ts.
    expect(await screen.findByText(/^v\d+\.\d+\.\d+ · build \d{8}\.\d{4}$/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "frotzia" })).toBeTruthy();
  });
});

describe("App: atajos de teclado (add-keyboard-shortcuts)", () => {
  /** Detalle de sesión para abrir la conversación en la prueba del campo de texto. */
  const sessionDetail = {
    id: "open1",
    gameId: "advent",
    playerLanguage: "es",
    gameLanguage: "auto",
    effectiveGameLanguage: null,
    stylingEnabled: false,
    normalizationEnabled: true,
    savesSupported: true,
    readOnly: false,
    finished: false,
    status: "ready" as const,
    activeTurn: 0,
    turns: [
      {
        number: 0,
        input: "",
        command: "",
        rawOutput: "Intro",
        styledOutput: null,
        fallbackReason: null,
      },
    ],
  };

  function mockEmpty(): void {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
  }

  /** El campo de búsqueda del modal (type=search con autoFocus). */
  function searchInput(): HTMLInputElement | null {
    return document.querySelector('input[type="search"]');
  }

  it("Ctrl+K abre la búsqueda y deja el foco en su campo", async () => {
    mockEmpty();
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    // Timeout ampliado: setSearchOpen desde un listener nativo se planifica en la lane
    // DefaultPriority y el flush puede exceder el budget por defecto bajo contention
    // (estabilización de flakiness; fallo capturado en este test).
    await screen.findByRole("dialog", undefined, { timeout: 3000 });
    expect(document.activeElement).toBe(searchInput());
  });

  it("«/» fuera de campos de texto abre la búsqueda", async () => {
    mockEmpty();
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    fireEvent.keyDown(window, { key: "/" });
    // Timeout ampliado: misma cadena de apertura que Ctrl+K (estabilización de flakiness).
    await screen.findByRole("dialog", undefined, { timeout: 3000 });
    expect(document.activeElement).toBe(searchInput());
  });

  it("escribir en el campo de la conversación no dispara atajos", async () => {
    mockEmpty();
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "open1",
          gameId: "advent",
          title: "Abierta",
          activeTurn: 1,
          lastActivityAt: "2026-01-02T10:00:00.000Z",
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
      ],
    });
    vi.mocked(api.getSession).mockResolvedValue(sessionDetail);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Abierta/ }));
    const textarea = await screen.findByRole("textbox", { name: "Befehl eingeben" });
    textarea.focus();
    // Ni «/» ni Ctrl+K llegan a activar la búsqueda mientras se escribe un comando.
    fireEvent.keyDown(textarea, { key: "/" });
    fireEvent.keyDown(textarea, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Escape cierra la búsqueda cuando no hay otra capa abierta", async () => {
    mockEmpty();
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await screen.findByRole("dialog");
    // El foco sale del modal y Escape lo cierra desde el listener de App (D2).
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("Escape con un menú abierto lo cierra sin tocar la búsqueda", async () => {
    mockEmpty();
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [
        {
          id: "open1",
          gameId: "advent",
          title: "Abierta",
          activeTurn: 1,
          lastActivityAt: "2026-01-02T10:00:00.000Z",
          pinned: false,
          archived: false,
          continuable: true,
          readOnly: false,
          savesSupported: true,
        },
      ],
    });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await screen.findByRole("dialog");
    // Menú de fila abierto bajo la búsqueda (el fireEvent no respeta la superposición).
    fireEvent.click(screen.getByRole("button", { name: "Partimenü" }));
    expect(await screen.findByRole("menu")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    // El menú se cierra y la búsqueda no cambia (D2: orden diálogo > menú > búsqueda).
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("App: actividad recibida dentro de la conversación cuenta como vista (polish-conversation-ui)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("refrescar el listado con una conversación abierta marca esa partida como visitada", async () => {
    const T0 = 1_700_000_000_000;
    let clock = T0;
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    const iso = (ms: number): string => new Date(ms).toISOString();
    const detail: SessionDetail = {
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
      activeTurn: 0,
      turns: [
        {
          number: 0,
          input: "",
          command: "",
          rawOutput: "Intro",
          styledOutput: null,
          fallbackReason: null,
        },
      ],
    };
    const summary = (id: string, activity: string) => ({
      id,
      gameId: "advent",
      title: id,
      activeTurn: 0,
      lastActivityAt: activity,
      pinned: false,
      archived: false,
      continuable: true,
      readOnly: false,
      savesSupported: true,
    });
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.getSession).mockResolvedValue(detail);
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [summary("s1", iso(T0 - 10_000)), summary("s2", iso(T0 + 5_000))],
    });
    render(<App />);
    // Abrir s1 registra la visita en T0.
    fireEvent.click(await screen.findByRole("button", { name: /s1/ }));
    expect(getSessionLastSeen("s1")).toBe(T0);
    // La actividad de s1 ocurre después de la visita (T0+1000) y, estando dentro, se refresca
    // el listado (evento de foco): la visita debe adelantarse a esa actividad.
    clock = T0 + 2_000;
    vi.mocked(api.listSessions).mockResolvedValue({
      sessions: [summary("s1", iso(T0 + 1_000)), summary("s2", iso(T0 + 5_000))],
    });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(getSessionLastSeen("s1")).toBe(T0 + 2_000));
    // El mecanismo de punto sigue vivo: s2 (sin abrir, con actividad posterior) lo muestra.
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /s2/ }).closest("li")?.querySelector(".unread-dot"),
      ).toBeTruthy();
    });
    // Al abrir s2, s1 queda inactiva: su actividad vista dentro no deja punto azul.
    fireEvent.click(screen.getByRole("button", { name: /s2/ }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /s1/ }).closest("li")?.querySelector(".unread-dot"),
      ).toBeNull();
    });
  });
});
