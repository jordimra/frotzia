import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  /** Elemento ancla (el botón que abrió el menú): se usa para posicionar el menú. */
  readonly anchor: HTMLElement;
  /** «bottom» despliega el menú debajo del ancla; «top» encima (pie del panel lateral). */
  readonly placement?: "top" | "bottom";
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * Menú desplegable accesible (redesign-main-layout, D6/D7): se renderiza en un portal de
 * `document.body` con posición fija calculada a partir del ancla, de modo que el contenedor
 * desplazable del panel lateral no lo recorta. Los elementos deben llevar `role="menuitem"`;
 * al pulsar uno el menú se cierra (además se cierra con click fuera y con Escape).
 */
export function MenuPopover({ anchor, placement = "bottom", onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent): void => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchor, onClose]);

  const rect = anchor.getBoundingClientRect();
  // Se recorta a la izquierda para que el menú no se salga de la ventana por la derecha.
  const left = Math.max(4, Math.min(rect.left, window.innerWidth - 220));
  const style =
    placement === "top"
      ? { left, bottom: window.innerHeight - rect.top + 4 }
      : { left, top: rect.bottom + 4 };

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={style}
      className="fixed z-50 min-w-44 rounded-md border border-zinc-200 bg-white py-1 shadow-lg"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("[role='menuitem']")) onClose();
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
