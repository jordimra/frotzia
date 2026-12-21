/**
 * Edición de título en línea compartida por Conversation (cabecera) y GameList (fila): input
 * controlado que confirma con Enter o blur y cancela con Escape. El componente padre conserva el
 * borrador y la lógica de commit (trim, descarte de vacío/igual y tratamiento del error).
 */
export function InlineRename(p: {
  readonly value: string;
  readonly ariaLabel: string;
  /** Clases adicionales del input (p. ej. el tope de ancho de Conversation). */
  readonly className?: string;
  readonly onChange: (text: string) => void;
  readonly onCommit: (text: string) => void;
  readonly onCancel: () => void;
}) {
  return (
    <input
      aria-label={p.ariaLabel}
      value={p.value}
      autoFocus
      onChange={(e) => p.onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") p.onCommit(p.value);
        if (e.key === "Escape") p.onCancel();
      }}
      onBlur={() => p.onCommit(p.value)}
      className={`w-full rounded border border-zinc-300 bg-white px-1 py-0.5 text-sm text-zinc-900 focus:outline-none${
        p.className !== undefined ? ` ${p.className}` : ""
      }`}
    />
  );
}
