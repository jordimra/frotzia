import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api, type GameItem } from "../api.js";
import { LibraryDialog, ifdbDescriptionToText } from "./LibraryDialog.js";
import { GAME_ROW_BASE_CLASS, GAME_ROW_COLS_CLASS } from "./game-row-grid.js";
import { dictFor } from "../i18n.js";
import { makeGame } from "../test-helpers.js";

vi.mock("../api.js", async () => {
  const { mockApiMethods } =
    await vi.importActual<typeof import("../test-helpers.js")>("../test-helpers.js");
  return mockApiMethods({
    searchIfdb: vi.fn(),
    getIfdbGame: vi.fn(),
    downloadIfdbGame: vi.fn(),
  });
});

const dict = dictFor("en");

const games: GameItem[] = [
  makeGame(),
  makeGame({
    id: "advent",
    title: "Advent",
    version: 5,
    release: 287,
    description: "Una búsqueda del grial.",
    gameLanguage: "en",
    languageStatus: "confirmed",
  }),
  makeGame({
    id: "burg",
    title: "Burg",
    savesSupported: false,
    version: 5,
    release: 1,
    gameLanguage: "de",
    languageStatus: "confirmed",
  }),
];

function renderDialog(gameList: readonly GameItem[] = games, onImported = vi.fn(), isAdmin = true) {
  const onPlay = vi.fn();
  const onCancel = vi.fn();
  render(
    <LibraryDialog
      dict={dict}
      games={gameList}
      isAdmin={isAdmin}
      onPlay={onPlay}
      onImported={onImported}
      onCancel={onCancel}
    />,
  );
  return { onPlay, onCancel, onImported, dialog: screen.getByRole("dialog") };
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

  it("el panel usa 2/3 del ancho compartido (mismo criterio que «Nueva partida»)", () => {
    const { dialog } = renderDialog();
    expect(dialog.className).toContain("max-w-[37.5rem]");
    expect(dialog.className).toContain("h-[75dvh]");
  });

  it("cada fila muestra los mismos campos que la lista de nueva partida en rejilla compartida", () => {
    const { dialog } = renderDialog();
    const items = within(dialog).getAllByRole("listitem");
    // Versión y release de la cabecera Z y descripción del manifiesto (Advent, con descripción).
    expect(within(items[0]!).getByText("v5 · Release 287")).toBeTruthy();
    expect(within(items[0]!).getByText("Una búsqueda del grial.")).toBeTruthy();
    // Sin descripción declarada la celda queda vacía: la rejilla no se desplaza entre filas.
    expect(within(items[2]!).getByText("v3 · Release 8")).toBeTruthy();
    // La fila usa la misma geometría compartida (base + columnas) que los demás listados.
    for (const item of items) {
      expect(item.className).toContain(GAME_ROW_BASE_CLASS);
      expect(item.className).toContain(GAME_ROW_COLS_CLASS);
    }
  });

  it("en pantallas estrechas las filas se condensa a juego y acción (add-responsive-ui)", () => {
    const { dialog } = renderDialog();
    const items = within(dialog).getAllByRole("listitem");
    // La versión y la descripción se ocultan bajo md: sus celdas llevan `hidden` y `md:block`
    // (las columnas visibles se recolocan en la plantilla de dos columnas de la rejilla).
    for (const item of items) {
      const cells = Array.from(item.children) as HTMLElement[];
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
    // La fila de filtros se ajusta en varias líneas en pantallas estrechas.
    const filter = within(dialog).getByPlaceholderText(dict.gamesFilter);
    expect(filter.closest("div")?.className).toContain("flex-wrap");
  });

  it("la cabecera de columnas es fija y el filtro queda fuera del scroll de la lista", () => {
    const { dialog } = renderDialog();
    // Cabecera con las mismas columnas que las filas (rejilla compartida): juego, versión y
    // descripción; la columna de acciones va vacía.
    const header = within(dialog).getByText(dict.gameListColGame).parentElement as HTMLElement;
    expect(within(header).getByText(dict.gameListColVersion)).toBeTruthy();
    expect(within(header).getByText(dict.libraryDescription)).toBeTruthy();
    // Sticky dentro del scroll de la lista: no se mueve con el contenido al desplazar.
    const list = within(dialog).getByRole("list");
    const scroller = list.parentElement?.parentElement as HTMLElement;
    expect(scroller.className).toContain("overflow-y-auto");
    expect(scroller.contains(header)).toBe(true);
    expect(header.className).toContain("sticky");
    expect(header.className).toContain("top-0");
    // El filtro queda fuera del scroll (arriba del todo, siempre visible).
    const filter = within(dialog).getByPlaceholderText(dict.gamesFilter);
    expect(scroller.contains(filter)).toBe(false);
  });

  it("las pestañas de catálogo e IFDB acompañan al título del modal", () => {
    const { dialog } = renderDialog();
    const title = within(dialog).getByRole("heading", { level: 2, name: dict.library });
    const catalogTab = within(dialog).getByRole("button", { name: dict.libraryTabCatalog });
    const ifdbTab = within(dialog).getByRole("button", { name: dict.libraryTabIfdb });
    // Arriba a la derecha, a la altura del título: ambas pestañas viven en la cabecera del
    // panel (contenedor del título).
    const header = title.parentElement as HTMLElement;
    expect(header.contains(catalogTab)).toBe(true);
    expect(header.contains(ifdbTab)).toBe(true);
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

  it("«Jugar» avisa del juego elegido y «Cerrar» cierra el diálogo", () => {
    const { onPlay, onCancel, dialog } = renderDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Play: Burg" }));
    expect(onPlay).toHaveBeenCalledWith("burg");
    fireEvent.click(within(dialog).getByRole("button", { name: dict.close }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("las acciones de la fila son iconos SVG revelados al hover o al foco", () => {
    const { dialog } = renderDialog();
    const item = within(dialog).getAllByRole("listitem")[0] as HTMLElement;
    expect(item.className).toContain("group");
    const actions = item.lastElementChild as HTMLElement;
    // Ocultas por opacidad (siguen en el flow, sin desplazar el listado): se revelan al pasar
    // el ratón o enfocar una acción.
    expect(actions.className).toContain("opacity-0");
    expect(actions.className).toContain("group-hover:opacity-100");
    expect(actions.className).toContain("group-focus-within:opacity-100");
    // En dispositivos sin hover la acción permanece visible (fix-touch-action-visibility).
    expect(actions.className).toContain("no-hover:opacity-100");
    // Iconos SVG sin texto: el nombre accesible vive en el aria-label del botón (jugar; la
    // selección de la fila es el clic/Enter de la propia fila).
    expect(actions.querySelectorAll("button > svg")).toHaveLength(1);
    for (const b of actions.querySelectorAll("button")) {
      expect(b.textContent).toBe("");
    }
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

describe("LibraryDialog: selección de fila y ficha abajo (add-game-library, D5)", () => {
  /** Valor del campo de la ficha (dd siguiente a su dt); evita ambigüedad con las filas. */
  function valueOf(dialog: HTMLElement, label: string): string | null {
    const candidates = within(dialog)
      .getAllByText(label)
      .filter((el) => el.tagName === "DT");
    return candidates[0]?.nextElementSibling?.textContent ?? null;
  }

  it("al seleccionar una fila, su ficha se muestra en el panel de abajo", () => {
    const { dialog } = renderDialog();
    const items = within(dialog).getAllByRole("listitem");
    // A–Z: Advent (con descripción), Burg, Zoo.
    fireEvent.click(items[0]!);
    // La lista sigue visible: no hay vista de detalle a la que volver.
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    // Cada campo de la antigua vista de detalle, con sus valores.
    expect(valueOf(dialog, dict.libraryVersion)).toBe("5");
    expect(valueOf(dialog, dict.libraryRelease)).toBe("287");
    expect(valueOf(dialog, dict.libraryDescription)).toBe("Una búsqueda del grial.");
    expect(valueOf(dialog, dict.gameLanguage)).toBe("en");
    expect(valueOf(dialog, dict.settingsSave)).toBe(dict.adminYes);
    // El panel queda fuera del scroll de la lista (fijo abajo del modal).
    const scroller = within(dialog).getByRole("list").parentElement?.parentElement as HTMLElement;
    expect(scroller.contains(within(dialog).getByText(dict.libraryVersion))).toBe(false);
  });

  it("volver a pulsar la fila la deselecciona y seleccionar otra cambia la ficha", () => {
    const { dialog } = renderDialog();
    const items = within(dialog).getAllByRole("listitem");
    fireEvent.click(items[0]!);
    expect(within(dialog).getByText(dict.libraryVersion)).toBeTruthy();
    // Segundo clic: se deselecciona y la ficha desaparece.
    fireEvent.click(items[0]!);
    expect(within(dialog).queryByText(dict.libraryVersion)).toBeNull();
    // Zoo: v3 · release 8, sin descripción declarada ni idioma conocido.
    fireEvent.click(items[2]!);
    expect(valueOf(dialog, dict.libraryRelease)).toBe("8");
    expect(valueOf(dialog, dict.libraryDescription)).toBeNull();
    expect(valueOf(dialog, dict.gameLanguage)).toBe("—");
  });

  it("Enter sobre la fila la selecciona (Burg, sin guardado)", () => {
    const { dialog } = renderDialog();
    const items = within(dialog).getAllByRole("listitem");
    fireEvent.keyDown(items[1]!, { key: "Enter" });
    expect(valueOf(dialog, dict.settingsSave)).toBe(dict.adminNo);
  });

  it("la «x» de la ficha cierra el panel y deselecciona la fila", () => {
    const { dialog } = renderDialog();
    const items = within(dialog).getAllByRole("listitem");
    fireEvent.click(items[0]!);
    expect(within(dialog).getByText(dict.libraryVersion)).toBeTruthy();
    // La «x» de la ficha (nombre compuesto, distinto del «Cerrar» del pie).
    fireEvent.click(within(dialog).getByRole("button", { name: `${dict.close}: Advent` }));
    expect(within(dialog).queryByText(dict.libraryVersion)).toBeNull();
    // La fila vuelve a su estado no seleccionado.
    fireEvent.click(items[0]!);
    expect(within(dialog).getByText(dict.libraryVersion)).toBeTruthy();
  });
});

describe("LibraryDialog: vista de búsqueda en IFDB (add-ifdb-download)", () => {
  /** Ficha de IFDB con una opción descargable y otra solo de referencia externa. */
  const ifdbGame = {
    tuid: "abc123",
    title: "Mi juego",
    author: "Ana",
    format: "z-code",
    series: "Mi serie",
    firstPublished: "2022-05-11",
    genre: "Ciencia ficción",
    language: "en",
    tags: ["gamebook", "clásico"],
    coverArtUrl: "https://ifdb.org/coverart?id=abc123&version=1",
    rating: 3,
    ratingCount: 1,
    downloads: [
      {
        title: "mi.z5",
        format: "z-code",
        url: "https://ifarchive.org/if-archive/games/zcode/mi.z5",
        downloadable: true,
      },
      {
        title: "manual",
        format: null,
        url: "https://example.org/manual.pdf",
        downloadable: false,
      },
    ],
  };

  function openIfdbTab(dialog: HTMLElement): void {
    fireEvent.click(within(dialog).getByRole("button", { name: dict.libraryTabIfdb }));
  }

  /** Pulsa la fila de resultado con ese título: abre su ficha abajo (redesign-ifdb-view). */
  async function clickResultRow(dialog: HTMLElement, title: string): Promise<HTMLElement> {
    const row = (await within(dialog).findByText(title)).closest("li") as HTMLElement;
    fireEvent.click(row);
    return row;
  }

  it("las pestañas conmutan entre el catálogo y el campo de búsqueda de IFDB", () => {
    const { dialog } = renderDialog();
    // Por defecto el catálogo: el filtro local está visible y la búsqueda de IFDB no.
    expect(within(dialog).queryByPlaceholderText(dict.ifdbSearchPlaceholder)).toBeNull();
    expect(
      within(dialog)
        .getByRole("button", { name: dict.libraryTabCatalog })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    openIfdbTab(dialog);
    expect(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder)).toBeTruthy();
    expect(within(dialog).queryByPlaceholderText(dict.gamesFilter)).toBeNull();
  });

  it("la búsqueda tiene debounce de 300 ms y lista título, autor y sistema", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        { tuid: "t1", title: "Juego", author: "Ana", devsys: "TADS 2", year: null, rating: null },
      ],
    });
    const { dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    // El debounce agrupa los tecleos: la petición no sale de inmediato.
    expect(api.searchIfdb).not.toHaveBeenCalled();
    await waitFor(() => expect(api.searchIfdb).toHaveBeenCalledWith("juego"));
    expect(await within(dialog).findByText("Juego")).toBeTruthy();
    expect(within(dialog).getByText("Ana · TADS 2")).toBeTruthy();
  });

  it("sin coincidencias informa y el error de búsqueda es explícito", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({ results: [] });
    const { dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "nada" },
    });
    expect(await within(dialog).findByText(dict.ifdbNoResults)).toBeTruthy();

    cleanup();
    vi.mocked(api.searchIfdb).mockRejectedValue(new Error("502"));
    const second = renderDialog();
    openIfdbTab(second.dialog);
    fireEvent.change(within(second.dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "caído" },
    });
    expect(await within(second.dialog).findByRole("alert")).toBeTruthy();
    expect(second.dialog.textContent).toContain(dict.ifdbSearchError);
  });

  it("la ficha muestra autor, sistema, descarga y referencia externa", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "abc123",
          title: "Mi juego",
          author: "Ana",
          devsys: "Z-machine",
          year: null,
          rating: null,
        },
      ],
    });
    vi.mocked(api.getIfdbGame).mockResolvedValue(ifdbGame);
    const { dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    await clickResultRow(dialog, "Mi juego");
    await waitFor(() => expect(api.getIfdbGame).toHaveBeenCalledWith("abc123"));
    // La ficha vive en el panel fijo abajo: su «x» la identifica de forma única.
    expect(within(dialog).getByRole("button", { name: `${dict.close}: Mi juego` })).toBeTruthy();
    expect(within(dialog).getByText(dict.ifdbAuthor)).toBeTruthy();
    expect(within(dialog).getByText("Ana")).toBeTruthy();
    expect(within(dialog).getByText(dict.ifdbSystem)).toBeTruthy();
    expect(within(dialog).getByText("z-code")).toBeTruthy();
    // La opción no descargable es un enlace externo sin acción de descarga.
    const external = within(dialog).getByRole("link", { name: dict.ifdbExternalLink });
    expect(external.getAttribute("href")).toBe("https://example.org/manual.pdf");
    expect(external.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("descargar con éxito avisa a la app y vuelve al catálogo", async () => {
    vi.mocked(api.getIfdbGame).mockResolvedValue(ifdbGame);
    vi.mocked(api.downloadIfdbGame).mockResolvedValue({ gameId: "ifdb-abc123", title: "Mi juego" });
    const { onImported, dialog } = renderDialog();
    openIfdbTab(dialog);
    // Se entra directo a la ficha simulando el estado previo vía resultados.
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "abc123",
          title: "Mi juego",
          author: "Ana",
          devsys: "Z-machine",
          year: null,
          rating: null,
        },
      ],
    });
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    await clickResultRow(dialog, "Mi juego");
    const download = await within(dialog).findByRole("button", { name: "Download: mi.z5" });
    fireEvent.click(download);
    await waitFor(() => expect(api.downloadIfdbGame).toHaveBeenCalledWith("abc123", 0));
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
    // El diálogo vuelve a la pestaña del catálogo, donde aparece el juego importado.
    expect(
      within(dialog)
        .getByRole("button", { name: dict.libraryTabCatalog })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("una descarga fallida informa sin salir de la vista IFDB", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "abc123",
          title: "Mi juego",
          author: "Ana",
          devsys: "Z-machine",
          year: null,
          rating: null,
        },
      ],
    });
    vi.mocked(api.getIfdbGame).mockResolvedValue(ifdbGame);
    vi.mocked(api.downloadIfdbGame).mockRejectedValue(new Error("422"));
    const { onImported, dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    await clickResultRow(dialog, "Mi juego");
    const download = await within(dialog).findByRole("button", { name: "Download: mi.z5" });
    fireEvent.click(download);
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
    expect(dialog.textContent).toContain(dict.ifdbDownloadError);
    expect(onImported).not.toHaveBeenCalled();
    // El botón vuelve a quedar activo para reintentar.
    expect(
      (within(dialog).getByRole("button", { name: "Download: mi.z5" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("un no administrador ve las opciones de descarga solo como referencia externa (admin-only-ifdb-download)", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "abc123",
          title: "Mi juego",
          author: "Ana",
          devsys: "Z-machine",
          year: null,
          rating: null,
        },
      ],
    });
    vi.mocked(api.getIfdbGame).mockResolvedValue(ifdbGame);
    const { dialog } = renderDialog(games, vi.fn(), false);
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    await clickResultRow(dialog, "Mi juego");
    // La ficha queda abierta (su botón de cierre la identifica).
    await within(dialog).findByRole("button", { name: `${dict.close}: Mi juego` });
    // Sin permisos de administración no hay acción de descarga para ninguna opción…
    expect(within(dialog).queryByRole("button", { name: /Download/ })).toBeNull();
    // …y todas se muestran como referencia externa, en el orden de la ficha de IFDB.
    const links = within(dialog).getAllByRole("link", { name: dict.ifdbExternalLink });
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "https://ifarchive.org/if-archive/games/zcode/mi.z5",
      "https://example.org/manual.pdf",
    ]);
    expect(api.downloadIfdbGame).not.toHaveBeenCalled();
  });

  it("el enlace a la página del juego en IFDB abre en pestaña nueva sin seleccionar la fila", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "abc123",
          title: "Mi juego",
          author: "Ana",
          devsys: "Z-machine",
          year: null,
          rating: null,
        },
      ],
    });
    const { dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    const link = await within(dialog).findByRole("link", {
      name: `${dict.ifdbViewOnIfdb}: Mi juego`,
    });
    expect(link.getAttribute("href")).toBe("https://ifdb.org/viewgame?id=abc123");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    // Pulsar el enlace no selecciona la fila: la ficha nunca llega a consultarse.
    fireEvent.click(link);
    expect(api.getIfdbGame).not.toHaveBeenCalled();
  });

  it("la «x» de la ficha y volver a pulsar la fila la deseleccionan", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "abc123",
          title: "Mi juego",
          author: "Ana",
          devsys: "Z-machine",
          year: null,
          rating: null,
        },
      ],
    });
    vi.mocked(api.getIfdbGame).mockResolvedValue(ifdbGame);
    const { dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    // La fila marcada abre la ficha en el panel fijo abajo.
    const row = await clickResultRow(dialog, "Mi juego");
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: `${dict.close}: Mi juego` })).toBeTruthy(),
    );
    // Su «x» cierra la ficha; la fila queda sin marcar.
    fireEvent.click(within(dialog).getByRole("button", { name: `${dict.close}: Mi juego` }));
    expect(within(dialog).queryByText(dict.ifdbAuthor)).toBeNull();
    // Volver a pulsar la fila reabre la ficha y un tercer pulso la cierra de nuevo.
    fireEvent.click(row);
    expect(
      await within(dialog).findByRole("button", { name: `${dict.close}: Mi juego` }),
    ).toBeTruthy();
    fireEvent.click(row);
    expect(within(dialog).queryByRole("button", { name: `${dict.close}: Mi juego` })).toBeNull();
  });

  it("la fila muestra año y valoración cuando IFDB los declara", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "t1",
          title: "Con datos",
          author: "Ana",
          devsys: "TADS",
          year: "2022",
          rating: 2.5,
        },
        { tuid: "t2", title: "Sin datos", author: "Bea", devsys: "", year: null, rating: null },
      ],
    });
    const { dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    // La sublínea encadena lo declarado y omite lo no declarado.
    expect(await within(dialog).findByText("Ana · TADS · 2022 · ★ 2.5")).toBeTruthy();
    expect(await within(dialog).findByText("Bea")).toBeTruthy();
  });

  it("la ficha enriquecida muestra metadatos, valoración, portada y descripción saneada", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "abc123",
          title: "Mi juego",
          author: "Ana",
          devsys: "Z-machine",
          year: null,
          rating: null,
        },
      ],
    });
    vi.mocked(api.getIfdbGame).mockResolvedValue({
      ...ifdbGame,
      description: "Primera parte.<br><br>Segunda <b>parte</b> &amp; más.",
    });
    const { dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    await clickResultRow(dialog, "Mi juego");
    await waitFor(() => expect(api.getIfdbGame).toHaveBeenCalledWith("abc123"));
    // Metadatos declarados, cada uno con su etiqueta.
    expect(within(dialog).getByText(dict.ifdbSeries)).toBeTruthy();
    expect(within(dialog).getByText("Mi serie")).toBeTruthy();
    expect(within(dialog).getByText(dict.ifdbYear)).toBeTruthy();
    expect(within(dialog).getByText("2022")).toBeTruthy();
    expect(within(dialog).getByText(dict.ifdbGenre)).toBeTruthy();
    expect(within(dialog).getByText("Ciencia ficción")).toBeTruthy();
    expect(within(dialog).getByText(dict.ifdbLanguage)).toBeTruthy();
    expect(within(dialog).getByText(dict.ifdbTags)).toBeTruthy();
    expect(within(dialog).getByText("gamebook, clásico")).toBeTruthy();
    expect(within(dialog).getByText(dict.ifdbRating)).toBeTruthy();
    expect(dialog.textContent).toContain("★ 3/5 (1)");
    // Portada (alt decorativo: se consulta el DOM directamente).
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(
      "https://ifdb.org/coverart?id=abc123&version=1",
    );
    // Descripción como texto plano: párrafos en saltos, sin etiquetas visibles.
    expect(within(dialog).getByText(dict.ifdbAbout)).toBeTruthy();
    const about = dialog.querySelector(".whitespace-pre-line");
    expect(about?.textContent).toBe("Primera parte.\n\nSegunda parte & más.");
    expect(dialog.textContent).not.toContain("<br>");
  });

  it("la ficha acota su alto y scrollea dentro: la «x» queda fija fuera del scroll", async () => {
    vi.mocked(api.searchIfdb).mockResolvedValue({
      results: [
        {
          tuid: "abc123",
          title: "Mi juego",
          author: "Ana",
          devsys: "Z-machine",
          year: null,
          rating: null,
        },
      ],
    });
    vi.mocked(api.getIfdbGame).mockResolvedValue({
      ...ifdbGame,
      description: "Texto largo. ".repeat(60),
    });
    const { dialog } = renderDialog();
    openIfdbTab(dialog);
    fireEvent.change(within(dialog).getByPlaceholderText(dict.ifdbSearchPlaceholder), {
      target: { value: "juego" },
    });
    await clickResultRow(dialog, "Mi juego");
    await waitFor(() => expect(api.getIfdbGame).toHaveBeenCalledWith("abc123"));
    // La ficha limita su alto (el contenido largo no desborda el modal) y scrollea dentro de sí.
    // La «x» vive en la fila de cabecera de la ficha, fuera del scroll y sin solaparse con la
    // scrollbar: el contenedor acotado es el abuelo del botón.
    const close = within(dialog).getByRole("button", { name: `${dict.close}: Mi juego` });
    const card = close.parentElement?.parentElement as HTMLElement;
    expect(card.className).toContain("max-h-");
    const scroller = card.querySelector(".overflow-y-auto") as HTMLElement;
    expect(scroller).toBeTruthy();
    // La «x» queda fuera del scroll: siempre visible al recorrer una ficha larga.
    expect(scroller.contains(close)).toBe(false);
    // La descripción ya no scrollea por separado: una única superficie de scroll en la ficha.
    expect(dialog.querySelector(".whitespace-pre-line")?.className).not.toContain(
      "overflow-y-auto",
    );
  });
});

describe("ifdbDescriptionToText (enrich-ifdb-data)", () => {
  it("convierte los saltos de IFDB en saltos de línea y elimina etiquetas", () => {
    expect(ifdbDescriptionToText("Una.<br> Dos <b>tres</b><br><br><br>Cuatro &amp; cinco.")).toBe(
      "Una.\nDos tres\n\nCuatro & cinco.",
    );
  });

  it("decodifica entidades después de quitar etiquetas, sin re-procesar HTML", () => {
    expect(ifdbDescriptionToText("&lt;script&gt;alert(1)&lt;/script&gt;")).toBe(
      "<script>alert(1)</script>",
    );
  });

  it("decodifica las numéricas de IFDB: decimal con ceros y hexadecimal", () => {
    // Forma real emitida por IFDB (verificado sobre 5 fichas, 2026-12-21): &#039;.
    expect(ifdbDescriptionToText("If you&#039;re &amp; it&#x27;s &#039;ok&#039;")).toBe(
      "If you're & it's 'ok'",
    );
  });

  it("conserva las entidades no reconocidas y no doble-decodifica", () => {
    expect(ifdbDescriptionToText("&foo; &#99999999; &amp;#39;")).toBe("&foo; &#99999999; &#39;");
  });
});

describe("LibraryDialog: Escape (add-keyboard-shortcuts)", () => {
  it("Escape cancela, equivalente al botón de cancelación", () => {
    const { onCancel } = renderDialog();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
