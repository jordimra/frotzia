import type { Dict } from "../i18n.js";
import { ModalShell } from "./ModalShell.js";

interface Props {
  readonly dict: Dict;
  readonly title: string;
  readonly message: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/**
 * Diálogo modal de confirmación: mismo panel de tamaño fijo que el resto de modales
 * (ModalShell); el mensaje se centra en el cuerpo y los botones quedan fijos al pie.
 */
export function ConfirmDialog({ dict, title, message, onConfirm, onCancel }: Props) {
  return (
    <ModalShell titleId="confirm-title" title={title} onEscape={onCancel}>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <p className="m-0 text-center text-sm text-zinc-700">{message}</p>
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
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700"
        >
          {dict.confirm}
        </button>
      </div>
    </ModalShell>
  );
}
