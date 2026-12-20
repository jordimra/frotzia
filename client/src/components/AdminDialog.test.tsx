/**
 * Diálogo de administración (add-admin-panel, 4.1–4.3): estado del sistema, gestión de usuarios
 * con salvaguardas, revocación de sesiones con confirmación y edición de partidas (idioma y verbo
 * de guardar).
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminDialog } from "./AdminDialog.js";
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

function mockAll() {
  vi.mocked(api.listAdminUsers).mockResolvedValue({ users: USERS });
  vi.mocked(api.listAdminSessions).mockResolvedValue({ sessions: SESSIONS });
  vi.mocked(api.listGames).mockResolvedValue({ games: GAMES });
  vi.mocked(api.adminStatus).mockResolvedValue(STATUS);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

/** Renderiza el diálogo (usuario actual u1) y espera a que carguen los datos. */
async function openDialog() {
  mockAll();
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

describe("AdminDialog: partidas", () => {
  /** Pulsa la fila de un juego para entrar (o salir) de su modo de edición. */
  function clickRow(dialog: HTMLElement, title: string): void {
    fireEvent.click(within(dialog).getByText(title));
  }

  it("muestra una tabla con cabeceras y monta los controles solo al pulsar la fila", async () => {
    const dialog = await openDialog();
    clickTab(dialog, dict.adminTabGames);
    // Cabeceras de columna: Juego, Idioma del juego, Verbo de guardar y Acciones.
    expect(within(dialog).getByRole("columnheader", { name: dict.adminGamesColGame })).toBeTruthy();
    expect(within(dialog).getByRole("columnheader", { name: dict.gameLanguage })).toBeTruthy();
    expect(within(dialog).getByRole("columnheader", { name: dict.adminSaveVerb })).toBeTruthy();
    expect(
      within(dialog).getByRole("columnheader", { name: dict.adminGamesColActions }),
    ).toBeTruthy();
    // Sin pulsar: los valores vigentes se muestran como texto y no hay controles montados.
    expect(within(dialog).getByText("save")).toBeTruthy();
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    // Al pulsar la fila se montan sus controles de edición.
    clickRow(dialog, "Advent");
    expect(within(dialog).getByRole("combobox")).toBeTruthy();
    expect(within(dialog).getByRole("textbox")).toBeTruthy();
    // Volver a pulsar la fila cierra la edición y desmonta los controles.
    clickRow(dialog, "Advent");
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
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
