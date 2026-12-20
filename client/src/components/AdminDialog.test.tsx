/**
 * Diálogo de administración (add-admin-panel, 4.1–4.3): estado del sistema, gestión de usuarios
 * con salvaguardas, revocación de sesiones con confirmación y curaduría de juegos (idioma, verbo
 * de guardar y descripción, con obtener de IFDB; admin-game-curation).
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminDialog } from "./AdminDialog.js";
import { GAME_ROW_BASE_CLASS, GAME_ROW_COLS_ADMIN_CLASS } from "./game-row-grid.js";
import { dictFor } from "../i18n.js";
import {
  api,
  ApiError,
  type AdminSession,
  type AdminStatus,
  type AdminUser,
  type GameItem,
} from "../api.js";

vi.mock("../api.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api.js")>();
  return {
    ...actual,
    api: {
      listAdminUsers: vi.fn(),
      setUserAdmin: vi.fn(),
      listAdminSessions: vi.fn(),
      revokeAdminSession: vi.fn(),
      revokeUserSessions: vi.fn(),
      listGames: vi.fn(),
      adminStatus: vi.fn(),
      updateGameAdmin: vi.fn(),
      updateGameDescription: vi.fn(),
      searchIfdb: vi.fn(),
      getIfdbGame: vi.fn(),
    },
  };
});

const dict = dictFor("en");

const USERS: AdminUser[] = [
  { id: "u1", provider: "google", name: "Ana", email: "ana@x", isAdmin: true, allowlisted: false },
  {
    id: "u2",
    provider: "github",
    name: null,
    email: "bob@x",
    isAdmin: false,
    allowlisted: false,
  },
  {
    id: "u3",
    provider: "google",
    name: "Cat",
    email: null,
    isAdmin: true,
    allowlisted: true,
  },
];

const SESSIONS: AdminSession[] = [
  {
    id: "h1",
    userId: "u1",
    provider: "google",
    userName: "Ana",
    userEmail: "ana@x",
    expiresAt: "2027-01-01T00:00:00.000Z",
  },
  {
    id: "h2",
    userId: "u2",
    provider: "github",
    userName: null,
    userEmail: "bob@x",
    expiresAt: "2027-01-02T00:00:00.000Z",
  },
];

const GAMES: GameItem[] = [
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
];

/** Juego con descripción declarada: casos de curaduría que parten de un valor vigente. */
const GAMES_WITH_DESC: GameItem[] = [
  {
    id: "curado",
    title: "Curado",
    savesSupported: true,
    version: 5,
    release: 1,
    description: "Descripción original.",
    gameLanguage: null,
    languageStatus: "pending",
    saveVerb: "save",
  },
];

/** Conteneos distinguibles para poder asertar cada valor sin ambigüedad. */
const STATUS: AdminStatus = {
  users: 3,
  games: 1,
  playSessions: 2,
  turns: 5,
  saves: 7,
  version: "9.9.9",
  llmConfigured: true,
};

function mockAll(games: GameItem[] = GAMES) {
  vi.mocked(api.listAdminUsers).mockResolvedValue({ users: USERS });
  vi.mocked(api.listAdminSessions).mockResolvedValue({ sessions: SESSIONS });
  vi.mocked(api.listGames).mockResolvedValue({ games });
  vi.mocked(api.adminStatus).mockResolvedValue(STATUS);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

/** Renderiza el diálogo (usuario actual u1) y espera a que carguen los datos. */
async function openDialog(games: GameItem[] = GAMES) {
  mockAll(games);
  render(<AdminDialog dict={dict} currentUserId="u1" onCancel={vi.fn()} />);
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(within(dialog).getByText("Ana")).toBeTruthy());
  return dialog;
}

function clickTab(dialog: HTMLElement, name: string): void {
  fireEvent.click(within(dialog).getByRole("tab", { name }));
}

/** Fila contenedora de un texto (la fila flex-wrap más cercana). */
function rowOf(el: Element): HTMLElement {
  const row = el.closest<HTMLElement>("div.flex.flex-wrap");
  if (!row) throw new Error("fila no encontrada");
  return row;
}

describe("AdminDialog: estado del sistema", () => {
  it("muestra los conteos, la versión y si hay LLM configurado", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabStatus);
    expect(within(dialog).getByText("3")).toBeTruthy(); // usuarios
    expect(within(dialog).getByText("1")).toBeTruthy(); // juegos
    expect(within(dialog).getByText("2")).toBeTruthy(); // partidas
    expect(within(dialog).getByText("5")).toBeTruthy(); // turnos
    expect(within(dialog).getByText("7")).toBeTruthy(); // guardados
    expect(within(dialog).getByText("9.9.9")).toBeTruthy(); // versión
    expect(within(dialog).getByText(dict.adminYes)).toBeTruthy(); // LLM configurado
    expect(within(dialog).getByText(dict.adminStatusVersion)).toBeTruthy();
  });
});

describe("AdminDialog: usuarios", () => {
  it("promueve un usuario y refleja el nuevo estado", async () => {
    const dialog = await openDialog();
    vi.mocked(api.setUserAdmin).mockResolvedValue({ ...USERS[1]!, isAdmin: true });
    const bobRow = rowOf(within(dialog).getByText("bob@x"));
    fireEvent.click(within(bobRow).getByRole("button", { name: dict.adminPromote }));
    await waitFor(() => expect(api.setUserAdmin).toHaveBeenCalledWith("u2", true));
    await waitFor(() =>
      expect(within(bobRow).getByRole("button", { name: dict.adminDemote })).toBeTruthy(),
    );
  });

  it("muestra el error de salvaguarda sin cerrar el diálogo", async () => {
    const dialog = await openDialog();
    vi.mocked(api.setUserAdmin).mockRejectedValue(new ApiError(409, "self_demotion"));
    const anaRow = rowOf(within(dialog).getByText("Ana"));
    // Ana es la propia administradora: el servidor rechaza la operación.
    fireEvent.click(within(dialog).getByRole("button", { name: dict.adminDemote }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe(dict.adminErrorSelfDemotion);
    expect(screen.queryByRole("dialog")).toBeTruthy();
    expect(anaRow.textContent).toContain(dict.adminRoleAdmin);
  });

  it("no ofrece degradar a un administrador de la allowlist", async () => {
    const dialog = await openDialog();
    const catRow = rowOf(within(dialog).getByText("Cat"));
    expect(within(catRow).queryByRole("button", { name: dict.adminDemote })).toBeNull();
    expect(catRow.textContent).toContain(dict.adminRoleAllowlisted);
  });
});

describe("AdminDialog: sesiones", () => {
  it("revoca una sesión previa confirmación", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabSessions);
    vi.mocked(api.revokeAdminSession).mockResolvedValue(undefined);
    // Filas de sesión en orden de caducidad: [Ana (propia), Bob (ajena)].
    const revokeButtons = within(dialog).getAllByRole("button", { name: dict.adminRevoke });
    expect(revokeButtons).toHaveLength(2);
    // La sesión de Bob (ajena al usuario actual) pide la confirmación genérica.
    fireEvent.click(revokeButtons[1]!);
    expect(await within(dialog).findByText(dict.adminRevokeConfirm)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: dict.confirm }));
    await waitFor(() => expect(api.revokeAdminSession).toHaveBeenCalledWith("h2"));
    await waitFor(() => expect(within(dialog).queryByText("bob@x")).toBeNull());
  });

  it("avisa cuando la sesión a revocar es la propia", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabSessions);
    // Primera fila: la sesión de Ana, que es el usuario actual del diálogo.
    const revokeButtons = within(dialog).getAllByRole("button", { name: dict.adminRevoke });
    fireEvent.click(revokeButtons[0]!);
    expect(await within(dialog).findByText(dict.adminRevokeSelfConfirm)).toBeTruthy();
    expect(api.revokeAdminSession).not.toHaveBeenCalled();
  });

  it("revoca todas las sesiones de un usuario previa confirmación", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabSessions);
    vi.mocked(api.revokeUserSessions).mockResolvedValue({ revoked: 1 });
    const anaGroup = within(dialog).getByText("Ana").closest<HTMLElement>("div.flex.flex-col")!;
    fireEvent.click(within(anaGroup).getByRole("button", { name: dict.adminRevokeAll }));
    expect(await within(dialog).findByText(dict.adminRevokeAllConfirm)).toBeTruthy();
    fireEvent.click(within(anaGroup).getByRole("button", { name: dict.confirm }));
    await waitFor(() => expect(api.revokeUserSessions).toHaveBeenCalledWith("u1"));
    await waitFor(() => expect(within(dialog).queryByText("ana@x")).toBeNull());
  });
});

describe("AdminDialog: juegos", () => {
  /** Pulsa la fila de un juego para entrar (o salir) de su modo de edición. */
  function clickRow(dialog: HTMLElement, title: string): void {
    fireEvent.click(within(dialog).getByText(title));
  }

  it("muestra el listado con la geometría compartida y monta los controles solo al activar la fila", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    // Cabeceras compartidas (juego, versión, descripción) más las de administración
    // (idioma, verbo y acciones).
    expect(within(dialog).getByText(dict.gameListColGame)).toBeTruthy();
    expect(within(dialog).getByText(dict.gameListColVersion)).toBeTruthy();
    expect(within(dialog).getByText(dict.libraryDescription)).toBeTruthy();
    expect(within(dialog).getByText(dict.gameLanguage)).toBeTruthy();
    expect(within(dialog).getByText(dict.adminSaveVerb)).toBeTruthy();
    expect(within(dialog).getByText(dict.adminGamesColActions)).toBeTruthy();
    // La cabecera es sticky: no se mueve con el scroll de la pestaña.
    const header = within(dialog).getByText(dict.gameListColGame).parentElement as HTMLElement;
    expect(header.className).toContain("sticky");
    expect(header.className).toContain("top-0");
    // La fila usa la decoración y las columnas compartidas con biblioteca y nueva partida.
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.className).toContain(GAME_ROW_BASE_CLASS);
    expect(rows[0]!.className).toContain(GAME_ROW_COLS_ADMIN_CLASS);
    // Sin activar: los valores vigentes se muestran como texto y no hay controles montados.
    expect(within(dialog).getByText("save")).toBeTruthy();
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    // El icono de editar activa la fila y monta sus controles (idioma, verbo y descripción).
    fireEvent.click(within(dialog).getByRole("button", { name: dict.adminGameEdit }));
    expect(within(dialog).getByRole("combobox")).toBeTruthy();
    expect(within(dialog).getAllByRole("textbox")).toHaveLength(2);
    // Volver a pulsar la fila cierra la edición y desmonta los controles.
    clickRow(dialog, "Advent");
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
  });

  it("la pestaña de juegos se titula con el equivalente de «Juegos» en cada idioma", async () => {
    // Es y pt comparten «Juegos»/«Jogos» con el vocabulario de sesiones («Partidas»): la
    // etiqueta de la pestaña no debe confundirse (admin-game-curation).
    mockAll();
    render(<AdminDialog dict={dictFor("es")} currentUserId="u1" onCancel={vi.fn()} />);
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("tab", { name: "Juegos" })).toBeTruthy();
  });

  it("cancelar la edición restaura los valores vigentes", async () => {
    const dialog = await openDialog(GAMES_WITH_DESC);
    clickTab(dialog, dict.adminTabGames);
    clickRow(dialog, "Curado");
    const desc = within(dialog).getByLabelText(dict.libraryDescription);
    fireEvent.change(desc, { target: { value: "Borrador descartado." } });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.cancel }));
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).getByText("Descripción original.")).toBeTruthy();
    expect(api.updateGameDescription).not.toHaveBeenCalled();
  });

  it("guarda la descripción editada del juego", async () => {
    const dialog = await openDialog(GAMES_WITH_DESC);
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.updateGameDescription).mockResolvedValue({
      gameId: "curado",
      description: "Nueva descripción.",
    });
    clickRow(dialog, "Curado");
    fireEvent.change(within(dialog).getByLabelText(dict.libraryDescription), {
      target: { value: " Nueva descripción. " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    // El servidor recibe la descripción recortada y la fila confirma el cambio.
    await waitFor(() =>
      expect(api.updateGameDescription).toHaveBeenCalledWith("curado", "Nueva descripción."),
    );
    expect(await within(dialog).findByText(dict.adminGameSaved)).toBeTruthy();
    // El mensaje se muestra abajo a la izquierda del modal: en el pie, junto al botón de cierre.
    const saved = within(dialog).getByText(dict.adminGameSaved);
    const close = within(dialog).getByRole("button", { name: dict.adminClose });
    expect(saved.parentElement).toBe(close.parentElement);
    // Al guardar, la fila sale del modo edición y muestra en visualización lo guardado.
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).getByText("Nueva descripción.")).toBeTruthy();
  });

  it("vaciar la descripción quita la declaración del juego", async () => {
    const dialog = await openDialog(GAMES_WITH_DESC);
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.updateGameDescription).mockResolvedValue({
      gameId: "curado",
      description: null,
    });
    clickRow(dialog, "Curado");
    fireEvent.change(within(dialog).getByLabelText(dict.libraryDescription), {
      target: { value: "" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    await waitFor(() => expect(api.updateGameDescription).toHaveBeenCalledWith("curado", ""));
    expect(await within(dialog).findByText(dict.adminGameSaved)).toBeTruthy();
    // Al guardar, la fila sale del modo edición: la descripción anterior ya no se muestra.
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).queryByText("Descripción original.")).toBeNull();
  });

  it("fija el verbo de guardar de un juego", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.updateGameAdmin).mockResolvedValue({
      gameId: "advent",
      gameLanguage: { code: null, confidence: 0, source: "auto" },
      saveVerb: "guardar",
    });
    clickRow(dialog, "Advent");
    fireEvent.change(within(dialog).getByLabelText(dict.adminSaveVerb), {
      target: { value: "guardar" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    await waitFor(() =>
      expect(api.updateGameAdmin).toHaveBeenCalledWith("advent", { saveVerb: "guardar" }),
    );
    expect(await within(dialog).findByText(dict.adminGameSaved)).toBeTruthy();
  });

  it("fija el idioma de un juego sin idioma fijado", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.updateGameAdmin).mockResolvedValue({
      gameId: "advent",
      gameLanguage: { code: "en", confidence: 1, source: "manual" },
      saveVerb: "save",
    });
    clickRow(dialog, "Advent");
    // El juego está pendiente: el selector ofrece «sin fijar» y los seis idiomas.
    const langSelect = within(dialog).getByRole("combobox");
    expect(within(langSelect).getByText(dict.adminGameNotSet)).toBeTruthy();
    fireEvent.change(langSelect, { target: { value: "en" } });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    await waitFor(() =>
      expect(api.updateGameAdmin).toHaveBeenCalledWith("advent", { gameLanguage: "en" }),
    );
  });

  it("un verbo inválido no se envía al servidor", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    clickRow(dialog, "Advent");
    fireEvent.change(within(dialog).getByLabelText(dict.adminSaveVerb), {
      target: { value: "Guardar!" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    expect(api.updateGameAdmin).not.toHaveBeenCalled();
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
  });

  it("obtener vuelca la descripción de la primera coincidencia de IFDB", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [{ tuid: "t1", title: "Advent", author: "", devsys: "" }],
    });
    vi.mocked(api.getIfdbGame).mockResolvedValue({
      tuid: "t1",
      title: "Advent",
      author: "",
      format: null,
      description: "De IFDB.",
      downloads: [],
    });
    clickRow(dialog, "Advent");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.adminGameFetch }));
    await waitFor(() =>
      expect(
        (within(dialog).getByLabelText(dict.libraryDescription) as HTMLInputElement).value,
      ).toBe("De IFDB."),
    );
    // Nada se guarda automáticamente: el administrador revisa y decide.
    expect(api.updateGameDescription).not.toHaveBeenCalled();
  });

  it("obtener sin coincidencias informa y no toca los campos", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.searchIfdb).mockResolvedValue({ results: [] });
    clickRow(dialog, "Advent");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.adminGameFetch }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toContain(dict.adminGameFetchNone);
    expect((within(dialog).getByLabelText(dict.libraryDescription) as HTMLInputElement).value).toBe(
      "",
    );
    expect(api.getIfdbGame).not.toHaveBeenCalled();
  });

  it("obtener con IFDB no disponible muestra el error y no toca los campos", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.searchIfdb).mockRejectedValue(new ApiError(502, "ifdb_unavailable"));
    clickRow(dialog, "Advent");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.adminGameFetch }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe(dict.errorGeneric);
    expect((within(dialog).getByLabelText(dict.libraryDescription) as HTMLInputElement).value).toBe(
      "",
    );
  });
});

describe("AdminDialog: Escape (add-keyboard-shortcuts)", () => {
  it("Escape cierra el diálogo, equivalente al botón de cierre", async () => {
    const onCancel = vi.fn();
    mockAll();
    render(<AdminDialog dict={dict} currentUserId="u1" onCancel={onCancel} />);
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
