import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Geometría compartida de los diálogos modales: todos los modales tienen el mismo ancho y el
 * mismo alto, fijo e independiente del contenido; el contenido se desplaza dentro del panel.
 * El alto usa unidades dinámicas del viewport (`dvh`) para no exceder la ventana visible con
 * las barras de los navegadores móviles, y el padding se reduce en pantallas estrechas.
 */
export const MODAL_PANEL_CLASS =
  "dialog flex h-[75dvh] w-full max-w-4xl flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-4 shadow-2xl md:p-5";

interface Props {
  readonly titleId: string;
  readonly title: string;
  /**
   * Contenido opcional acompañado al título en la cabecera del panel (alineado a la
   * derecha): p. ej. el conmutador de pestañas de la biblioteca.
   */
  readonly titleAccessory?: ReactNode;
  /**
   * Escape equivale a la acción de cancelación/cierre del diálogo (add-keyboard-shortcuts, D2):
   * se gestiona en el armazón para que todos los modales se comporten igual, respetando el
   * bloqueo de cada diálogo (p. ej. NewGameDialog en creación no pasa callback).
   */
  readonly onEscape?: () => void;
  /** Contenido del panel debajo del título; cada diálogo gestiona su zona de scroll interna. */
  readonly children: ReactNode;
}

/**
 * Armazón común de los diálogos modales: superposición a pantalla completa, panel de tamaño
 * fijo y título. Se renderiza en document.body mediante portal para cubrir toda la ventana
 * aunque el panel lateral esté inert (patrón heredado de NewGameDialog).
 */
export function ModalShell({ titleId, title, titleAccessory, onEscape, children }: Props) {
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-2 md:p-4"
      onKeyDown={(e) => {
        // El keydown burbuja desde cualquier punto del panel hasta la superposición.
        if (e.key === "Escape") onEscape?.();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={MODAL_PANEL_CLASS}>
        {/* Cabecera: título a la izquierda y accesorio opcional a la derecha. */}
        <div className="flex shrink-0 items-center justify-between gap-2">
          <h2 id={titleId} className="m-0 text-base font-semibold text-zinc-900">
            {title}
          </h2>
          {titleAccessory}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
