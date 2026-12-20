# Proposal

## Why

En dispositivos táctiles (smartphone, tablet) no hay _hover_: Tailwind v4 envuelve las variantes `hover:`/`group-hover:` en `@media (hover: hover)`, de modo que los controles que la interfaz revela al pasar el ratón quedan permanentemente en `opacity-0` e inutilizables — los botones de fijado y menú («...») de las filas de partida, el icono de edición de una entrada, la acción «Jugar» de la biblioteca y las acciones de las filas del panel de administración. Detectado al probar la interfaz responsive (add-responsive-ui) en un smartphone.

## What Changes

- Nueva variante custom `no-hover` (`@media (hover: none)`) en `client/src/index.css`: los controles revelados por hover se muestran siempre en dispositivos sin soporte de hover (revelación aditiva; la lógica de hover de escritorio no cambia).
- Filas de partida del panel lateral: fijado y menú («...») visibles en táctil; el indicador de actividad (spinner/punto azul) cede su ranura y se oculta en táctil.
- Icono de edición de turnos, acción «Jugar» de la biblioteca y acciones de fila del panel de administración (usuario, sesión y lápiz de juego): visibles en táctil.
- Sin cambios de servidor ni de API.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: «Edición de mensajes con rollback» (el icono de edición es visible sin hover en dispositivos táctiles), «Acciones por partida en el panel lateral» (fijado y menú visibles en táctil) e «Indicadores de actividad en el listado de partidas» (en táctil los botones de acción ocupan de forma permanente la ranura del indicador, que se oculta); requisito nuevo «Acciones visibles en dispositivos sin hover» como regla general de las superficies de chat (panel lateral, conversación y biblioteca). Las acciones de fila del panel de administración se arreglan como ajuste de implementación: la spec de `admin-panel` ya implica que su icono de editar es pulsable, sin mecanismo de revelado descrito.

## Impact

- `client/src/index.css` (variante custom), `client/src/components/GameList.tsx`, `Conversation.tsx`, `LibraryDialog.tsx`, `AdminDialog.tsx` y sus tests de componente (aserciones de clases según el patrón existente).
- Sin cambios en servidor, API ni dependencias.
