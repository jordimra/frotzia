/**
 * Diálogo de confirmación (add-save-export-import y borrado de partidas): Escape unificado con
 * la cancelación (add-keyboard-shortcuts).
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog.js";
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
