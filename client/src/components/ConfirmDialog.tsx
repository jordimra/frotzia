import { useState } from "react";
import type { Dict } from "../i18n.js";
import { ModalShell } from "./ModalShell.js";

interface Props {
  readonly dict: Dict;
  readonly title: string;
  readonly message: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  /**
   * Texto esperado para confirmar (disable-games-from-admin, D5): con él se muestra la consigna
   * y un campo de texto; el botón de confirmar queda deshabilitado hasta la coincidencia exacta
   * tras recortar (sensible a mayúsculas). El montaje fresco del diálogo reinicia el campo en
   * cada apertura.
   */
  readonly expectedText?: string;
}

/**
 * Diálogo modal de confirmación: panel compacto ajustado al contenido (polish-conversation-ui),
 * el mensaje se centra en el cuerpo y los botones quedan al pie; la capa de fondo sigue cubriendo
 * toda la ventana. Con `expectedText` se añade la consigna y el campo de texto de confirmación.
 */
export function ConfirmDialog({ dict, title, message, onConfirm, onCancel, expectedText }: Props) {
  const [value, setValue] = useState("");
  const blocked = expectedText !== undefined && value.trim() !== expectedText;
  return (
    <ModalShell titleId="confirm-title" title={title} onEscape={onCancel} compact>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3">
        <p className="m-0 text-center text-sm text-zinc-700">{message}</p>
        {expectedText !== undefined && (
          <>
            <p className="m-0 text-center text-sm text-zinc-500">{dict.disableGameConfirmPrompt}</p>
            <input
              type="text"
              aria-label={dict.disableGameConfirmPrompt}
              className="w-full rounded-md border border-zinc-300 bg-zinc-100 px-3 py-1.5 text-sm text-zinc-900"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
        >
          {dict.cancel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={blocked}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {dict.confirm}
        </button>
      </div>
    </ModalShell>
  );
}
