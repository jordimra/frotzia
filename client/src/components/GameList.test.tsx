import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameList, sortSessions } from "./GameList.js";
import { dictFor } from "../i18n.js";
import { setLastNewGameOptions } from "../session-prefs.js";
import type { GameItem } from "../api.js";

const dict = dictFor("en");

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const sessions = [
  {
    id: "old",
    gameId: "advent",
    title: "Advent",
    activeTurn: 1,
    lastActivityAt: "2026-01-01T10:00:00.000Z",
    continuable: true,
    gameAvailable: true,
  },
  {
    id: "new",
    gameId: "advent",
    title: "Advent 2",
    activeTurn: 4,
    lastActivityAt: "2026-03-01T10:00:00.000Z",
    continuable: true,
    gameAvailable: true,
  },
];
const games = [{ id: "advent", title: "Advent", savesSupported: true }];

describe("GameList (11.1)", () => {
  it("marca la partida activa con aria-current y no marca las demás (rediseno 2.4)", () => {
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        activeId="old"
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const items = screen.getAllByRole("listitem");
    const active = items.filter((li) => li.getAttribute("aria-current") === "true");
    expect(active).toHaveLength(1);
    expect(active[0]?.querySelector(".title")?.textContent).toBe("Advent");
    expect(items.filter((li) => li.getAttribute("aria-current") === null)).toHaveLength(1);
  });

  it("muestra las partidas con la más reciente primero, aunque el servidor no lo haga", () => {
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const titles = screen
      .getAllByRole("listitem")
      .map((li) => li.querySelector(".title")?.textContent);
    expect(titles).toEqual(["Advent 2", "Advent"]);
    expect(sortSessions(sessions)[0]?.id).toBe("new");
  });

  it("crear una nueva partida abre el diálogo y al confirmar usa los ajustes por defecto", () => {
    const onCreate = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={games}
        onOpen={vi.fn()}
        onCreate={onCreate}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    // El diálogo de configuración se abre sin crear nada todavía.
    expect(onCreate).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(`${dict.newGame} — Advent`)).toBeTruthy();
    expect(within(dialog).getAllByRole("combobox")[0]).toHaveProperty("value", "auto");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(onCreate).toHaveBeenCalledWith("advent", {
      playerLanguage: "auto",
      gameLanguage: "auto",
      stylingEnabled: true,
      streaming: false,
    });
  });

  it("el diálogo permite elegir idioma, estilización y streaming antes de confirmar", () => {
    const onCreate = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={games}
        onOpen={vi.fn()}
        onCreate={onCreate}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getAllByRole("combobox")[0]!, { target: { value: "es" } });
    // La estilización viene activada y el streaming desactivado por defecto.
    expect(within(dialog).getByLabelText(dict.styling)).toHaveProperty("checked", true);
    expect(within(dialog).getByLabelText(dict.streaming)).not.toHaveProperty("checked", true);
    fireEvent.click(within(dialog).getByLabelText(dict.styling));
    fireEvent.click(within(dialog).getByLabelText(dict.streaming));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(onCreate).toHaveBeenCalledWith("advent", {
      playerLanguage: "es",
      gameLanguage: "auto",
      stylingEnabled: false,
      streaming: true,
    });
  });

  it("cancelar el diálogo de nueva partida no crea la partida", () => {
    const onCreate = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={games}
        onOpen={vi.fn()}
        onCreate={onCreate}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("borrar exige confirmación: cancelar no borra y confirmar sí (11.6)", () => {
    const onDelete = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]!);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(dict.deleteWarning)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]!);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
    expect(onDelete).toHaveBeenCalledWith("new");
  });

  it("no quedan nodos dialog ni fondo tras cancelar ni confirmar", () => {
    const onDelete = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]!);
    // Cancelar: no debe quedar dialog ni fondo en document.body
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const bg = document.querySelector("[class*='fixed'][class*='z-40'][class*='bg-black']");
    expect(bg).toBeNull();

    // Confirmar: no debe quedar dialog ni fondo en document.body
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]!);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const bg2 = document.querySelector("[class*='fixed'][class*='z-40'][class*='bg-black']");
    expect(bg2).toBeNull();
  });

  it("el diálog de borrado no es descendiente del nav", () => {
    const onDelete = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]!);
    const dialog = screen.getByRole("dialog");
    // After the portal fix, the dialog renders in document.body,
    // not as a descendant of GameList or any ancestor with transform/overflow.
    expect(document.body.contains(dialog)).toBe(true);
    const gameListElement = screen.getByRole("list");
    expect(gameListElement).not.toContain(dialog);
  });
});

describe("GameList: progreso y memoria del diálogo de nueva partida", () => {
  it("el diálogo permanece bloqueado con progreso mientras se crea la partida", async () => {
    let resolveCreate: (() => void) | undefined;
    const onCreate = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={games}
        onOpen={vi.fn()}
        onCreate={onCreate}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));

    // La creación puede tardar: el diálogo sigue abierto, bloqueado y con indicador de progreso.
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(dict.creatingGame);
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveProperty("disabled", true);

    resolveCreate?.();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("el diálogo se rellena con los ajustes de la última partida creada", () => {
    setLastNewGameOptions({
      playerLanguage: "es",
      gameLanguage: "fr",
      stylingEnabled: false,
      streaming: true,
    });
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const dialog = screen.getByRole("dialog");
    // Selector 1: idioma de escritura; selector 2: idioma del juego (add-session-game-language).
    const comboboxes = within(dialog).getAllByRole("combobox");
    expect(comboboxes[0]).toHaveProperty("value", "es");
    expect(comboboxes[1]).toHaveProperty("value", "fr");
    expect(within(dialog).getByLabelText(dict.styling)).not.toHaveProperty("checked", true);
    expect(within(dialog).getByLabelText(dict.streaming)).toHaveProperty("checked", true);
  });
});

describe("GameList: catálogo vacío (5.4)", () => {
  it("sin historias muestra el aviso y no ofrece crear partida", () => {
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={[]}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText("There are no stories available on the server.")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: "New game" })).toBeNull();
  });
});

describe("GameList: partidas finalizadas (4b.10)", () => {
  it("una partida no continuable muestra candado con nombre accesible y título atenuado", () => {
    render(
      <GameList
        dict={dict}
        sessions={[
          {
            id: "fin",
            gameId: "aisle",
            title: "Aisle",
            activeTurn: 1,
            lastActivityAt: "2026-03-01T10:00:00.000Z",
            continuable: false,
            gameAvailable: true,
          },
        ]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const lock = screen.getByRole("img", { name: dict.lockedGame });
    expect(lock).toBeTruthy();
    const title = screen.getByText("Aisle");
    expect(title.className).toContain("text-zinc-400");
  });

  it("una partida continuable no muestra candado", () => {
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.queryByRole("img", { name: dict.lockedGame })).toBeNull();
  });
  it("una partida sin juego disponible muestra su propia marca, distinta del candado", () => {
    render(
      <GameList
        dict={dict}
        sessions={[
          {
            id: "noGame",
            gameId: "advent",
            title: "Sin juego",
            activeTurn: 2,
            lastActivityAt: "2026-03-01T10:00:00.000Z",
            continuable: false,
            gameAvailable: false,
          },
        ]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByRole("img", { name: dict.gameUnavailableMark })).toBeTruthy();
    expect(screen.queryByRole("img", { name: dict.lockedGame })).toBeNull();
    expect(screen.getByText("Sin juego").className).toContain("text-zinc-400");
  });
});

describe("GameList: selector colapsado (add-configurable-games-folder, 6.1)", () => {
  function manyGames(count: number): GameItem[] {
    return Array.from({ length: count }, (_, i) => ({
      id: `game-${i + 1}`,
      title: `Game ${String(i + 1).padStart(2, "0")}`,
      savesSupported: true,
    }));
  }

  function renderWith(gameCount: number): HTMLElement {
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={manyGames(gameCount)}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    return screen.getByRole("combobox");
  }

  it("once juegos colapsan: diez en línea más la opción «Más juegos…»", () => {
    const select = renderWith(11);
    const options = within(select).getAllByRole("option");
    expect(options).toHaveLength(11);
    expect(options.at(-1)).toHaveProperty("textContent", dict.moreGames);
    // El undécimo título no aparece en línea.
    expect(screen.queryByText("Game 11")).toBeNull();
  });

  it("diez juegos no colapsan: todos en línea y sin opción «Más juegos…»", () => {
    const select = renderWith(10);
    expect(within(select).getAllByRole("option")).toHaveLength(10);
    expect(screen.queryByRole("option", { name: dict.moreGames })).toBeNull();
  });

  it("elegir en el diálogo «Más juegos…» fija la selección y cierra", () => {
    const select = renderWith(11);
    const options = within(select).getAllByRole("option");
    const moreValue = (options.at(-1) as HTMLOptionElement).value;
    fireEvent.change(select, { target: { value: moreValue } });
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Game 11" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(select).toHaveProperty("value", "game-11");
    // La selección fuera del tramo en línea se muestra en el selector.
    expect(within(select).getByRole("option", { name: "Game 11" })).toBeTruthy();
  });
});

describe("GameList: juegos sin guardado (4b.8)", () => {
  const noSaveGames = [{ id: "aisle", title: "Aisle", savesSupported: false }];

  it("el aviso de no guardado se integra en el diálogo de configuración inicial", () => {
    const onCreate = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={noSaveGames}
        onOpen={vi.fn()}
        onCreate={onCreate}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    expect(onCreate).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(dict.noSaveConfirm)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(onCreate).toHaveBeenCalledWith("aisle", {
      playerLanguage: "auto",
      gameLanguage: "auto",
      stylingEnabled: true,
      streaming: false,
    });
  });

  it("cancelar el diálogo en un juego sin guardado no crea la partida", () => {
    const onCreate = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={noSaveGames}
        onOpen={vi.fn()}
        onCreate={onCreate}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("un juego con guardado no muestra el aviso de no guardado en el diálogo", () => {
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByText(dict.noSaveConfirm)).toBeNull();
  });
});
