import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameList, sortSessions } from "./GameList.js";
import { dictFor } from "../i18n.js";

const dict = dictFor("en");

afterEach(cleanup);

const sessions = [
  {
    id: "old",
    gameId: "advent",
    title: "Advent",
    activeTurn: 1,
    lastActivityAt: "2026-01-01T10:00:00.000Z",
    continuable: true,
  },
  {
    id: "new",
    gameId: "advent",
    title: "Advent 2",
    activeTurn: 4,
    lastActivityAt: "2026-03-01T10:00:00.000Z",
    continuable: true,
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

  it("crear una nueva conversación llama con el juego elegido del catálogo", () => {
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
    expect(onCreate).toHaveBeenCalledWith("advent");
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
});

describe("GameList: juegos sin guardado (4b.8)", () => {
  const noSaveGames = [{ id: "aisle", title: "Aisle", savesSupported: false }];

  it("crear un juego sin guardado pide confirmación antes de llamar al servidor", () => {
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
    expect(onCreate).toHaveBeenCalledWith("aisle");
  });

  it("cancelar la confirmación no crea la partida", () => {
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

  it("un juego con guardado se crea sin confirmación", () => {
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
    expect(onCreate).toHaveBeenCalledWith("advent");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
