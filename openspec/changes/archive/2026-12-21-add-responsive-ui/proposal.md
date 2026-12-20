# Proposal

## Why

La interfaz solo se adapta al ancho de ventana en el panel lateral (superposición bajo `md`); el resto de las superficies —diálogos con geometría fija en `vh`, listados de juegos con columnas de ancho fijo, rejilla de opciones de «Nueva partida»— desbordan o se comprimen en pantallas pequeñas (p. ej. un móvil de 320–430 px, donde el propio panel superpuesto de 340 px excede el viewport). El usuario pidió una pasada responsive de toda la interfaz.

## What Changes

- El panel lateral superpuesto se ajusta al viewport (no excede la anchura de la ventana) y su contenido interno es fluido.
- Los listados de juegos compartidos (biblioteca y nueva partida) y la tabla de juegos del panel de administración reducen sus columnas en pantallas estrechas (juego + acción), ocultando versión, descripción, idioma y verbo; la cabecera de columnas sigue a las filas.
- La rejilla de opciones del diálogo «Nueva partida» pasa de dos columnas a una en pantallas estrechas.
- Los diálogos comparten una geometría adaptada: altura en unidades dinámicas del viewport (`dvh`) y controles de filtro/pestañas que se ajustan sin desbordar.
- La conversación y el login ya son fluidos: se verifican, sin cambios.
- Sin cambios de servidor ni de API.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: el requisito «Diseño responsivo» se amplía a toda la interfaz (panel superpuesto ajustado al viewport, ausencia de desplazamiento horizontal, diálogos adaptados); «Diálogo de nueva partida» pasa su rejilla de opciones a una columna en pantallas estrechas; requisito nuevo «Listados de juegos adaptables» para la geometría compartida de biblioteca y nueva partida.
- `admin-panel`: requisito nuevo «Panel de administración en pantallas estrechas» (pestañas, tabla de juegos condensada y panel de detalle utilizables en móvil).

## Impact

- `client/src/App.tsx` (anchura del panel superpuesto y su contenido), `client/src/components/ModalShell.tsx` (geometría compartida de los modales), `client/src/components/game-row-grid.ts` (columnas responsivas de los listados), `GameList.tsx`/`LibraryDialog.tsx`/`NewGameDialog.tsx`/`AdminDialog.tsx` (celdas ocultas responsivamente, filtros y pestañas que se ajustan) y sus tests de componente (aserciones de clases según el patrón existente).
- Sin cambios en servidor, API ni dependencias.
