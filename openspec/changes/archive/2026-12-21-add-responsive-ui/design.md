# Design

## Context

Ver proposal.md (Why). Estado actual relevante (inspección 2026-12-20):

- La única superficie responsiva es el panel lateral (`App.tsx`): bajo `md` es una superposición `fixed` con `transition-[transform,width]`, pero su anchura es `w-[340px]` fija —excede viewports de 320 px— y su div interno también es `w-[340px]`. El riel colapsado es `hidden md:flex`, la capa de fondo `md:hidden` y el toggle del header de lista `md:hidden`.
- `ModalShell.tsx` centraliza la geometría de los modales: `MODAL_PANEL_CLASS = "dialog flex h-[75vh] w-full max-w-4xl flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 shadow-2xl"` sobre una capa `fixed inset-0 z-40 ... p-4`. La altura usa `vh` (no `dvh`): en móviles con barras dinámicas el panel puede exceder la ventana visible. La raíz de la app ya usa `h-dvh`.
- `game-row-grid.ts` comparte la geometría de los tres listados de juegos (biblioteca, nueva partida, administración): `GAME_ROW_COLS_CLASS` (4 columnas, versión con 9rem fijo) y `GAME_ROW_COLS_ADMIN_CLASS` (6 columnas, 9+7+7+6rem fijos), con `GAME_ROW_BASE_CLASS` y `GAME_LIST_HEADER_CLASS` (cabecera sticky). Las celdas son `<span>` planos en cada consumidor; ninguna oculta columnas: en pantallas estrechas la suma de columnas fijas + gaps desborda el panel del modal.
- `NewGameDialog.tsx`: opciones en `grid grid-cols-2 gap-x-4 gap-y-2`; su test asserta que la clase contiene `grid-cols-2`.
- `AdminDialog.tsx`: la tira de pestañas es `flex shrink-0 gap-1 border-b` (sin ajuste); las filas del usuario y el panel de detalle ya son `flex-wrap`. `LibraryDialog.tsx`: la fila de filtros es `flex shrink-0 items-center gap-2` (sin ajuste).
- `Conversation.tsx` y `Login.tsx` ya son fluidos (`max-w-3xl` centrado, cabeceras `flex-wrap`, entrada fija `max-w-3xl`; login `max-w-sm`).
- El umbral «pantalla estrecha» ya existe en las specs (`md` = 768 px; escenario de 768 px en «Diálogos de confirmación»).

## Goals / Non-Goals

**Goals:**

- Una sola pasada responsive coherente: nada de desplazamiento horizontal en ninguna vista ni diálogo, con el umbral `md` como única breakpoint.
- Conservar la geometría de escritorio tal cual (las columnas y la rejilla actual no cambian en `md+`).

**Non-Goals:**

- No hay nuevas breakpoints (`sm`/`lg`), ni rediseño visual, ni auditoría de áreas táctiles, ni cambios de servidor/API.
- No se reordena la información: en pantallas estrechas se ocultan columnas cuyo dato sigue accesible (detalle de la biblioteca, panel de detalle de administración).

## Decisions

### D1 — Umbral único `md` (768 px)

Todas las adaptaciones usan variantes `md:` de Tailwind. Razón: es la convención ya establecida en `App.tsx` y en las specs («umbral de pantalla estrecha», escenario de 768 px); añadir `sm`/`lg` fragmentaría el comportamiento sin beneficio observable. Alternativa descartada: breakpoints proporcionales al viewport (`vw` en clases) — imposible de testear y ajeno al patrón del proyecto.

### D2 — Panel superpuesto fluido

El nav pasa de `w-[340px]` a `w-[min(85vw,340px)]` y su div interno de `w-[340px]` a `w-full`: en móviles el panel ocupa el 85% del viewport (tope 340 px) y nunca lo excede; en escritorio `md:w-[340px]`/`md:w-0` conservan la transición actual. Trade-off aceptado: durante la transición de colapso en escritorio el contenido interno se comprime en vez de recortarse (ya lo ocultaba `overflow-hidden`). Alternativa descartada: `max-w-[85vw]` sobre el ancho fijo — el div interno seguiría desbordando.

### D3 — Listados de juegos: plantillas responsivas en `game-row-grid.ts`

Las constantes de columnas ganan variantes estrechas de 2 columnas (juego + columna final) y conservan las actuales en `md+`:

- `GAME_ROW_COLS_CLASS = "grid-cols-[minmax(0,1fr)_1.5rem] md:grid-cols-[minmax(0,1.4fr)_9rem_minmax(0,2fr)_1.5rem]"` (biblioteca y nueva partida).
- `GAME_ROW_COLS_ADMIN_CLASS = "grid-cols-[minmax(0,1fr)_6rem] md:grid-cols-[minmax(0,1.4fr)_9rem_minmax(0,2fr)_7rem_7rem_6rem]"` (administración; 6rem para la columna de acciones).

Cada consumidor oculta bajo `md` (`hidden md:block`) las celdas que no caben —versión y descripción en biblioteca y nueva partida; versión, descripción, idioma y verbo en administración—, cabecera y filas con las mismas clases. Al ser `display: none`, las celdas visibles se recolocan automáticamente en la plantilla de 2 columnas; cabecera y filas comparten constantes, así que quedan sincronizadas por diseño. Alternativa descartada: filas apiladas en dos líneas en móvil — duplicaría la geometría compartida y rompería la simetría cabecera/fila.

### D4 — Rejilla de opciones de «Nueva partida»

`grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2`: una columna bajo `md` (los selectores con sus etiquetas no se comprimen), dos en escritorio (la disposición actual). El test existente (`toContain("grid-cols-2")`) sigue pasando porque `md:grid-cols-2` contiene la subcadena; se amplía para assertar también `grid-cols-1`.

### D5 — Geometría compartida de los modales

`MODAL_PANEL_CLASS`: `h-[75vh]` → `h-[75dvh]` (la app ya usa `dvh` en la raíz; las unidades dinámicas evitan que el panel exceda la ventana visible con las barras del navegador móvil) y `p-5` → `p-4 md:p-5`; la capa de fondo `p-4` → `p-2 md:p-4`. El resto (ancho `max-w-4xl`, scroll interno) no cambia. Alternativa descartada: mantener `vh` — el desborde con barras dinámicas es precisamente el síntoma que se corrige.

### D6 — Controles de diálogo que se ajustan

`AdminDialog`: la tira de pestañas gana `flex-wrap`. `LibraryDialog`: la fila de filtros gana `flex-wrap`. Ambos son `flex` con `gap`; el ajuste en varias líneas es el comportamiento mínimo que cumple el escenario «Filtros y pestañas se ajustan» sin rediseñar los controles.

### D7 — Verificación sin cambios

`Conversation`, `Login` y `SettingsDialog` se inspeccionan y, si no presentan anchuras fijas que desborden, no se modifican (la conversación ya es fluida y cumple «entrada accesible»). Cualquier hallazgo se resuelve con la misma pauta `md:`.

### D8 — Tests

jsdom no aplica media queries: las aserciones siguen el patrón del proyecto sobre clases (`toContain("md:grid-cols-2")`, `toContain("flex-wrap")`, anchuras del nav). Se amplían los tests existentes (`App.test.tsx`, `ModalShell.test.tsx`, `GameList` no cambia, `LibraryDialog.test.tsx`, `NewGameDialog.test.tsx`, `AdminDialog.test.tsx`); no se crean suites nuevas.

## Risks / Trade-offs

- [Soporte de `dvh`] navegadores antiguos sin unidades dinámicas → la raíz ya depende de `dvh` (`h-dvh`); si el navegador lo ignora, cae al comportamiento actual (`vh`), sin regresión.
- [Datos ocultos en móvil] versión/descripción/idioma/verbo desaparecen de las listas en pantallas estrechas → el dato sigue accesible (detalle de la biblioteca; panel de detalle de administración), tal como exige el escenario «El detalle conserva los datos ocultos».
- [Transición de colapso del nav] el contenido interno se comprime durante los 300 ms en vez de recortarse → coste visual menor aceptado (D2).
- [Clases arbitrarias de Tailwind] `w-[min(85vw,340px)]` y las plantillas responsivas deben escribirse completas para el escáner (convención de `game-row-grid.ts`) → se verifican con `npm run build` y una comprobación manual del CSS generado.

## Migration Plan

Sin migración de datos. Despliegue por la vía única (`npm run deploy -- --skip-checks` tras las comprobaciones locales); rollback: redesplegar el commit anterior.
