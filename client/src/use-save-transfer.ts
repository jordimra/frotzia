/**
 * Transferencia de saves (decompose-app-component): exportación del último save de una partida
 * como fichero y flujo de restauración con confirmación explícita (add-save-export-import).
 * También posee el aviso informativo resultante (`info`) y el nonce de recarga de la conversación
 * abierta tras importar.
 */
import { useRef, useState, type ChangeEvent } from "react";
import { api, ApiError, type SessionSummary } from "./api.js";
import type { Dict } from "./i18n.js";
import { fileStamp } from "./date-format.js";

/**
 * Nombre del fichero exportado de una partida: `<título>_<yyyyMMdd_hhmmss>.qzl` — el título como
 * prefijo y la última actividad (marca de tiempo local) como sufijo. El título se sanea de los
 * caracteres no válidos en nombres de fichero; si queda vacío, se conserva el nombre del servidor.
 */
function exportFilename(session: SessionSummary | undefined, serverName: string): string {
  // Sanea el título: fuera los caracteres prohibidos en nombres de fichero y los saltos de
  // línea/tabulaciones (colapsados a un espacio); el trim descarta los espacios sobrantes.
  const title = (session?.title ?? "")
    .replaceAll(/[\\/:*?"<>|\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const ext = serverName.slice(serverName.lastIndexOf("."));
  if (!title || session === undefined) return serverName;
  return `${title}_${fileStamp(session.lastActivityAt)}${ext}`;
}

export interface UseSaveTransferParams {
  readonly dict: Dict;
  /** Listado vigente: el nombre del fichero exportado toma el título de la partida. */
  readonly sessions: readonly SessionSummary[];
  /** Id de la conversación abierta (null en vista de lista): su historial se recarga al importar. */
  readonly openSessionId: string | null;
  readonly loadList: () => Promise<void>;
  readonly onError: (message: string) => void;
}

export interface PendingRestore {
  readonly id: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

export function useSaveTransfer({
  dict,
  sessions,
  openSessionId,
  loadList,
  onError,
}: UseSaveTransferParams) {
  /** Aviso informativo (no error) mostrado bajo la cabecera, p. ej. la restauración de un save. */
  const [info, setInfo] = useState<string | null>(null);
  /** Save externo elegido para importar: partida destino y bytes (add-save-export-import, D4). */
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  /** Partida a la que pertenece el selector de fichero abierto para restaurar. */
  const restoreTargetRef = useRef<string | null>(null);
  /** Selector de fichero oculto del flujo de restauración (add-save-export-import, D4). */
  const restoreFileRef = useRef<HTMLInputElement>(null);
  /** Nonce de recarga de la conversación abierta: un import sustituye su historial y la recarga. */
  const [reloadNonce, setReloadNonce] = useState(0);

  /** Descarga el último save de la partida como fichero (add-save-export-import, D4). */
  async function exportSave(id: string): Promise<void> {
    setInfo(null);
    try {
      const { bytes, filename } = await api.exportSessionSave(id);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = exportFilename(
        sessions.find((s) => s.id === id),
        filename,
      );
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      onError(dict.errorGeneric);
    }
  }

  /** Abre el selector de fichero del flujo de restauración para la partida indicada (D4). */
  function pickRestoreSave(id: string): void {
    restoreTargetRef.current = id;
    restoreFileRef.current?.click();
  }

  /** El fichero elegido pasa a la confirmación explícita; cancelar el selector no hace nada. */
  async function onRestoreFileChosen(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const target = restoreTargetRef.current;
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (target === null || file === undefined) return;
    setPendingRestore({ id: target, bytes: new Uint8Array(await file.arrayBuffer()) });
  }

  /**
   * Confirma la importación: el servidor reemplaza el historial por el save base y la partida
   * continúa desde él (D3). En éxito se avisa y, si es la partida abierta, se recarga la
   * conversación; un save inválido de la historia se comunica con `restoreSaveInvalid`.
   */
  async function confirmRestore(): Promise<void> {
    const pending = pendingRestore;
    setPendingRestore(null);
    if (pending === null) return;
    try {
      await api.importSessionSave(pending.id, pending.bytes);
      setInfo(dict.restoredNotice);
      await loadList();
      if (openSessionId === pending.id) {
        setReloadNonce((n) => n + 1);
      }
    } catch (err) {
      onError(
        err instanceof ApiError && err.status === 400 ? dict.restoreSaveInvalid : dict.errorGeneric,
      );
    }
  }

  /** Cancela la confirmación pendiente: el fichero elegido se descarta sin importar nada. */
  function cancelRestore(): void {
    setPendingRestore(null);
  }

  return {
    info,
    pendingRestore,
    reloadNonce,
    restoreFileRef,
    exportSave,
    pickRestoreSave,
    onRestoreFileChosen,
    confirmRestore,
    cancelRestore,
  };
}
