/**
 * Diálogo de confirmación (add-save-export-import y borrado de partidas): Escape unificado con
 * la cancelación (add-keyboard-shortcuts) y panel compacto ajustado al contenido
 * (polish-conversation-ui).
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { COMPACT_PANEL_CLASS } from "./ModalShell.js";
import { dictFor } from "../i18n.js";

const dict = dictFor("en");

afterEach(() => {
  cleanup();
});

describe("ConfirmDialog: Escape (add-keyboard-shortcuts)", () => {
  it("Escape cancela, equivalente al botón de cancelación", () => {
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        dict={dict}
        title={dict.delete}
        message={dict.deleteWarning}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("ConfirmDialog: geometría compacta (polish-conversation-ui)", () => {
  it("usa el panel compacto y conserva el mensaje y los botones", () => {
    render(
      <ConfirmDialog
        dict={dict}
        title={dict.delete}
        message={dict.deleteWarning}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toBe(COMPACT_PANEL_CLASS);
    expect(screen.getByText(dict.deleteWarning)).toBeTruthy();
    expect(screen.getByRole("button", { name: dict.confirm })).toBeTruthy();
    expect(screen.getByRole("button", { name: dict.cancel })).toBeTruthy();
  });
});

describe("ConfirmDialog: confirmación por texto esperado (disable-games-from-admin, D5)", () => {
  it("sin expectedText el botón de confirmar queda activo", () => {
    render(
      <ConfirmDialog
        dict={dict}
        title={dict.delete}
        message={dict.deleteWarning}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: dict.confirm })).toHaveProperty("disabled", false);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("expectedText muestra la consigna y bloquea confirmar hasta la coincidencia exacta", () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        dict={dict}
        title={dict.disableGame}
        message={dict.disableGameWarning}
        expectedText="Advent"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText(dict.disableGameConfirmPrompt)).toBeTruthy();
    const input = screen.getByRole("textbox", { name: dict.disableGameConfirmPrompt });
    const confirm = screen.getByRole("button", { name: dict.confirm });
    expect(confirm).toHaveProperty("disabled", true);
    // La coincidencia es exacta y sensible a mayúsculas.
    fireEvent.change(input, { target: { value: " advent " } });
    expect(confirm).toHaveProperty("disabled", true);
    // Los extremos se recortan; el resto debe coincidir tal cual.
    fireEvent.change(input, { target: { value: "  Advent  " } });
    expect(confirm).toHaveProperty("disabled", false);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
