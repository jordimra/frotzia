import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, type GameItem } from "../api.js";
import { SearchDialog } from "./SearchDialog.js";
import { dictFor } from "../i18n.js";

vi.mock("../api.js", async () => {
  const actual = await vi.importActual<typeof import("../api.js")>("../api.js");
  return { ...actual, api: { ...actual.api, searchSessions: vi.fn() } };
});

const dict = dictFor("de");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/** Juego del catálogo que coincide con la consulta «lamp». */
const lampGame: GameItem = {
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

function renderDialog(games: readonly GameItem[] = [lampGame]) {
  const onOpenSession = vi.fn();
  const onPlayGame = vi.fn();
  const onClose = vi.fn();
  render(
    <SearchDialog
      dict={dict}
      games={games}
      onOpenSession={onOpenSession}
      onPlayGame={onPlayGame}
      onClose={onClose}
    />,
  );
  return { onOpenSession, onPlayGame, onClose, dialog: screen.getByRole("dialog") };
}

describe("SearchDialog: modal de búsqueda global (move-search-to-modal)", () => {
  it("el campo se abre enfocado; Escape y «Cerrar» cierran", () => {
    const { onClose, dialog } = renderDialog();
    const input = within(dialog).getByRole("searchbox", { name: "Suchen" });
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Schließen" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("los filtros acotan juegos y partidas; el debounce agrupa las tecleos", async () => {
    vi.mocked(api.searchSessions).mockResolvedValue({ results: [lampHit] });
    const { dialog } = renderDialog();
    const input = within(dialog).getByRole("searchbox", { name: "Suchen" });
    // El debounce agrupa las tecleos: una sola consulta con la cadena final.
    fireEvent.change(input, { target: { value: "l" } });
    fireEvent.change(input, { target: { value: "la" } });
    fireEvent.change(input, { target: { value: "lamp" } });
    // Mientras carga, el estado se informa con role="status".
    expect(screen.getByRole("status")).toBeTruthy();
    await waitFor(() => expect(api.searchSessions).toHaveBeenCalledTimes(1));
    expect(api.searchSessions).toHaveBeenCalledWith("lamp");
    // «Alle»: los dos grupos coincidentes, cada uno con su etiqueta.
    expect(await within(dialog).findByRole("button", { name: "Lamp World" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /La lámpara/ })).toBeTruthy();
    const headings = within(dialog)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toContain("Spiele");
    expect(headings).toContain("Partien");
    // El extracto del primer turno coincidente se muestra bajo el título.
    expect(within(dialog).getByText("…la lámpara brilla en la cueva…")).toBeTruthy();
    // Filtro «Partien»: solo la partida.
    fireEvent.click(within(dialog).getByRole("button", { name: "Partien" }));
    expect(within(dialog).getByRole("button", { name: /La lámpara/ })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Lamp World" })).toBeNull();
    // Filtro «Spiele»: solo el juego.
    fireEvent.click(within(dialog).getByRole("button", { name: "Spiele" }));
    expect(within(dialog).getByRole("button", { name: "Lamp World" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /La lámpara/ })).toBeNull();
    // aria-pressed refleja el filtro activo.
    expect(
      within(dialog).getByRole("button", { name: "Spiele" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(dialog).getByRole("button", { name: "Partien" }).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(within(dialog).getByRole("button", { name: "Alle" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
  });

  it("avisa de que no hay resultados según el filtro activo", async () => {
    vi.mocked(api.searchSessions).mockResolvedValue({ results: [] });
    const { dialog } = renderDialog();
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Suchen" }), {
      target: { value: "lamp" },
    });
    // «Alle»: el juego coincide, aunque la búsqueda de partidas no devuelva nada.
    expect(await within(dialog).findByRole("button", { name: "Lamp World" })).toBeTruthy();
    expect(within(dialog).queryByText("Keine Ergebnisse")).toBeNull();
    // «Partidas» sin coincidencias: aviso.
    fireEvent.click(within(dialog).getByRole("button", { name: "Partien" }));
    expect(await within(dialog).findByText("Keine Ergebnisse")).toBeTruthy();
    // «Juegos»: el juego coincide y el aviso desaparece.
    fireEvent.click(within(dialog).getByRole("button", { name: "Spiele" }));
    expect(within(dialog).queryByText("Keine Ergebnisse")).toBeNull();
  });

  it("los resultados avisan de su tipo: partida y juego", async () => {
    vi.mocked(api.searchSessions).mockResolvedValue({ results: [lampHit] });
    const { onOpenSession, onPlayGame, dialog } = renderDialog();
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Suchen" }), {
      target: { value: "lamp" },
    });
    fireEvent.click(await within(dialog).findByRole("button", { name: /La lámpara/ }));
    expect(onOpenSession).toHaveBeenCalledWith("s1", "La lámpara");
    expect(onPlayGame).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Lamp World" }));
    // El juego se pasa a «Nueva partida» para que aparezca preseleccionado.
    expect(onPlayGame).toHaveBeenCalledTimes(1);
    expect(onPlayGame).toHaveBeenCalledWith("lampworld");
  });
});

describe("SearchDialog: Escape (add-keyboard-shortcuts)", () => {
  it("Escape desde cualquier punto del modal cierra, no solo desde el campo", () => {
    const { onClose, dialog } = renderDialog();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
