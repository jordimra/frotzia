# Proposal

## Why

Al borrar una partida, el diálogo de confirmación solo oscurece el panel lateral y aparece dentro de él, en lugar de cubrir toda la ventana. El `<nav>` del panel lleva siempre una `transform` (`translate-x-0` con `transition-[transform,width]`) y `overflow-hidden`. Una `transform` convierte al elemento en bloque contenedor de sus descendientes `position: fixed`, así que el `fixed inset-0` de `ConfirmDialog` se calcula respecto al panel de 288 px y no respecto a la ventana. Además, el `overflow-hidden` recorta lo que sobresale. El mismo defecto afecta a la confirmación de crear partida en juegos sin guardado, que también se muestra desde `GameList`.

## What Changes

- `ConfirmDialog` se renderiza en `document.body` mediante un portal de React. Así su superposición cubre toda la ventana (`fixed inset-0`) con independencia del ancestro que lo monte.
- El diálogo conserva su comportamiento actual: `role="dialog"`, `aria-modal`, botones Cancelar y Confirmar, y las mismas cadenas.
- Se añaden pruebas que comprueban que el diálogo se monta fuera del panel lateral y que se cierra al cancelar o confirmar.
- No hay cambios de API ni de servidor.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: se añade el requisito de que los diálogos de confirmación sean modales sobre toda la ventana, con independencia de dónde se disparen. Aplica al borrado de partidas, a la creación de partidas en juegos sin guardado, a la edición con rollback y al reinicio.

## Impact

- Código: `client/src/components/ConfirmDialog.tsx`, que pasa a usar un portal. `GameList.tsx` y `Conversation.tsx` lo consumen sin cambios de interfaz.
- Pruebas: `client/src/components/GameList.test.tsx` y `Conversation.test.tsx`. Las consultas `screen.getByRole("dialog")` siguen funcionando con un portal en `document.body`.
- Sin dependencias nuevas: `createPortal` viene de `react-dom`, que el cliente ya usa.
