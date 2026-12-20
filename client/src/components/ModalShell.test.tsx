import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MODAL_PANEL_CLASS, ModalShell } from "./ModalShell.js";

afterEach(() => {
  cleanup();
});

describe("ModalShell: armazón común de los diálogos modales", () => {
  it("renderiza en un portal con el diálogo, el título y el contenido", () => {
    render(
      <ModalShell titleId="modal-title" title="Título">
        <p>Contenido</p>
      </ModalShell>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("modal-title");
    expect(dialog.className).toBe(MODAL_PANEL_CLASS);
    expect(screen.getByRole("heading", { name: "Título" })).toBeTruthy();
    expect(screen.getByText("Contenido")).toBeTruthy();
    // El portal cuelga de document.body, no del árbol del componente.
    expect(document.body.contains(dialog)).toBe(true);
  });

  it("la geometría compartida es de alto fijo y ancho único para todos los modales", () => {
    // Contrato de uniformidad: todos los diálogos usan MODAL_PANEL_CLASS, así que basta con
    // fijar aquí el alto fijo (75vh, independiente del contenido) y el ancho único.
    expect(MODAL_PANEL_CLASS).toContain("h-[75vh]");
    expect(MODAL_PANEL_CLASS).toContain("max-w-xl");
  });
});
