import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewGameDialog } from "./NewGameDialog.js";
import { dictFor } from "../i18n.js";
import type { GameItem } from "../api.js";

const dict = dictFor("en");

afterEach(() => {
  cleanup();
  window.localStorage.clear();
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
    id: "aisle",
    title: "Aisle",
    savesSupported: false,
    gameLanguage: null,
    languageStatus: "pending",
    saveVerb: "save",
  },
];

function renderDialog(gameList: readonly GameItem[] = games, pending = false) {
  const onCreate = vi.fn();
  render(
    <NewGameDialog
      dict={dict}
      games={gameList}
      pending={pending}
      onCreate={onCreate}
      onCancel={vi.fn()}
    />,
  );
  return { onCreate, dialog: screen.getByRole("dialog") };
}

function titles(dialog: HTMLElement): (string | null)[] {
  return within(dialog)
    .getAllByRole("listitem")
    .map((li) => li.querySelector("button")?.textContent ?? null);
}

describe("NewGameDialog: lista de juegos con búsqueda y orden (add-game-picker-to-new-game-dialog)", () => {
  it("muestra la lista completa en orden A–Z y el conmutador la invierte a Z–A", () => {
    const { dialog } = renderDialog();
    expect(titles(dialog)).toEqual(["Advent", "Aisle", "Zoo"]);
    fireEvent.click(within(dialog).getByRole("button", { name: dict.sortAZ }));
    expect(titles(dialog)).toEqual(["Zoo", "Aisle", "Advent"]);
    // El conmutador vuelve al sentido original.
    fireEvent.click(within(dialog).getByRole("button", { name: dict.sortZA }));
    expect(titles(dialog)).toEqual(["Advent", "Aisle", "Zoo"]);
  });

  it("el filtro restringe por título sin distinguir mayúsculas", () => {
    const { dialog } = renderDialog();
    fireEvent.change(within(dialog).getByPlaceholderText(dict.gamesFilter), {
      target: { value: "AD" },
    });
    expect(titles(dialog)).toEqual(["Advent"]);
  });

  it("las opciones de configuración están visibles sin elegir juego", () => {
    const { dialog } = renderDialog();
    expect(within(dialog).getAllByRole("combobox")).toHaveLength(2);
    // Defaults de configuración: estilización activada y streaming desactivado.
    expect(within(dialog).getByLabelText(dict.styling)).toHaveProperty("checked", true);
    expect(within(dialog).getByLabelText(dict.streaming)).not.toHaveProperty("checked", true);
    // Columna de etiqueta de ancho fijo: todos los controles empiezan en la misma X.
    expect(within(dialog).getByText(dict.playerLanguage).className).toContain("w-48");
    expect(within(dialog).getByText(dict.playerLanguage).className).toContain("shrink-0");
  });

  it("elegir un juego lo marca en la lista sin alterar las opciones", () => {
    const { dialog } = renderDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Advent" }));
    expect(
      within(dialog).getByRole("button", { name: "Advent" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(within(dialog).getByRole("button", { name: "Zoo" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    // Las opciones siguen visibles y conservan sus valores.
    expect(within(dialog).getAllByRole("combobox")).toHaveLength(2);
  });

  it("el aviso de no guardado aparece solo al elegir un juego sin guardado", () => {
    const { dialog } = renderDialog();
    expect(screen.queryByText(dict.noSaveConfirm)).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Aisle" }));
    expect(within(dialog).getByText(dict.noSaveConfirm)).toBeTruthy();
  });

  it("confirmar está deshabilitado hasta elegir juego", () => {
    const { dialog, onCreate } = renderDialog();
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Advent" }));
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      false,
    );
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("onCreate recibe el juego elegido y los ajustes configurados", () => {
    const { dialog, onCreate } = renderDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Aisle" }));
    fireEvent.change(within(dialog).getAllByRole("combobox")[0]!, { target: { value: "es" } });
    fireEvent.click(within(dialog).getByLabelText(dict.styling));
    fireEvent.click(within(dialog).getByLabelText(dict.streaming));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(onCreate).toHaveBeenCalledWith("aisle", {
      playerLanguage: "es",
      gameLanguage: "auto",
      stylingEnabled: false,
      streaming: true,
    });
  });

  it("pending bloquea los botones y muestra el progreso", () => {
    const { dialog } = renderDialog(games, true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Advent" }));
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("status").textContent).toBe(dict.creatingGame);
  });

  it("un catálogo vacío muestra el aviso y deshabilita confirmar", () => {
    const { dialog } = renderDialog([]);
    expect(within(dialog).getByText(dict.noStoriesAvailable)).toBeTruthy();
    expect(within(dialog).queryByRole("listitem")).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("initialGameId preselecciona el juego al abrir (add-game-library, D3)", () => {
    render(
      <NewGameDialog
        dict={dict}
        games={games}
        initialGameId="advent"
        onCreate={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const dialog = screen.getByRole("dialog");
    // La entrada aparece marcada y «Confirmar» habilitado para ese juego.
    expect(
      within(dialog).getByRole("button", { name: "Advent" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      false,
    );
  });
});

describe("NewGameDialog: Escape (add-keyboard-shortcuts)", () => {
  it("Escape cancela, equivalente al botón de cancelación", () => {
    const onCancel = vi.fn();
    render(<NewGameDialog dict={dict} games={games} onCreate={vi.fn()} onCancel={onCancel} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("en creación el diálogo está bloqueado: Escape no cancela", () => {
    const onCancel = vi.fn();
    render(
      <NewGameDialog dict={dict} games={games} pending onCreate={vi.fn()} onCancel={onCancel} />,
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });
});
