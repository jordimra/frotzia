# Tasks

## 1. Shell: panel lateral y modales

- [x] 1.1 En `client/src/App.tsx`: el nav superpuesto pasa de `w-[340px]` a `w-[min(85vw,340px)]` (conservando `md:w-[340px]`/`md:w-0` y la transición) y su div interno de `w-[340px]` a `w-full` (D2). Verificación: test de `App.test.tsx` asserta las clases de anchura del nav (abierto y colapsado).
- [x] 1.2 En `client/src/components/ModalShell.tsx`: `MODAL_PANEL_CLASS` con `h-[75dvh]` y `p-4 md:p-5`, y capa de fondo `p-2 md:p-4` (D5); el resto de la geometría no cambia. Verificación: `ModalShell.test.tsx` asserta `h-[75dvh]` y conserva la aserción de `max-w-4xl`.
- [x] 1.3 Inspeccionar `Conversation.tsx`, `Login.tsx` y `SettingsDialog.tsx` en busca de anchuras fijas que desborden; corregir solo si hay hallazgos, con la pauta `md:` (D7). Verificación: revisión visual de las clases y, si se modifica algo, test correspondiente.

## 2. Listados de juegos y diálogos

- [x] 2.1 En `client/src/components/game-row-grid.ts`: plantillas responsivas de `GAME_ROW_COLS_CLASS` y `GAME_ROW_COLS_ADMIN_CLASS` (2 columnas bajo `md`, las actuales en `md+`), escritas completas para el escáner de Tailwind (D3). Verificación: `npm run build` y revisión del CSS generado con las clases arbitrarias.
- [x] 2.2 En `LibraryDialog.tsx`: celdas de versión y descripción (fila y cabecera) con `hidden md:block`; fila de filtros con `flex-wrap` (D3/D6). Verificación: test de `LibraryDialog.test.tsx` asserta las clases ocultas responsivas del ajuste y del filtro; el detalle del juego sigue mostrando versión/release/descripción.
- [x] 2.3 En `NewGameDialog.tsx`: celdas de versión y descripción (fila y cabecera) con `hidden md:block`; rejilla de opciones `grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2` (D3/D4). Verificación: test de `NewGameDialog.test.tsx` asserta `grid-cols-1` y `md:grid-cols-2` (conserva la aserción existente de `grid-cols-2`) y las clases ocultas de las celdas.
- [x] 2.4 En `AdminDialog.tsx`: tira de pestañas con `flex-wrap`; celdas de versión, descripción, idioma y verbo (fila y cabecera) con `hidden md:block` (D3/D6). Verificación: test de `AdminDialog.test.tsx` asserta `flex-wrap` en la tira de pestañas y las clases ocultas responsivas; el panel de detalle conserva campos y acciones.

## 3. Verificación integral

- [x] 3.1 Ejecutar las comprobaciones del repo: `npx vitest run --root client`, `npm run format`, `npm run lint` y `npm run build`. Verificación: todo en verde.
