/**
 * Diálogo «Más juegos…» (add-configurable-games-folder, 6.2): lista completa ordenable por
 * título A–Z/Z–A, filtro de texto sin distinción de mayúsculas, selección que notifica al padre
 * y cancelación sin efectos.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MoreGamesDialog } from "./MoreGamesDialog.js";
import { dictFor } from "../i18n.js";
import type { GameItem } from "../api.js";

const dict = dictFor("en");

const games: GameItem[] = [
  { id: "z", title: "zork", savesSupported: true },
  { id: "a", title: "advent", savesSupported: true },
  { id: "m", title: "mindflower", savesSupported: true },
];

afterEach(cleanup);

function titles(): (string | null)[] {
  return screen.getAllByRole("listitem").map((li) => li.textContent);
}

describe("MoreGamesDialog (add-configurable-games-folder, 6.2)", () => {
  it("ordena por título A–Z y al conmutar muestra Z–A", () => {
    render(<MoreGamesDialog dict={dict} games={games} onSelect={vi.fn()} onCancel={vi.fn()} />);
    expect(titles()).toEqual(["advent", "mindflower", "zork"]);
    fireEvent.click(screen.getByRole("button", { name: dict.sortAZ }));
    expect(titles()).toEqual(["zork", "mindflower", "advent"]);
  });

  it("filtra por título sin distinción de mayúsculas", () => {
    render(<MoreGamesDialog dict={dict} games={games} onSelect={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText(dict.gamesFilter), {
      target: { value: "ZOR" },
    });
    expect(titles()).toEqual(["zork"]);
  });

  it("elegir un juego lo notifica al padre para que fije la selección", () => {
    const onSelect = vi.fn();
    render(<MoreGamesDialog dict={dict} games={games} onSelect={onSelect} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "mindflower" }));
    expect(onSelect).toHaveBeenCalledWith("m");
  });

  it("cancelar no cambia la selección", () => {
    const onSelect = vi.fn();
    const onCancel = vi.fn();
    render(<MoreGamesDialog dict={dict} games={games} onSelect={onSelect} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: dict.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
