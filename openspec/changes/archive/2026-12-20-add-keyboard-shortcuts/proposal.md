# Proposal

## Why

La interfaz es totalmente usable con ratón, pero la navegación por teclado (buscar, cerrar capas superpuestas, recorrer el listado de partidas) obliga a alternar dispositivos. El usuario lo señaló como funcionalidad no crítica pero valiosa: se propone un conjunto mínimo de atajos sin UI de reconfiguración.

## What Changes

- **Ctrl/Cmd+K** o **«/»** (fuera de campos de texto): abren la búsqueda y colocan el foco en su campo (requiere el campo de `add-global-search`; se aplica después).
- **Escape**: cierra la capa superior abierta (diálogo, si hay; si no, menú; si no, campo de búsqueda), unificando el comportamiento hoy disperso.
- **Flechas arriba/abajo** con el foco en el listado del panel lateral: desplazan el foco entre las filas de partidas visibles; **Enter** abre la partida enfocada (comportamiento nativo del botón).
- Los atajos MUST ignorarse mientras se escribe en un campo de texto (salvo Escape).
- Sin UI de personalización de atajos ni claves i18n nuevas (no hay texto visible).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: se añade un requisito nuevo sobre los atajos de teclado de la interfaz.

## Impact

- Cliente: `client/src/App.tsx` (listener global de atajos, capas Escape), `client/src/components/GameList.tsx` (navegación con flechas entre filas), diálogos existentes (Escape unificado si algún diálogo no lo tuviera).
- Tests: `client/src/App.test.tsx`, `client/src/components/GameList.test.tsx`.
- Sin impacto en servidor, API ni despliegue.
