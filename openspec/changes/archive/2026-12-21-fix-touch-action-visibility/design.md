# Design

## Context

Ver proposal.md (Why). Estado actual relevante (inspección 2026-12-21):

- Tailwind v4 (`tailwindcss@^4.3.5`) envuelve las variantes `hover:` y `group-hover:` en `@media (hover: hover)` (verificado en el CSS generado de add-responsive-ui). En un dispositivo táctil el media no casa y los controles revelados por hover se quedan en su estado base `opacity-0`: inaccesibles.
- Controles afectados (los únicos del repo con revelado por opacidad, verificado con grep de `opacity-0|group-hover|HOVER_ACTION`):
  - `GameList.tsx`: ranura `.row-actions` (fijado + «...») con `opacity-0 group-hover:opacity-100 group-focus-within:opacity-100` (salvo con el menú abierto) y ranura `.row-indicator` (spinner/punto azul) con `group-hover:opacity-0`; ambas absolutas en la misma ranura (`absolute right-1 top-2`).
  - `Conversation.tsx`: icono de edición por turno con `opacity-0 … focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-0` (el turno es `group`).
  - `LibraryDialog.tsx`: acción «Jugar» de fila con `opacity-0 group-hover:opacity-100 group-focus-within:opacity-100`.
  - `AdminDialog.tsx`: `HOVER_ACTION_CLASSES` (`opacity-0 transition-opacity hover:bg-zinc-100 hover:text-zinc-900 focus-visible:opacity-100 group-hover:opacity-100`) en las acciones de filas de usuarios, de sesiones y el lápiz de juegos.
- `client/src/index.css` es minimalista (`@import "tailwindcss"` + capa base); Tailwind v4 admite variantes custom con `@custom-variant`.
- La spec de `admin-panel` ya describe el icono de editar de la fila de juegos como pulsable («pulsa la fila de un juego o su icono de editar») sin mecanismo de revelado: el arreglo de administración es de implementación, sin delta de spec.

## Goals / Non-Goals

**Goals:**

- Los controles de acción de fila son visibles y pulsables en todo dispositivo sin soporte de hover (smartphone, tablet, incluso por encima del umbral `md` de ancho: un iPad en horizontal no tiene hover pero supera 768 px).
- Cero regresión en escritorio: el comportamiento de hover/foco existente no se toca.

**Non-Goals:**

- No se rediseña la ranura de acciones ni se reordena la información de las filas.
- No hay cambios de servidor/API ni nuevas dependencias.

## Decisions

### D1 — Detección por feature, no por ancho: variante custom `no-hover`

`@custom-variant no-hover { @media (hover: none) { @slot; } }` en `index.css` (la forma abreviada parentética `(@media (hover: none) &)` no genera reglas con Tailwind 4.3 —falla en silencio—; la forma de bloque con `@slot` sí). El criterio del usuario es la ausencia de hover, y `@media (hover: none)` es la señal exacta: un tablet de 1024 px sin hover la cumple, mientras que cualquier umbral de ancho (`max-md:`) lo dejaría fuera. Alternativa descartada: `pointer-coarse` (describe el puntero primario, no el soporte de hover; un portátil con pantalla táctil y ratón lo casa mal). La variante se usa como revelador aditivo (`no-hover:opacity-100`), nunca para sustituir la lógica de hover.

### D2 — Revelación aditiva, lógica de hover intacta

Cada control revelado por hover añade `no-hover:opacity-100` a su lista de clases; las clases existentes (`opacity-0`, `group-hover:opacity-100`, `group-focus-within:opacity-100`, `focus-visible:opacity-100`, `disabled:opacity-0`) no se tocan. En táctil `group-hover:` nunca casa (ya está gated por Tailwind), así que `no-hover:opacity-100` es la única variante que actúa y el control queda visible. En escritorio no cambia nada. Alternativa descartada: invertir la base (`hoverable:opacity-0` en vez de `opacity-0`) — introduces conflictos de orden entre `hoverable:opacity-0` y `group-hover:opacity-100`/`disabled:opacity-0` sin beneficio.

### D3 — El indicador de actividad cede la ranura en táctil

`GameList.tsx`: la ranura `.row-actions` y la `.row-indicator` son absolutas en la misma posición; en táctil las acciones son permanentemente visibles, así que el indicador añade `no-hover:hidden` (display none, también fuera del árbol de accesibilidad) y cede la ranura — coherente con la semántica de escritorio («al pasar el ratón, el área del indicador queda ocupada por los botones de acción»). Trade-off aceptado: en táctil no se ven el spinner de espera ni el punto de actividad no vista (la conversación ya informa del progreso por otras vías).

### D4 — Verificación del orden de reglas en el CSS generado

El arreglo de D2/D3 depende de que Tailwind ordene las variantes después de las utilidades planas (`no-hover:opacity-100` gana a `opacity-0`; `no-hover:hidden` gana al `flex` base de la ranura) y de que, en el icono de edición, `disabled:opacity-0` siga ganando a `no-hover:opacity-100` con el turno deshabilitado (un lápiz muerto no debe verse). Se comprueba en el CSS del build (orden de las reglas generadas); si algún par quedara mal ordenado, ese punto se resuelve con una variante arbitraria explícita (`[@media(hover:none)…]:…`) o reestructurando las clases locales, sin cambiar el enfoque.

### D5 — Administración como ajuste de implementación

Las acciones de fila de `AdminDialog.tsx` (`HOVER_ACTION_CLASSES`) reciben el mismo revelador aditivo, pero no hay delta de spec de `admin-panel`: la spec ya trata el icono de editar como pulsable sin describir el mecanismo de revelado.

### D6 — Tests por aserción de clases

jsdom no aplica media queries: las aserciones siguen el patrón del repo sobre listas de clases (`toContain("no-hover:opacity-100")`, `toContain("no-hover:hidden")`) en `GameList.test.tsx`, `Conversation.test.tsx`, `LibraryDialog.test.tsx` y `AdminDialog.test.tsx`; no se crean suites nuevas. La variante custom y el orden de reglas se verifican con `npm run build` (D4).

## Risks / Trade-offs

- [Pérdida del indicador en táctil] spinner y punto azul no se ven en smartphone/tablet (D3) → las acciones ganan la ranura; el progreso de la conversación se informa por la propia vista de chat.
- [Orden de variantes en el CSS] dependiente del sort de Tailwind v4 (D4) → verificación explícita en el build; contorno local si falla.
- [Híbridos táctil+ratón] un dispositivo con puntero fino y hover casa `hover: hover` → conserva el revelado por hover (correcto para quien usa ratón).

## Migration Plan

Sin migración de datos. Despliegue por la vía única (`npm run deploy -- --skip-checks` tras las comprobaciones locales); rollback: redesplegar el commit anterior.
