import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, type GameItem } from "../api.js";
import { LibraryDialog } from "./LibraryDialog.js";
import { dictFor } from "../i18n.js";

vi.mock("../api.js", async () => {
  const actual = await vi.importActual<typeof import("../api.js")>("../api.js");
  return { ...actual, api: { ...actual.api, getGame: vi.fn() } };
});

const dict = dictFor("en");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const games: GameItem[] = [
  {
    id: "zoo",
    title: "Zoo",
    savesSupported: true,
    gameLanguage: null,
    languageStatus: "pending",
    saveVerb: "save",
  },
  {
    id: "advent",
    title: "Advent",
    savesSupported: true,
    gameLanguage: "en",
    languageStatus: "confirmed",
    saveVerb: "save",
  },
  {
    id: "burg",
    title: "Burg",
    savesSupported: false,
    gameLanguage: "de",
    languageStatus: "confirmed",
    saveVerb: "save",
  },
];

function renderDialog(gameList: readonly GameItem[] = games) {
  const onPlay = vi.fn();
  const onCancel = vi.fn();
  render(<LibraryDialog dict={dict} games={gameList} onPlay={onPlay} onCancel={onCancel} />);
  return { onPlay, onCancel, dialog: screen.getByRole("dialog") };
}

/** Título de cada entrada de la lista (el span interno del badge queda fuera). */
function titles(dialog: HTMLElement): string[] {
  return within(dialog)
    .getAllByRole("listitem")
    .map((li) => li.firstElementChild?.firstElementChild?.textContent ?? "");
}

describe("LibraryDialog: listado del catálogo (add-game-library)", () => {
  it("lista los juegos en orden A–Z con sus badges de idioma y de no guardado", () => {
    const { dialog } = renderDialog();
    expect(screen.getByRole("dialog").getAttribute("aria-labelledby")).toBe("library-title");
    expect(titles(dialog)).toEqual(["Advent", "Burg", "Zoo"]);
    const items = within(dialog).getAllByRole("listitem");
    // Badge de idioma conocido y badge de no guardado cuando aplica.
    expect(within(items[0]!).getByText("en")).toBeTruthy();
    expect(within(items[1]!).getByText("de")).toBeTruthy();
    expect(within(items[1]!).getByText(dict.noSaveBadge)).toBeTruthy();
    expect(within(items[0]!).queryByText(dict.noSaveBadge)).toBeNull();
    // El juego sin idioma conocido no lleva badge de idioma.
    expect(items[2]!.querySelector("span span span")).toBeNull();
  });

  it("el filtro restringe por título sin distinguir mayúsculas", () => {
    const { dialog } = renderDialog();
    fireEvent.change(within(dialog).getByPlaceholderText(dict.gamesFilter), {
      target: { value: "AD" },
    });
    expect(titles(dialog)).toEqual(["Advent"]);
  });

  it("el filtro por idioma acota a los juegos con ese idioma conocido", () => {
    const { dialog } = renderDialog();
    const select = within(dialog).getByRole("combobox");
    expect(within(select).getByRole("option", { name: dict.languageFilterAll })).toBeTruthy();
    // «de» solo muestra Burg; los de idioma nulo (Zoo) solo aparecen con «Todos los idiomas».
    fireEvent.change(select, { target: { value: "de" } });
    expect(titles(dialog)).toEqual(["Burg"]);
    fireEvent.change(select, { target: { value: "en" } });
    expect(titles(dialog)).toEqual(["Advent"]);
    fireEvent.change(select, { target: { value: "" } });
    expect(titles(dialog)).toEqual(["Advent", "Burg", "Zoo"]);
  });

  it("el conmutador invierte el orden a Z–A y vuelve", () => {
    const { dialog } = renderDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: dict.sortAZ }));
    expect(titles(dialog)).toEqual(["Zoo", "Burg", "Advent"]);
    fireEvent.click(within(dialog).getByRole("button", { name: dict.sortZA }));
    expect(titles(dialog)).toEqual(["Advent", "Burg", "Zoo"]);
  });

  it("«Jugar» avisa del juego elegido y «Cancelar» cierra el diálogo", () => {
    const { onPlay, onCancel, dialog } = renderDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Play: Burg" }));
    expect(onPlay).toHaveBeenCalledWith("burg");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("catálogo vacío e filtro sin coincidencias informan con sus avisos", () => {
    const empty = renderDialog([]);
    expect(within(empty.dialog).queryByText(dict.noStoriesAvailable)).toBeTruthy();
    cleanup();

    const { dialog } = renderDialog();
    fireEvent.change(within(dialog).getByPlaceholderText(dict.gamesFilter), {
      target: { value: "zzz" },
    });
    expect(within(dialog).queryByText(dict.libraryNoResults)).toBeTruthy();
    // Al limpiar el filtro, la lista vuelve.
    fireEvent.change(within(dialog).getByPlaceholderText(dict.gamesFilter), {
      target: { value: "" },
    });
    expect(titles(dialog)).toHaveLength(3);
  });
});

describe("LibraryDialog: vista de detalle (add-game-library, D5)", () => {
  const detail = {
    id: "advent",
    title: "Advent",
    version: 5,
    release: 287,
    description: "Una búsqueda del grial.",
    savesSupported: true,
    gameLanguage: "en",
  };

  function openDetail(dialog: HTMLElement): void {
    fireEvent.click(within(dialog).getByRole("button", { name: "Details: Advent" }));
  }

  it("muestra versión, release, descripción, idioma y guardado, y vuelve a la lista", async () => {
    vi.mocked(api.getGame).mockResolvedValue(detail);
    const { dialog } = renderDialog();
    openDetail(dialog);
    await waitFor(() => expect(api.getGame).toHaveBeenCalledWith("advent"));
    // La lista se sustituye por el detalle con su propio encabezado.
    expect(within(dialog).getByRole("heading", { level: 3, name: "Advent" })).toBeTruthy();
    expect(within(dialog).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(dialog).getByText(dict.libraryVersion)).toBeTruthy();
    expect(within(dialog).getByText("5")).toBeTruthy();
    expect(within(dialog).getByText(dict.libraryRelease)).toBeTruthy();
    expect(within(dialog).getByText("287")).toBeTruthy();
    expect(within(dialog).getByText(dict.libraryDescription)).toBeTruthy();
    expect(within(dialog).getByText("Una búsqueda del grial.")).toBeTruthy();
    expect(within(dialog).getByText(dict.gameLanguage)).toBeTruthy();
    expect(within(dialog).getByText(dict.adminYes)).toBeTruthy();
    // Volver a la lista restaura el listado.
    fireEvent.click(within(dialog).getByRole("button", { name: dict.back }));
    expect(titles(dialog)).toEqual(["Advent", "Burg", "Zoo"]);
  });

  it("sin descripción declarada el detalle no incluye el campo", async () => {
    vi.mocked(api.getGame).mockResolvedValue({ ...detail, description: undefined });
    const { dialog } = renderDialog();
    openDetail(dialog);
    await waitFor(() => expect(api.getGame).toHaveBeenCalledWith("advent"));
    expect(within(dialog).queryByText(dict.libraryDescription)).toBeNull();
    expect(within(dialog).getByText("287")).toBeTruthy();
  });

  it("«Jugar» sigue disponible desde la vista de detalle", async () => {
    vi.mocked(api.getGame).mockResolvedValue(detail);
    const { onPlay, dialog } = renderDialog();
    openDetail(dialog);
    await waitFor(() => expect(api.getGame).toHaveBeenCalledWith("advent"));
    fireEvent.click(within(dialog).getByRole("button", { name: dict.playGame }));
    expect(onPlay).toHaveBeenCalledWith("advent");
  });
});
