import type { Dict } from "../i18n.js";

interface Props {
  readonly dict: Dict;
  readonly title: string;
  readonly message: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function ConfirmDialog({ dict, title, message, onConfirm, onCancel }: Props) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="dialog">
      <h2 id="confirm-title">{title}</h2>
      <p>{message}</p>
      <button type="button" onClick={onConfirm}>
        {dict.confirm}
      </button>
      <button type="button" onClick={onCancel}>
        {dict.cancel}
      </button>
    </div>
  );
}
