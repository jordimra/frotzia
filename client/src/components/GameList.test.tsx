import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameList, sortSessions } from "./GameList.js";
import { dictFor } from "../i18n.js";
import { setLastNewGameOptions, setSessionLastSeen } from "../session-prefs.js";
import {
  makeGame,
  makeSessionSummary,
  MockIntersectionObserver,
  stubIntersectionObserver,
} from "../test-helpers.js";

const dict = dictFor("en");

afterEach(() => {
  window.localStorage.clear();
});

const sessions = [
  makeSessionSummary({
    id: "old",
    title: "Advent",
    lastActivityAt: "2026-01-01T10:00:00.000Z",
  }),
  makeSessionSummary({
    id: "new",
    title: "Advent 2",
    activeTurn: 4,
    lastActivityAt: "2026-03-01T10:00:00.000Z",
  }),
];
const games = [makeGame({ id: "advent", title: "Advent", version: 5, release: 287 })];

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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    // El diálogo de creación se abre sin crear nada todavía.
    expect(onCreate).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(dict.newGame)).toBeTruthy();
    // La elección del juego ocurre dentro del diálogo (add-game-picker-to-new-game-dialog).
    fireEvent.click(within(dialog).getByRole("button", { name: /Advent/ }));
    expect(within(dialog).getAllByRole("combobox")[0]).toHaveProperty("value", "auto");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(onCreate).toHaveBeenCalledWith("advent", {
      playerLanguage: "auto",
      gameLanguage: "auto",
      stylingEnabled: true,
      normalizationEnabled: true,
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Advent/ }));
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
      normalizationEnabled: true,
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(dict.deleteWarning)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    // Cancelar: no debe quedar dialog ni fondo en document.body
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const bg = document.querySelector("[class*='fixed'][class*='z-40'][class*='bg-black']");
    expect(bg).toBeNull();

    // Confirmar: no debe quedar dialog ni fondo en document.body
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Advent/ }));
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
      normalizationEnabled: false,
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Advent/ }));
    // Selector 1: idioma de escritura; selector 2: idioma del juego (add-session-game-language).
    const comboboxes = within(dialog).getAllByRole("combobox");
    expect(comboboxes[0]).toHaveProperty("value", "es");
    expect(comboboxes[1]).toHaveProperty("value", "fr");
    expect(within(dialog).getByLabelText(dict.styling)).not.toHaveProperty("checked", true);
    expect(within(dialog).getByLabelText(dict.normalization)).not.toHaveProperty("checked", true);
    expect(within(dialog).getByLabelText(dict.streaming)).toHaveProperty("checked", true);
  });
});

describe("GameList: catálogo vacío (5.4)", () => {
  it("sin historias el panel avisa y el diálogo abre con el mismo aviso sin poder confirmar", () => {
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={[]}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByText("There are no stories available on the server.")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    // «Nueva partida» siempre lanza el modal, también con catálogo vacío.
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("There are no stories available on the server.")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      true,
    );
  });
});

describe("GameList: partidas finalizadas (4b.10)", () => {
  it("una partida no continuable muestra la marca de verificación con nombre accesible y título atenuado", () => {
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
            pinned: false,
            archived: false,
            continuable: false,
            readOnly: false,
            savesSupported: true,
          },
        ]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    const mark = screen.getByRole("img", { name: dict.lockedGame });
    expect(mark).toBeTruthy();
    const title = screen.getByText("Aisle");
    expect(title.className).toContain("text-zinc-400");
  });

  it("una partida continuable no muestra marca de finalizada", () => {
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.queryByRole("img", { name: dict.lockedGame })).toBeNull();
  });
});

describe("GameList: icono de fila de partidas archivadas (redesign-session-row-icons)", () => {
  const archivedSession = makeSessionSummary({
    id: "arc-icon",
    title: "Archivada",
    archived: true,
  });

  function renderWith(sessionList: readonly (typeof sessions)[number][]) {
    return render(
      <GameList
        dict={dict}
        sessions={sessionList}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
  }

  it("la fila archivada muestra la caja de archivo con nombre accesible en lugar del mando", () => {
    renderWith([archivedSession]);
    const box = screen.getByRole("img", { name: dict.archivedGame }) as HTMLElement;
    expect(box).toBeTruthy();
    // El tono de la caja sigue al del mando (zinc-800), no al del icono de prohibido.
    expect(box.className).toContain("text-zinc-800");
    const row = screen.getByText("Archivada").closest("li") as HTMLElement;
    expect(row.querySelector(".gamepad")).toBeNull();
  });

  it("la archivada de un juego deshabilitado muestra la caja en lugar del prohibido", () => {
    renderWith([{ ...archivedSession, readOnly: true }]);
    expect(screen.getByRole("img", { name: dict.archivedGame })).toBeTruthy();
    expect(screen.queryByRole("img", { name: dict.gameDisabled })).toBeNull();
  });

  it("la archivada finalizada muestra la caja y la marca de finalizada", () => {
    renderWith([{ ...archivedSession, continuable: false }]);
    expect(screen.getByRole("img", { name: dict.archivedGame })).toBeTruthy();
    expect(screen.getByRole("img", { name: dict.lockedGame })).toBeTruthy();
  });

  it("al desarchivar, la fila vuelve al mando y pierde la caja", () => {
    const { rerender } = renderWith([archivedSession]);
    expect(screen.getByRole("img", { name: dict.archivedGame })).toBeTruthy();
    rerender(
      <GameList
        dict={dict}
        sessions={[{ ...archivedSession, archived: false }]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.queryByRole("img", { name: dict.archivedGame })).toBeNull();
    expect(document.querySelector(".gamepad")).toBeTruthy();
  });
});

describe("GameList: juegos sin guardado (4b.8)", () => {
  const noSaveGames = [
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    expect(onCreate).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    // El aviso aparece al elegir en la lista del diálogo un juego sin guardado.
    fireEvent.click(within(dialog).getByRole("button", { name: /Aisle/ }));
    expect(within(dialog).getByText(dict.noSaveConfirm)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(onCreate).toHaveBeenCalledWith("aisle", {
      playerLanguage: "auto",
      gameLanguage: "auto",
      stylingEnabled: true,
      normalizationEnabled: true,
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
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
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Advent/ }));
    expect(screen.queryByText(dict.noSaveConfirm)).toBeNull();
  });
});

describe("GameList: estilo de los botones de acción (restyle-sidebar-buttons, 1.1)", () => {
  it("«Nueva partida» sin bordes, texto a la izquierda, icono primero y color unificado", () => {
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    // El nombre accesible «New game» se conserva a pesar del icono.
    const button = screen.getByRole("button", { name: "New game" });
    expect(button.className).not.toContain("border");
    expect(button.className).toContain("text-left");
    expect(button.className).toContain("text-zinc-800");
    // El icono va a la izquierda del texto: primer elemento del botón.
    expect(button.firstElementChild?.tagName).toBe("svg");
    // El grupo «Nueva partida» + acción adicional queda fijo arriba del área desplazable
    // (las partidas pasan por debajo al hacer scroll).
    const group = button.parentElement;
    expect(group?.className).toContain("sticky");
    expect(group?.className).toContain("top-0");
    expect(group?.className).toContain("bg-zinc-50");
  });
});

describe("GameList: subsecciones plegables (redesign-main-layout, D7)", () => {
  const pinnedSession = {
    id: "pin1",
    gameId: "advent",
    title: "Fijada",
    activeTurn: 2,
    lastActivityAt: "2026-02-01T10:00:00.000Z",
    pinned: true,
    archived: false,
    continuable: true,
    readOnly: false,
    savesSupported: true,
  };

  function renderList(sessionsArg: readonly (typeof sessions)[number][], activeId?: string) {
    return render(
      <GameList
        dict={dict}
        sessions={sessionsArg}
        games={games}
        activeId={activeId}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
  }

  it("«Fijados» solo aparece con partidas fijadas y «Partidas» solo con partidas", () => {
    renderList(sessions);
    expect(screen.getByRole("button", { name: dict.sidebarGames })).toBeTruthy();
    expect(screen.queryByRole("button", { name: dict.sidebarPinned })).toBeNull();

    cleanup();
    renderList([pinnedSession, ...sessions]);
    expect(screen.getByRole("button", { name: dict.sidebarPinned })).toBeTruthy();
    expect(screen.getByRole("button", { name: dict.sidebarGames })).toBeTruthy();

    cleanup();
    renderList([]);
    expect(screen.queryByRole("button", { name: dict.sidebarPinned })).toBeNull();
    expect(screen.queryByRole("button", { name: dict.sidebarGames })).toBeNull();
    expect(screen.getByText(dict.noGames)).toBeTruthy();
  });

  it("cada subsección ordena por última actividad descendente", () => {
    renderList([sessions[0]!, pinnedSession, sessions[1]!]);
    // «Fijados» con la única fijada; «Partidas» con Advent 2 (más reciente) antes que Advent.
    const lists = screen.getAllByRole("list");
    expect(lists).toHaveLength(2);
    const pinnedTitles = within(lists[0]!)
      .getAllByRole("listitem")
      .map((li) => li.querySelector(".title")?.textContent);
    const gameTitles = within(lists[1]!)
      .getAllByRole("listitem")
      .map((li) => li.querySelector(".title")?.textContent);
    expect(pinnedTitles).toEqual(["Fijada"]);
    expect(gameTitles).toEqual(["Advent 2", "Advent"]);
  });

  it("plegar y desplegar una subsección refleja su estado en aria-expanded", () => {
    renderList([pinnedSession, ...sessions]);
    const header = screen.getByRole("button", { name: dict.sidebarGames });
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("false");
    // Solo quedan las filas de la subsección «Fijados».
    expect(screen.getAllByRole("listitem")).toHaveLength(1);

    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("GameList: fila de partida (redesign-main-layout, D7)", () => {
  it("cada fila lleva icono de mando y conserva título y última actividad", () => {
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(document.querySelectorAll(".gamepad")).toHaveLength(sessions.length);
    expect(screen.getByText("Advent 2")).toBeTruthy();
    expect(screen.getAllByText(new RegExp(dict.lastActivity)).length).toBe(sessions.length);
  });

  it("fijar llama a onTogglePin con el estado contrario y aria-pressed refleja el estado", () => {
    const onTogglePin = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={[{ ...sessions[0]!, id: "pinned1", pinned: true }, sessions[1]!]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={onTogglePin}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    const pin1 = screen.getByRole("button", { name: dict.unpin });
    expect(pin1.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(pin1);
    expect(onTogglePin).toHaveBeenCalledWith("pinned1", false);

    const pin2 = screen.getByRole("button", { name: dict.pin });
    expect(pin2.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(pin2);
    expect(onTogglePin).toHaveBeenCalledWith("new", true);
  });

  it("las acciones (fijar y menú) comparten la ranura del indicador y se muestran on hover", () => {
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    const indicator = document.querySelector(".row-indicator");
    const actions = document.querySelector(".row-actions");
    expect(indicator).not.toBeNull();
    expect(actions).not.toBeNull();
    // Las acciones aparecen al pasar el ratón o enfocar la fila; el indicador cede su ranura.
    expect(indicator?.className).toContain("group-hover:opacity-0");
    expect(actions?.className).toContain("opacity-0");
    expect(actions?.className).toContain("group-hover:opacity-100");
    expect(actions?.className).toContain("group-focus-within:opacity-100");
    // En dispositivos sin hover (táctil) el revelado no existe: las acciones permanecen
    // visibles y el indicador cede la ranura (fix-touch-action-visibility).
    expect(actions?.className).toContain("no-hover:opacity-100");
    expect(indicator?.className).toContain("no-hover:hidden");
  });

  it("alinea el mando y la ranura derecha con la línea del título (arriba de la fila)", () => {
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    const li = screen.getByText("Advent 2").closest("li");
    expect(li?.className).toContain("items-start");
    expect(li?.querySelector(".gamepad")?.className).toContain("mt-2.5");
    expect(li?.querySelector(".row-indicator")?.className).toContain("top-2");
    expect(li?.querySelector(".row-actions")?.className).toContain("top-2");
  });

  it("los elementos del menú de la fila llevan icono a la izquierda", () => {
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    expect(
      screen.getByRole("menuitem", { name: dict.renameTitle }).firstElementChild?.tagName,
    ).toBe("svg");
    expect(screen.getByRole("menuitem", { name: dict.delete }).firstElementChild?.tagName).toBe(
      "svg",
    );
  });

  it("renderiza la acción adicional justo debajo de «Nueva partida»", () => {
    render(
      <GameList
        dict={dict}
        sessions={[]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
        belowNewGameAction={<button type="button">Extra</button>}
      />,
    );
    const newGame = screen.getByRole("button", { name: "New game" });
    const extra = screen.getByRole("button", { name: "Extra" });
    // Ambos forman el mismo grupo pegado (misma pareja de botones).
    expect(newGame.parentElement).toBe(extra.parentElement);
    expect(newGame.parentElement?.className).toContain("gap-1");
  });
});

describe("GameList: renombrar en línea (redesign-main-layout, D4)", () => {
  function openRowMenu(): void {
    // El menú «...» de la primera fila (Advent 2, la más reciente).
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
  }

  it("Enter guarda el título editado", async () => {
    const onRename = vi.fn().mockResolvedValue(undefined);
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={onRename}
      />,
    );
    openRowMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: dict.renameTitle }));
    const input = screen.getByRole("textbox", { name: dict.renameTitle });
    fireEvent.change(input, { target: { value: "  Mi aventura  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(onRename).toHaveBeenCalledWith("new", "Mi aventura"));
    // La edición en línea se cierra tras guardar.
    expect(screen.queryByRole("textbox", { name: dict.renameTitle })).toBeNull();
  });

  it("Escape cancela la edición sin guardar", () => {
    const onRename = vi.fn().mockResolvedValue(undefined);
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={onRename}
      />,
    );
    openRowMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: dict.renameTitle }));
    const input = screen.getByRole("textbox", { name: dict.renameTitle });
    fireEvent.change(input, { target: { value: "Otro título" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: dict.renameTitle })).toBeNull();
    expect(onRename).not.toHaveBeenCalled();
    // El título original vuelve a mostrarse.
    expect(screen.getByText("Advent 2")).toBeTruthy();
  });

  it("un error al renombrar conserva el título y avisa", async () => {
    const onRename = vi.fn().mockRejectedValue(new Error("boom"));
    const onError = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={onRename}
        onError={onError}
      />,
    );
    openRowMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: dict.renameTitle }));
    fireEvent.change(screen.getByRole("textbox", { name: dict.renameTitle }), {
      target: { value: "Nuevo" },
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: dict.renameTitle }), { key: "Enter" });
    await waitFor(() => expect(onError).toHaveBeenCalledWith(dict.errorGeneric));
    expect(screen.getByText("Advent 2")).toBeTruthy();
  });
});

describe("GameList: indicadores de actividad (redesign-main-layout, D5)", () => {
  function renderIndicators(extra?: {
    readonly busyId?: string | null;
    readonly activeId?: string | null;
  }) {
    return render(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        activeId={extra?.activeId}
        busyId={extra?.busyId}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
  }

  it("la partida ocupada muestra spinner en su fila", () => {
    renderIndicators({ busyId: "new" });
    const spinner = screen.getByRole("img", { name: dict.busy });
    expect(spinner.closest("li")?.querySelector(".title")?.textContent).toBe("Advent 2");
  });

  it("el punto de no leído aparece con actividad posterior a la última visita", () => {
    renderIndicators({ activeId: "new" });
    // «old» no está abierta y su actividad (2026-01-01) es posterior a la última visita (0).
    expect(document.querySelectorAll(".unread-dot")).toHaveLength(1);
    // La partida abierta no muestra punto aunque tenga actividad.
    const activeRow = screen.getByText("Advent 2").closest("li");
    expect(activeRow?.querySelector(".unread-dot")).toBeNull();
  });

  it("visitar la partida marca la última visita y el punto desaparece", () => {
    const { rerender } = renderIndicators();
    expect(document.querySelectorAll(".unread-dot")).toHaveLength(2);
    setSessionLastSeen("new", Date.now());
    setSessionLastSeen("old", Date.now());
    rerender(
      <GameList
        dict={dict}
        sessions={sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(document.querySelectorAll(".unread-dot")).toHaveLength(0);
  });

  it("sin actividad posterior no hay indicador", () => {
    setSessionLastSeen("new", new Date("2026-06-01T10:00:00.000Z").getTime());
    setSessionLastSeen("old", new Date("2026-06-01T10:00:00.000Z").getTime());
    renderIndicators();
    expect(document.querySelectorAll(".unread-dot")).toHaveLength(0);
    expect(screen.queryByRole("img", { name: dict.busy })).toBeNull();
  });
});

describe("GameList: archivo de partidas (add-session-archive, D2)", () => {
  const base = {
    gameId: "advent",
    activeTurn: 1,
    continuable: true,
    readOnly: false,
    savesSupported: true,
  };
  const inProgress = {
    ...base,
    id: "run",
    title: "En curso",
    lastActivityAt: "2026-02-01T10:00:00.000Z",
    pinned: false,
    archived: false,
  };
  const pinnedOne = {
    ...base,
    id: "pin",
    title: "Fijada",
    lastActivityAt: "2026-03-01T10:00:00.000Z",
    pinned: true,
    archived: false,
  };
  const archivedOne = {
    ...base,
    id: "arc",
    title: "Archivada",
    lastActivityAt: "2026-01-01T10:00:00.000Z",
    pinned: false,
    archived: true,
  };
  /** Fijada y archivada a la vez: el archivo tiene preferencia sobre el fijado. */
  const pinnedArchived = {
    ...base,
    id: "pinc",
    title: "Fijada archivada",
    lastActivityAt: "2026-04-01T10:00:00.000Z",
    pinned: true,
    archived: true,
  };

  function renderArchive(onArchive = vi.fn(), onUnarchive = vi.fn()) {
    render(
      <GameList
        dict={dict}
        sessions={[inProgress, pinnedOne, archivedOne, pinnedArchived]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={onArchive}
        onUnarchive={onUnarchive}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    return { onArchive, onUnarchive };
  }

  /** Contenedor de la subsección cuyo título es el botón indicado. */
  function sectionOf(title: string): HTMLElement {
    return screen.getByRole("button", { name: title }).parentElement as HTMLElement;
  }

  it("agrupa en «Fijados», «Partidas en curso» y «Partidas archivadas», cada una solo con contenido", () => {
    renderArchive();
    expect(within(sectionOf(dict.sidebarPinned)).getByText("Fijada")).toBeTruthy();
    expect(within(sectionOf(dict.sidebarGames)).getByText("En curso")).toBeTruthy();
    const archived = sectionOf(dict.sidebarArchived);
    expect(within(archived).getByText("Archivada")).toBeTruthy();
    // El archivo tiene preferencia: la fijada archivada sale en «Partidas archivadas».
    expect(within(archived).getByText("Fijada archivada")).toBeTruthy();
    expect(within(sectionOf(dict.sidebarPinned)).queryByText("Fijada archivada")).toBeNull();

    cleanup();
    render(
      <GameList
        dict={dict}
        sessions={[inProgress]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    // Sin fijadas ni archivadas, solo existe la subsección «Partidas en curso».
    expect(screen.queryByRole("button", { name: dict.sidebarPinned })).toBeNull();
    expect(screen.queryByRole("button", { name: dict.sidebarArchived })).toBeNull();
    expect(screen.getByRole("button", { name: dict.sidebarGames })).toBeTruthy();
  });

  it("las filas archivadas no muestran fijado ni indicadores de actividad", () => {
    renderArchive();
    const row = screen.getByText("Archivada").closest("li") as HTMLElement;
    expect(within(row).queryByRole("button", { name: dict.pin })).toBeNull();
    expect(within(row).queryByRole("button", { name: dict.unpin })).toBeNull();
    expect(row.querySelector(".row-indicator")).toBeNull();
    // Las filas en curso sí conservan su ranura de indicador.
    const runRow = screen.getByText("En curso").closest("li") as HTMLElement;
    expect(runRow.querySelector(".row-indicator")).not.toBeNull();
  });

  it("el menú de una fila en curso ofrece «Archivar» y llama a onArchive", () => {
    const { onArchive } = renderArchive();
    const row = screen.getByText("En curso").closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: dict.gameMenu }));
    expect(screen.getByRole("menuitem", { name: dict.renameTitle })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: dict.archiveSession }));
    expect(onArchive).toHaveBeenCalledWith("run");
  });

  it("el menú de una fila archivada ofrece «Desarchivar» y llama a onUnarchive", () => {
    const { onUnarchive } = renderArchive();
    const row = screen.getByText("Archivada").closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: dict.gameMenu }));
    // Sin renombrado en archivadas (solo lectura); sí con «Eliminar».
    expect(screen.queryByRole("menuitem", { name: dict.renameTitle })).toBeNull();
    expect(screen.getByRole("menuitem", { name: dict.delete })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: dict.unarchiveSession }));
    expect(onUnarchive).toHaveBeenCalledWith("arc");
  });
});

describe("GameList: exportación e importación de saves (add-save-export-import, D4)", () => {
  function renderList(extra?: {
    readonly games?: typeof games;
    readonly sessions?: readonly (typeof sessions)[number][];
  }) {
    const onExportSave = vi.fn();
    const onRestoreSave = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={extra?.sessions ?? sessions}
        games={extra?.games ?? games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
        onExportSave={onExportSave}
        onRestoreSave={onRestoreSave}
      />,
    );
    return { onExportSave, onRestoreSave };
  }

  it("el menú de una partida con guardado ofrece exportar y restaurar el save", () => {
    const { onExportSave, onRestoreSave } = renderList();
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: dict.exportSave }));
    expect(onExportSave).toHaveBeenCalledWith("new");
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: dict.restoreSave }));
    expect(onRestoreSave).toHaveBeenCalledWith("new");
  });

  it("un juego sin soporte de guardado no ofrece las acciones de save", () => {
    // El soporte de guardado se resuelve por el resumen de la partida (disable-games-from-admin,
    // D4): el catálogo público deja de ser la fuente para las partidas existentes.
    renderList({ sessions: sessions.map((s) => ({ ...s, savesSupported: false })) });
    fireEvent.click(screen.getAllByRole("button", { name: dict.gameMenu })[0]!);
    expect(screen.queryByRole("menuitem", { name: dict.exportSave })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: dict.restoreSave })).toBeNull();
    // El resto del menú se conserva.
    expect(screen.getByRole("menuitem", { name: dict.renameTitle })).toBeTruthy();
  });
});

describe("GameList: partidas de juegos deshabilitados (disable-games-from-admin, D7)", () => {
  const disabledSession = {
    id: "off",
    gameId: "advent",
    title: "Off",
    activeTurn: 1,
    lastActivityAt: "2026-03-01T10:00:00.000Z",
    pinned: false,
    archived: false,
    continuable: true,
    readOnly: true,
    savesSupported: true,
  };

  function renderDisabled() {
    const onExportSave = vi.fn();
    const onRestoreSave = vi.fn();
    render(
      <GameList
        dict={dict}
        sessions={[disabledSession]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
        onExportSave={onExportSave}
        onRestoreSave={onRestoreSave}
      />,
    );
  }

  it("la fila muestra el icono de juego deshabilitado y el título atenuado", () => {
    renderDisabled();
    const icon = screen.getByRole("img", { name: dict.gameDisabled });
    expect(icon.className).toContain("text-zinc-400");
    // El icono de bloqueo SUSTITUYE al del mando, no se suma a él.
    expect(document.querySelectorAll(".gamepad")).toHaveLength(0);
    const title = screen.getByText("Off");
    expect(title.className).toContain("text-zinc-400");
  });

  it("el menú conserva renombrar, eliminar y exportar, y oculta la importación", () => {
    renderDisabled();
    fireEvent.click(screen.getByRole("button", { name: dict.gameMenu }));
    expect(screen.getByRole("menuitem", { name: dict.renameTitle })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: dict.delete })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: dict.exportSave })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: dict.restoreSave })).toBeNull();
  });
});

describe("GameList: carga progresiva del listado (add-session-infinite-scroll, D2)", () => {
  stubIntersectionObserver();

  function renderList(extra?: {
    readonly onLoadMore?: () => void;
    readonly loadingMore?: boolean;
    readonly sessions?: readonly (typeof sessions)[number][];
  }) {
    return render(
      <GameList
        dict={dict}
        sessions={extra?.sessions ?? sessions}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
        onLoadMore={extra?.onLoadMore}
        loadingMore={extra?.loadingMore}
      />,
    );
  }

  it("el centinela pide la página siguiente cuando intersecta", () => {
    const onLoadMore = vi.fn();
    renderList({ onLoadMore });
    expect(MockIntersectionObserver.instances).toHaveLength(1);
    MockIntersectionObserver.instances[0]!.intersect();
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it("durante la carga se muestra el indicador «Cargando más...» con role=status", () => {
    renderList({ onLoadMore: vi.fn(), loadingMore: true });
    expect(screen.getByRole("status").textContent).toBe(dict.loadingMore);
  });

  it("sin página en vuelo el indicador desaparece", () => {
    renderList({ onLoadMore: vi.fn(), loadingMore: false });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("al no quedar partidas (sin onLoadMore) no se observa el centinela", () => {
    renderList();
    expect(MockIntersectionObserver.instances).toHaveLength(0);
  });

  it("las partidas de la página siguiente se reagrupan en sus subsecciones", () => {
    const { rerender } = renderList();
    expect(screen.queryByText(dict.sidebarPinned)).toBeNull();
    const pinned = { ...sessions[0]!, id: "pin", title: "Fijada", pinned: true };
    rerender(
      <GameList
        dict={dict}
        sessions={[...sessions, pinned]}
        games={games}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    const section = screen.getByText(dict.sidebarPinned).closest("div");
    expect(within(section!).getByText("Fijada")).toBeTruthy();
  });
});

describe("GameList: navegación con flechas (add-keyboard-shortcuts, D3)", () => {
  /** Filas de las dos subsecciones en orden de DOM: fijada primero, luego en curso. */
  const mixed = [
    {
      ...sessions[1]!,
      id: "pin",
      title: "Fijada",
      pinned: true,
      lastActivityAt: "2026-04-01T10:00:00.000Z",
    },
    ...sessions,
  ];

  function renderList(onOpen = vi.fn()): { onOpen: () => void } {
    render(
      <GameList
        dict={dict}
        sessions={mixed}
        games={games}
        onOpen={onOpen}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    return { onOpen };
  }

  /** Botones principales de las filas, en orden de DOM (a través de subsecciones). */
  function rowButtons(): HTMLButtonElement[] {
    return Array.from(document.querySelectorAll<HTMLButtonElement>("[data-row-button]"));
  }

  it("ArrowDown mueve el foco a la fila siguiente, a través de subsecciones", () => {
    renderList();
    const [first, second, third] = rowButtons();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    first!.focus();
    fireEvent.keyDown(first!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(third);
  });

  it("ArrowUp devuelve el foco a la fila anterior", () => {
    renderList();
    const [first, second] = rowButtons();
    second!.focus();
    fireEvent.keyDown(second!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(first);
  });

  it("los extremos no envuelven el foco", () => {
    renderList();
    const [first, , third] = rowButtons();
    first!.focus();
    fireEvent.keyDown(first!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(first);
    third!.focus();
    fireEvent.keyDown(third!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(third);
  });

  it("Enter abre la partida de la fila enfocada tras navegar con flechas", () => {
    const { onOpen } = renderList();
    const [first, second] = rowButtons();
    first!.focus();
    fireEvent.keyDown(first!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(second);
    // El navegador activa el botón enfocado con Enter de forma nativa; jsdom no sintetiza ese
    // click, así que la prueba lo dispara tras la tecla (la fila es un botón: D3).
    fireEvent.keyDown(second!, { key: "Enter" });
    fireEvent.click(second!);
    expect(onOpen).toHaveBeenCalledWith("new");
  });
});

describe("GameList: iconos de fila equiparados (ajuste UI de sidebar)", () => {
  function renderRows(sessionList: readonly (typeof sessions)[number][], onOpen = vi.fn()) {
    render(
      <GameList
        dict={dict}
        sessions={sessionList}
        games={games}
        onOpen={onOpen}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onRename={vi.fn().mockResolvedValue(undefined)}
      />,
    );
  }

  it("el mando usa el mismo color (zinc-800) y arranque (ml-2) que los iconos de la sidebar", () => {
    renderRows(sessions);
    const gamepad = document.querySelector(".gamepad");
    expect(gamepad?.className).toContain("text-zinc-800");
    expect(gamepad?.className).toContain("ml-2");
  });

  it("la marca de finalizada de una fila sin guardado no desplaza el mando", () => {
    renderRows([{ ...sessions[0]!, continuable: false }]);
    const li = screen.getByText("Advent").closest("li") as HTMLElement;
    const gamepad = li.querySelector(".gamepad") as HTMLElement;
    const mark = screen.getByRole("img", { name: dict.lockedGame });
    // El mando ancla la fila a la izquierda; la marca va después.
    expect(gamepad.compareDocumentPosition(mark)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
