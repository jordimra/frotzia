import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { COMPACT_PANEL_CLASS, MODAL_PANEL_CLASS, ModalShell } from "./ModalShell.js";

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

  it("el accesorio de título se renderiza en la cabecera, junto al título", () => {
    render(
      <ModalShell titleId="modal-title" title="Título" titleAccessory={<span>Extra</span>}>
        <p>Contenido</p>
      </ModalShell>,
    );
    const heading = screen.getByRole("heading", { name: "Título" });
    const accessory = screen.getByText("Extra");
    // Mismo contenedor que el título: comparten altura (cabecera del panel).
    expect(accessory.parentElement).toBe(heading.parentElement);
  });

  it("la geometría por defecto es de alto fijo y ancho único para los modales grandes", () => {
    // Contrato de uniformidad: los diálogos sin `compact` usan MODAL_PANEL_CLASS, así que basta
    // con fijar aquí el alto fijo (75dvh —unidades dinámicas del viewport, adaptadas a las barras
    // de los navegadores móviles—, independiente del contenido), el ancho único (intermedio
    // entre max-w-xl y max-w-6xl, a petición del usuario: las tablas del panel de
    // administración necesitaban más que el ancho original, pero el doble resultaba excesivo)
    // y el padding reducido en pantallas estrechas (add-responsive-ui).
    expect(MODAL_PANEL_CLASS).toContain("h-[75dvh]");
    expect(MODAL_PANEL_CLASS).toContain("max-w-4xl");
    expect(MODAL_PANEL_CLASS).toContain("p-4");
    expect(MODAL_PANEL_CLASS).toContain("md:p-5");
    // La capa de fondo también reduce su padding en pantallas estrechas.
    render(
      <ModalShell titleId="t" title="T">
        C
      </ModalShell>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.parentElement?.className).toContain("p-2 md:p-4");
  });

  it("compact dimensiona el panel de forma compacta y ajustada al contenido", () => {
    // polish-conversation-ui: los diálogos de confirmación usan el panel compacto (alto
    // automático con tope de viewport y desplazamiento interno, ancho moderado) en lugar del
    // panel grande de alto fijo.
    render(
      <ModalShell titleId="t" title="T" compact>
        C
      </ModalShell>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toBe(COMPACT_PANEL_CLASS);
    expect(dialog.className).toContain("max-w-md");
    expect(dialog.className).toContain("max-h-[85dvh]");
    expect(dialog.className).not.toContain("h-[75dvh]");
  });
});
