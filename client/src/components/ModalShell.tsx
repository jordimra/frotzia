import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Geometría compartida de los diálogos modales: todos los modales tienen el mismo ancho y el
 * mismo alto, fijo e independiente del contenido; el contenido se desplaza dentro del panel.
 */
export const MODAL_PANEL_CLASS =
  "dialog flex h-[75vh] w-full max-w-xl flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 shadow-2xl";

interface Props {
  readonly titleId: string;
  readonly title: string;
  /** Contenido del panel debajo del título; cada diálogo gestiona su zona de scroll interna. */
  readonly children: ReactNode;
}

/**
 * Armazón común de los diálogos modales: superposición a pantalla completa, panel de tamaño
 * fijo y título. Se renderiza en document.body mediante portal para cubrir toda la ventana
 * aunque el panel lateral esté inert (patrón heredado de NewGameDialog).
 */
export function ModalShell({ titleId, title, children }: Props) {
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={MODAL_PANEL_CLASS}>
        <h2 id={titleId} className="m-0 shrink-0 text-base font-semibold text-zinc-900">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
