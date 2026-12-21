import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewGameDialog } from "./NewGameDialog.js";
import { GAME_ROW_BASE_CLASS, GAME_ROW_COLS_CLASS } from "./game-row-grid.js";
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
    version: 3,
    release: 8,
    description: "Un zoo de propósito general.",
    gameLanguage: null,
    languageStatus: "pending",
    saveVerb: "save",
  },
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
  // El título es el primer span de la fila (rejilla compartida: título | versión/release |
  // descripción, cada uno en su columna).
  return within(dialog)
    .getAllByRole("listitem")
    .map((li) => li.querySelector("button span")?.textContent ?? null);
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

  it("en pantallas estrechas las filas se condensa a juego y marca de selección (add-responsive-ui)", () => {
    const { dialog } = renderDialog();
    // Versión y descripción ocultas bajo md (celdas 2 y 3 de la fila): `hidden` + `md:block`.
    for (const row of within(dialog).getAllByRole("listitem")) {
      const button = row.querySelector("button") as HTMLElement;
      const cells = Array.from(button.children) as HTMLElement[];
      expect(cells[1]?.className).toContain("hidden");
      expect(cells[1]?.className).toContain("md:block");
      expect(cells[2]?.className).toContain("hidden");
      expect(cells[2]?.className).toContain("md:block");
    }
    // La cabecera de columnas sigue la misma geometría que las filas.
    const header = within(dialog).getByText(dict.gameListColGame).parentElement as HTMLElement;
    const headerCells = Array.from(header.children) as HTMLElement[];
    expect(headerCells[1]?.className).toContain("hidden md:block");
    expect(headerCells[2]?.className).toContain("hidden md:block");
  });

  it("las opciones de configuración están visibles sin elegir juego", () => {
    const { dialog } = renderDialog();
    expect(within(dialog).getAllByRole("combobox")).toHaveLength(2);
    // Defaults de configuración: estilización y normalización activadas, streaming desactivado.
    expect(within(dialog).getByLabelText(dict.styling)).toHaveProperty("checked", true);
    expect(within(dialog).getByLabelText(dict.normalization)).toHaveProperty("checked", true);
    expect(within(dialog).getByLabelText(dict.streaming)).not.toHaveProperty("checked", true);
    // Rejilla responsiva: los cinco ajustes son celdas de una rejilla de una columna bajo md
    // y de dos columnas en pantallas anchas (add-responsive-ui, D4; add-input-normalization, D9).
    const grid = within(dialog).getByText(dict.playerLanguage).parentElement!.parentElement!;
    expect(grid.className).toContain("grid-cols-2");
    expect(grid.className).toContain("grid-cols-1");
    expect(grid.className).toContain("md:grid-cols-2");
    expect(grid.children).toHaveLength(5);
    expect(within(grid).getAllByRole("checkbox")).toHaveLength(3);
    // Los dos select miden lo mismo: sus etiquetas comparten clase de ancho fijo.
    expect(within(dialog).getByText(dict.playerLanguage).className).toBe(
      within(dialog).getByText(dict.gameLanguage).className,
    );
  });

  it("el panel usa 2/3 del ancho compartido y streaming se alinea a la derecha", () => {
    const { dialog } = renderDialog();
    // Ancho reducido a 2/3 del panel compartido (max-w-4xl → 37.5rem), resto de la geometría igual.
    expect(dialog.className).toContain("max-w-[37.5rem]");
    expect(dialog.className).toContain("h-[75dvh]");
    // El checkbox de streaming ocupa la columna derecha de la rejilla bajo md.
    const streamingLabel = within(dialog).getByText(dict.streaming).parentElement as HTMLElement;
    expect(streamingLabel.className).toContain("md:col-start-2");
  });

  it("elegir un juego lo marca en la lista sin alterar las opciones", () => {
    const { dialog } = renderDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: /Advent/ }));
    expect(
      within(dialog)
        .getByRole("button", { name: /Advent/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(within(dialog).getByRole("button", { name: /Zoo/ }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    // Las opciones siguen visibles y conservan sus valores.
    expect(within(dialog).getAllByRole("combobox")).toHaveLength(2);
  });

  it("el aviso de no guardado aparece solo al elegir un juego sin guardado", () => {
    const { dialog } = renderDialog();
    expect(screen.queryByText(dict.noSaveConfirm)).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /Aisle/ }));
    expect(within(dialog).getByText(dict.noSaveConfirm)).toBeTruthy();
  });

  it("cada entrada informa de sus datos: versión Z y descripción del manifiesto", () => {
    const { dialog } = renderDialog();
    // Versión y release de la cabecera Z de cada entrada.
    expect(within(dialog).getByText("v3 · Release 8")).toBeTruthy();
    expect(within(dialog).getByText("v5 · Release 287")).toBeTruthy();
    expect(within(dialog).getByText("v5 · Release 1")).toBeTruthy();
    // Descripción del manifiesto cuando se declara (Zoo).
    expect(within(dialog).getByText("Un zoo de propósito general.")).toBeTruthy();
    // Los datos de configuración (idioma, guardado) no se muestran en la lista.
    expect(within(dialog).queryByText(dict.noSaveBadge)).toBeNull();
    // Los datos no contaminan el título de la entrada.
    expect(titles(dialog)).toEqual(["Advent", "Aisle", "Zoo"]);
    // Los campos van en la geometría compartida con la Biblioteca y Administración.
    for (const li of within(dialog).getAllByRole("listitem")) {
      const row = li.firstElementChild as HTMLElement;
      expect(row.className).toContain(GAME_ROW_BASE_CLASS);
      expect(row.className).toContain(GAME_ROW_COLS_CLASS);
    }
  });

  it("confirmar está deshabilitado hasta elegir juego", () => {
    const { dialog, onCreate } = renderDialog();
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.click(within(dialog).getByRole("button", { name: /Advent/ }));
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      false,
    );
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("onCreate recibe el juego elegido y los ajustes configurados", () => {
    const { dialog, onCreate } = renderDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: /Aisle/ }));
    fireEvent.change(within(dialog).getAllByRole("combobox")[0]!, { target: { value: "es" } });
    fireEvent.click(within(dialog).getByLabelText(dict.styling));
    fireEvent.click(within(dialog).getByLabelText(dict.normalization));
    fireEvent.click(within(dialog).getByLabelText(dict.streaming));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(onCreate).toHaveBeenCalledWith("aisle", {
      playerLanguage: "es",
      gameLanguage: "auto",
      stylingEnabled: false,
      normalizationEnabled: false,
      streaming: true,
    });
  });

  it("pending bloquea los botones y muestra el progreso", () => {
    const { dialog } = renderDialog(games, true);
    fireEvent.click(within(dialog).getByRole("button", { name: /Advent/ }));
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
      within(dialog)
        .getByRole("button", { name: /Advent/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("el filtro queda fijo arriba y las opciones fijas abajo, fuera del scroll de la lista", () => {
    const { dialog } = renderDialog();
    const scroller = within(dialog).getByRole("list").parentElement as HTMLElement;
    expect(scroller.className).toContain("overflow-y-auto");
    // El filtro (arriba) y las opciones (abajo) son hermanos del contenedor con scroll.
    expect(scroller.contains(within(dialog).getByPlaceholderText(dict.gamesFilter))).toBe(false);
    expect(scroller.contains(within(dialog).getAllByRole("combobox")[0]!)).toBe(false);
  });

  it("la cabecera de columnas es fija dentro del scroll de la lista", () => {
    const { dialog } = renderDialog();
    // Cabecera con las mismas columnas que las filas (rejilla compartida).
    const header = within(dialog).getByText(dict.gameListColGame).parentElement as HTMLElement;
    expect(within(header).getByText(dict.gameListColVersion)).toBeTruthy();
    expect(within(header).getByText(dict.libraryDescription)).toBeTruthy();
    // Sticky dentro de la zona con scroll de la lista: no se mueve al desplazar.
    const scroller = within(dialog).getByRole("list").parentElement as HTMLElement;
    expect(scroller.contains(header)).toBe(true);
    expect(header.className).toContain("sticky");
    expect(header.className).toContain("top-0");
  });

  it("la selección desplaza la lista hasta el juego elegido al abrir", () => {
    // jsdom no implementa scrollIntoView: se instala un spy para la prueba.
    const spy = vi.fn();
    const proto = Element.prototype as unknown as { scrollIntoView?: unknown };
    const original = proto.scrollIntoView;
    proto.scrollIntoView = spy;
    try {
      render(
        <NewGameDialog
          dict={dict}
          games={games}
          initialGameId="advent"
          onCreate={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith({ block: "nearest" });
      // El desplazamiento recae sobre la entrada del juego elegido.
      expect(spy.mock.contexts[0]).toBe(
        within(screen.getByRole("dialog")).getByRole("button", { name: /Advent/ }),
      );
    } finally {
      proto.scrollIntoView = original;
    }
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
