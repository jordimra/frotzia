import type { Dict } from "../i18n.js";

interface Props {
  readonly dict: Dict;
  readonly title: string;
  readonly message: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/** Diálogo modal de confirmación: superposición fija con el panel como role="dialog". */
export function ConfirmDialog({ dict, title, message, onConfirm, onCancel }: Props) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="dialog flex w-full max-w-md flex-col gap-4 rounded-xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl"
      >
        <h2 id="confirm-title" className="m-0 text-base font-semibold text-zinc-100">
          {title}
        </h2>
        <p className="m-0 text-sm text-zinc-300">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800"
          >
            {dict.cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-md bg-zinc-100 px-3 py-1.5 text-sm font-medium text-zinc-900 hover:bg-white"
          >
            {dict.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
