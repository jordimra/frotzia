import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Geometría compartida de los diálogos modales: todos los modales comparten el mismo ancho y el
 * contenido se desplaza dentro del panel. El alto usa unidades dinámicas del viewport (`dvh`)
 * para no exceder la ventana visible con las barras de los navegadores móviles, y el padding se
 * reduce en pantallas estrechas. Los diálogos de confirmación (`compact`) se dimensionan de forma
 * compacta y ajustada a su contenido en lugar del panel grande de resto de modales.
 */
export const MODAL_PANEL_CLASS =
  "dialog flex h-[75dvh] w-full max-w-4xl flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-4 shadow-2xl md:p-5";

/** Panel compacto: alto automático según el contenido, con tope de viewport y desplazamiento interno. */
export const COMPACT_PANEL_CLASS =
  "dialog flex max-h-[85dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-xl border border-zinc-300 bg-white p-4 shadow-2xl md:p-5";

/**
 * Panel con el ancho reducido a 2/3 del compartido (max-w-4xl = 56rem → 37.5rem); el resto de la
 * geometría es idéntica. Lo usan los modales con lista de juegos («Nueva partida», «Biblioteca»).
 */
export const TWO_THIRDS_PANEL_CLASS =
  "dialog flex h-[75dvh] w-full max-w-[37.5rem] flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-4 shadow-2xl md:p-5";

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
  /**
   * Panel compacto acorde al contenido en vez del panel grande compartido (polish-conversation-ui):
   * lo usan los diálogos de confirmación, cuyo mensaje y botones no justifican un modal de tamaño
   * fijo grande. El resto de modales mantiene la geometría por defecto.
   */
  readonly compact?: boolean;
  /**
   * Geometría del panel personalizada en vez de la por defecto o compacta (p. ej. NewGameDialog,
   * que reduce el ancho a 2/3 del panel compartido manteniendo el resto de la geometría).
   */
  readonly panelClassName?: string;
  /** Contenido del panel debajo del título; cada diálogo gestiona su zona de scroll interna. */
  readonly children: ReactNode;
}

/**
 * Armazón común de los diálogos modales: superposición a pantalla completa, panel de tamaño
 * fijo (o compacto con `compact`) y título. Se renderiza en document.body mediante portal para
 * cubrir toda la ventana aunque el panel lateral esté inert (patrón heredado de NewGameDialog).
 */
export function ModalShell({
  titleId,
  title,
  titleAccessory,
  onEscape,
  compact,
  panelClassName,
  children,
}: Props) {
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-2 md:p-4"
      onKeyDown={(e) => {
        // El keydown burbuja desde cualquier punto del panel hasta la superposición.
        if (e.key === "Escape") onEscape?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={panelClassName ?? (compact ? COMPACT_PANEL_CLASS : MODAL_PANEL_CLASS)}
      >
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
