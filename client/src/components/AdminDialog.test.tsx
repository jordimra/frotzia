/**
 * Diálogo de administración (add-admin-panel, 4.1–4.3): estado del sistema, gestión de usuarios
 * con salvaguardas, revocación de sesiones con confirmación y curaduría de juegos (panel de
 * detalle inferior con idioma, verbo de guardar, descripción y entradas de introducción;
 * admin-game-curation y admin-game-intro-inputs).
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
      listAdminGames: vi.fn(),
      setGameDisabled: vi.fn(),
      adminStatus: vi.fn(),
      updateGameAdmin: vi.fn(),
      updateGameDescription: vi.fn(),
      updateGameIntroInputs: vi.fn(),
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

/** Juego con entradas de introducción declaradas: editor del panel de detalle. */
const GAMES_WITH_INTRO: GameItem[] = [
  {
    id: "intro",
    title: "Intro",
    savesSupported: true,
    version: 5,
    release: 1,
    introInputs: [" ", "j"],
    gameLanguage: null,
    languageStatus: "pending",
    saveVerb: "save",
  },
];

/** Juego con descripción y entradas a la vez: prueba del encadenado de endpoints. */
const GAMES_MIXED: GameItem[] = [
  {
    id: "mixto",
    title: "Mixto",
    savesSupported: true,
    version: 5,
    release: 1,
    description: "Descripción original.",
    introInputs: [" "],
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
  vi.mocked(api.listAdminGames).mockResolvedValue({ games });
  vi.mocked(api.adminStatus).mockResolvedValue(STATUS);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

/** Renderiza el diálogo (usuario actual u1) y espera a que carguen los datos. */
async function openDialog(games: GameItem[] = GAMES, onGamesChanged?: () => void) {
  mockAll(games);
  render(
    <AdminDialog
      dict={dict}
      currentUserId="u1"
      onCancel={vi.fn()}
      onGamesChanged={onGamesChanged}
    />,
  );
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
  /** Pulsa la fila de un juego: abre (o cierra) el panel de detalle inferior. */
  function clickRow(dialog: HTMLElement, title: string): void {
    // El título también encabeza el panel de detalle; la fila va primero en el DOM.
    const [row] = within(dialog).getAllByText(title);
    if (row === undefined) throw new Error(`fila no encontrada: ${title}`);
    fireEvent.click(row);
  }

  /** Entrada de introducción n (1-based) del panel de detalle. */
  function introInput(dialog: HTMLElement, n: number): HTMLInputElement {
    return within(dialog).getByLabelText(`${dict.adminGameIntroInputs} ${n}`) as HTMLInputElement;
  }

  it("las filas son de solo visualización y pulsar una abre el panel de detalle", async () => {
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
    // Sin seleccionar: los valores vigentes se muestran como texto y no hay controles.
    expect(within(dialog).getByText("save")).toBeTruthy();
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    // Pulsar la fila abre el panel de detalle con los campos y las acciones.
    clickRow(dialog, "Advent");
    expect(within(dialog).getByRole("combobox")).toBeTruthy();
    expect(within(dialog).getAllByRole("textbox")).toHaveLength(2); // descripción + verbo
    expect(within(dialog).getByRole("button", { name: dict.cancel })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: dict.settingsSave })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: dict.adminGameFetch })).toBeTruthy();
    // Volver a pulsar la fila seleccionada deselecciona y cierra el panel.
    clickRow(dialog, "Advent");
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
  });

  it("en pantallas estrechas la tabla se condensa a juego y acciones (add-responsive-ui)", async () => {
    const dialog = await openDialog();
    // La tira de pestañas se ajusta en varias líneas si no cabe.
    const tablist = within(dialog).getByRole("tablist") as HTMLElement;
    expect(tablist.className).toContain("flex-wrap");
    clickTab(dialog, dict.adminTabGames);
    // Versión, descripción, idioma y verbo ocultos bajo md: celdas 2 a 5 de la fila con
    // `hidden` + `md:block` (las visibles se recolocan en la plantilla de dos columnas).
    const rows = within(dialog).getAllByRole("listitem");
    for (const row of rows) {
      const cells = Array.from(row.children) as HTMLElement[];
      for (const cell of cells.slice(1, 5)) {
        expect(cell.className).toContain("hidden");
        expect(cell.className).toContain("md:block");
      }
    }
    // La cabecera de columnas sigue la misma geometría que las filas.
    const header = within(dialog).getByText(dict.gameListColGame).parentElement as HTMLElement;
    const headerCells = Array.from(header.children) as HTMLElement[];
    for (const cell of headerCells.slice(1, 5)) {
      expect(cell.className).toContain("hidden md:block");
    }
  });

  it("deshabilitar un juego exige aviso y confirmación con el título exacto (D5)", async () => {
    vi.mocked(api.setGameDisabled).mockResolvedValue({ gameId: "advent", disabled: true });
    const onGamesChanged = vi.fn();
    const dialog = await openDialog(GAMES, onGamesChanged);
    clickTab(dialog, dict.adminTabGames);
    // El botón es visible en dispositivos sin hover (fix-touch-action-visibility).
    const disable = within(dialog).getByRole("button", { name: dict.disableGame });
    expect(disable.className).toContain("no-hover:opacity-100");
    fireEvent.click(disable);
    // Primera confirmación: el aviso de consecuencias.
    const confirmDialog = await screen.findByRole("dialog", { name: dict.disableGame });
    expect(within(confirmDialog).getByText(dict.disableGameWarning)).toBeTruthy();
    fireEvent.click(within(confirmDialog).getByRole("button", { name: dict.confirm }));
    // Segunda confirmación: el título exacto; bloqueado hasta la coincidencia.
    const input = within(confirmDialog).getByRole("textbox", {
      name: dict.disableGameConfirmPrompt,
    }) as HTMLInputElement;
    const confirm = within(confirmDialog).getByRole("button", { name: dict.confirm });
    expect(confirm).toHaveProperty("disabled", true);
    fireEvent.change(input, { target: { value: " advent " } });
    expect(confirm).toHaveProperty("disabled", true);
    fireEvent.change(input, { target: { value: "Advent" } });
    expect(confirm).toHaveProperty("disabled", false);
    fireEvent.click(confirm);
    await waitFor(() => expect(api.setGameDisabled).toHaveBeenCalledWith("advent", true));
    // La fila queda marcada solo con el título atenuado: sin etiqueta «deshabilitado» que
    // tape el título; la acción pasa a «Habilitar».
    expect(await within(dialog).findByRole("button", { name: dict.enableGame })).toBeTruthy();
    expect(within(dialog).getByText("Advent").className).toContain("text-zinc-400");
    // La app se entera para refrescar el readOnly de las filas del panel lateral.
    expect(onGamesChanged).toHaveBeenCalledTimes(1);
  });

  it("habilitar un juego deshabilitado es una acción directa", async () => {
    vi.mocked(api.setGameDisabled).mockResolvedValue({ gameId: "off", disabled: false });
    const onGamesChanged = vi.fn();
    const dialog = await openDialog(
      [
        {
          id: "off",
          title: "Off",
          savesSupported: true,
          version: 5,
          release: 1,
          gameLanguage: null,
          languageStatus: "pending",
          saveVerb: "save",
          disabled: true,
        },
      ],
      onGamesChanged,
    );
    clickTab(dialog, dict.adminTabGames);
    // La fila llega con el título atenuado (sin etiqueta) y la acción es «Habilitar».
    expect(within(dialog).getByText("Off").className).toContain("text-zinc-400");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.enableGame }));
    await waitFor(() => expect(api.setGameDisabled).toHaveBeenCalledWith("off", false));
    // Sin diálogo de confirmación y la fila pierde la atenuación.
    expect(screen.queryByRole("dialog", { name: dict.disableGame })).toBeNull();
    await waitFor(() =>
      expect(within(dialog).getByText("Off").className).not.toContain("text-zinc-400"),
    );
    // También al habilitar se refresca el listado del panel lateral.
    expect(onGamesChanged).toHaveBeenCalledTimes(1);
  });

  it("la pestaña de juegos se titula con el equivalente de «Juegos» en cada idioma", async () => {
    // Es y pt comparten «Juegos»/«Jogos» con el vocabulario de sesiones («Partidas»): la
    // etiqueta de la pestaña no debe confundirse (admin-game-curation).
    mockAll();
    render(<AdminDialog dict={dictFor("es")} currentUserId="u1" onCancel={vi.fn()} />);
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("tab", { name: "Juegos" })).toBeTruthy();
  });

  it("cancelar restaura los valores vigentes y cierra el panel", async () => {
    const dialog = await openDialog(GAMES_WITH_DESC);
    clickTab(dialog, dict.adminTabGames);
    clickRow(dialog, "Curado");
    fireEvent.change(within(dialog).getByLabelText(dict.libraryDescription), {
      target: { value: "Borrador descartado." },
    });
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
    // El servidor recibe la descripción recortada y el pie confirma el cambio.
    await waitFor(() =>
      expect(api.updateGameDescription).toHaveBeenCalledWith("curado", "Nueva descripción."),
    );
    expect(await within(dialog).findByText(dict.adminGameSaved)).toBeTruthy();
    // El mensaje se muestra abajo a la izquierda del modal: en el pie, junto al botón de cierre.
    const saved = within(dialog).getByText(dict.adminGameSaved);
    const close = within(dialog).getByRole("button", { name: dict.adminClose });
    expect(saved.parentElement).toBe(close.parentElement);
    // Al guardar, el panel se cierra y el listado muestra lo guardado en visualización.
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
    // Al guardar, el panel se cierra: la descripción anterior ya no se muestra.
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

  it("el editor añade, edita y quita entradas de introducción", async () => {
    const dialog = await openDialog(GAMES_WITH_INTRO);
    clickTab(dialog, dict.adminTabGames);
    clickRow(dialog, "Intro");
    // La lista vigente tiene dos entradas: espacio y «j».
    expect(introInput(dialog, 1).value).toBe(" ");
    expect(introInput(dialog, 2).value).toBe("j");
    // Añadir agrega una entrada vacía al final, visible como pulsación de Enter.
    fireEvent.click(within(dialog).getByRole("button", { name: dict.adminGameIntroInputAdd }));
    expect(introInput(dialog, 3).value).toBe("");
    expect(introInput(dialog, 3).placeholder).toBe(dict.adminGameIntroInputEnter);
    // Editar conserva lo escrito (el cliente no recorta).
    fireEvent.change(introInput(dialog, 3), { target: { value: "  x  " } });
    expect(introInput(dialog, 3).value).toBe("  x  ");
    // Quitar elimina esa entrada y conserva las demás en orden.
    const removeButtons = within(dialog).getAllByRole("button", {
      name: dict.adminGameIntroInputRemove,
    });
    expect(removeButtons).toHaveLength(3);
    fireEvent.click(removeButtons[2]!);
    expect(within(dialog).queryByLabelText(`${dict.adminGameIntroInputs} 3`)).toBeNull();
    expect(introInput(dialog, 2).value).toBe("j");
  });

  it("el botón de añadir se deshabilita al llegar al tope de entradas", async () => {
    // Tope replicado en cliente (MAX_INTRO_INPUTS del esquema del servidor).
    const tope: GameItem[] = [
      {
        id: "tope",
        title: "Tope",
        savesSupported: true,
        version: 5,
        release: 1,
        introInputs: Array.from({ length: 16 }, () => " "),
        gameLanguage: null,
        languageStatus: "pending",
        saveVerb: "save",
      },
    ];
    const dialog = await openDialog(tope);
    clickTab(dialog, dict.adminTabGames);
    clickRow(dialog, "Tope");
    const add = within(dialog).getByRole("button", {
      name: dict.adminGameIntroInputAdd,
    }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
  });

  it("guarda las entradas de introducción sin recorte y sincroniza el borrador", async () => {
    const dialog = await openDialog(GAMES_WITH_INTRO);
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.updateGameIntroInputs).mockResolvedValue({
      gameId: "intro",
      introInputs: ["  y  ", "j", ""],
    });
    clickRow(dialog, "Intro");
    fireEvent.change(introInput(dialog, 1), { target: { value: "  y  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.adminGameIntroInputAdd }));
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    // La lista se envía tal cual: espacios y entrada vacía (Enter) se conservan.
    await waitFor(() =>
      expect(api.updateGameIntroInputs).toHaveBeenCalledWith("intro", ["  y  ", "j", ""]),
    );
    expect(await within(dialog).findByText(dict.adminGameSaved)).toBeTruthy();
    // Al guardar el panel se cierra; al reabrir, el borrador muestra lo persistido.
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    clickRow(dialog, "Intro");
    expect(introInput(dialog, 1).value).toBe("  y  ");
    expect(introInput(dialog, 3).value).toBe("");
  });

  it("guardar solo envía los endpoints con cambios", async () => {
    const dialog = await openDialog(GAMES_WITH_INTRO);
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.updateGameIntroInputs).mockResolvedValue({
      gameId: "intro",
      introInputs: [" ", "x"],
    });
    clickRow(dialog, "Intro");
    fireEvent.change(introInput(dialog, 2), { target: { value: "x" } });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    await waitFor(() =>
      expect(api.updateGameIntroInputs).toHaveBeenCalledWith("intro", [" ", "x"]),
    );
    expect(api.updateGameAdmin).not.toHaveBeenCalled();
    expect(api.updateGameDescription).not.toHaveBeenCalled();
  });

  it("guardar sin cambios no llama a ningún endpoint", async () => {
    const dialog = await openDialog(GAMES_WITH_INTRO);
    clickTab(dialog, dict.adminTabGames);
    clickRow(dialog, "Intro");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    expect(api.updateGameAdmin).not.toHaveBeenCalled();
    expect(api.updateGameDescription).not.toHaveBeenCalled();
    expect(api.updateGameIntroInputs).not.toHaveBeenCalled();
  });

  it("un error de un endpoint intermedio se muestra sin cerrar el panel", async () => {
    const dialog = await openDialog(GAMES_MIXED);
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.updateGameDescription).mockRejectedValue(new ApiError(500, "manifest_error"));
    clickRow(dialog, "Mixto");
    fireEvent.change(within(dialog).getByLabelText(dict.libraryDescription), {
      target: { value: "Nueva." },
    });
    fireEvent.change(introInput(dialog, 1), { target: { value: "j" } });
    fireEvent.click(within(dialog).getByRole("button", { name: dict.settingsSave }));
    // El error se informa en el pie; el panel queda abierto y la cadena se detiene ahí.
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe(dict.errorGeneric);
    expect(api.updateGameIntroInputs).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("combobox")).toBeTruthy();
  });

  it("obtener vuelca la descripción de la primera coincidencia de IFDB", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [{ tuid: "t1", title: "Advent", author: "", devsys: "", year: null, rating: null }],
    });
    vi.mocked(api.getIfdbGame).mockResolvedValue({
      tuid: "t1",
      title: "Advent",
      author: "",
      format: null,
      description: "De IFDB.",
      series: null,
      firstPublished: null,
      genre: null,
      language: null,
      tags: [],
      coverArtUrl: null,
      rating: null,
      ratingCount: 0,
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
