import { createPortal } from "react-dom";
import type { Dict } from "../i18n.js";

interface Props {
  readonly dict: Dict;
  readonly title: string;
  readonly message: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/** Diálogo modal de confirmación: superposición renderizada en document.body mediante portal. */
export function ConfirmDialog({ dict, title, message, onConfirm, onCancel }: Props) {
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="dialog flex w-full max-w-md flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 shadow-2xl"
      >
        <h2 id="confirm-title" className="m-0 text-base font-semibold text-zinc-900">
          {title}
        </h2>
        <p className="m-0 text-sm text-zinc-700">{message}</p>
        <div className="flex justify-end gap-2">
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
      </div>
    </div>,
    document.body,
  );
}
