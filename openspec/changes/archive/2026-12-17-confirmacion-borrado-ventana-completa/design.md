# Design

## Context

Ver `proposal.md` (Why). `ConfirmDialog` se monta como hijo de `GameList`, que vive dentro del `<nav>` de `App.tsx`. Ese `<nav>` tiene `overflow-hidden` y una `transform` permanente: `translate-x-0` en estado abierto y `-translate-x-full` en estado cerrado, con `transition-[transform,width]`. Según CSS, un ancestro con `transform` es el bloque contenedor de los descendientes `fixed`. Por eso `fixed inset-0` mide 288 px de ancho en lugar de la ventana, y `overflow-hidden` recorta lo que sobresale. Además, el `z-40` del diálogo solo compite dentro del contexto de apilamiento del nav (`z-30` en pantallas estrechas).

`ConfirmDialog` lo usan `GameList` (borrado y creación sin guardado) y `Conversation` (edición con rollback y reinicio). `Conversation` no está dentro del nav y probablemente ya se ve bien, pero el componente debe ser correcto en cualquier punto del árbol.

## Goals / Non-Goals

**Goals:**

- Que el diálogo cubra toda la ventana desde cualquier punto del árbol donde se monte.
- No tocar la interfaz de `ConfirmDialog`, de modo que sus consumidores queden intactos.

**Non-Goals:**

- Rediseñar el panel lateral ni su animación.
- Añadir captura de foco, cierre con Escape o bloqueo del scroll. Son mejoras de accesibilidad que no pertenecen a este defecto y se pueden proponer aparte.

## Decisions

**D1. Renderizar `ConfirmDialog` en `document.body` con `createPortal` (`react-dom`).**
El portal saca la superposición de cualquier ancestro con `transform`, `overflow` o contexto de apilamiento. La solución vive en el propio componente y se corrige en todos los puntos de uso.

Alternativas descartadas:

- _Quitar la `transform` del nav o mover el diálogo a `App`._ La transición del panel necesita `transform`, y subir el estado del diálogo a `App` obliga a cablear callbacks por `GameList`. Además cada futuro uso desde un contenedor transformado reabriría el fallo.
- _Sustituir `fixed` por `absolute` sobre un contenedor raíz._ Acopla el diálogo a la estructura de `App` y es frágil con el scroll.
- _Elemento `<dialog>` nativo con `showModal()`._ Resuelve la capa superior, pero cambia el marcado, el foco y el estilo, y es un cambio mayor del que pide el defecto.

**D2. Mantener el marcado y las clases actuales dentro del portal.**
La capa `fixed inset-0 z-40 bg-black/60` y el panel `role="dialog"` no cambian. Al estar en `body`, `z-40` queda por encima del nav (`z-30`) y de la capa de fondo del panel (`z-20`), que son hermanos del contenedor de `App` y comparten el contexto raíz.

**D3. Las pruebas no necesitan cambiar de consultas.**
`screen.getByRole("dialog")` busca en `document.body`, así que las pruebas actuales de `GameList` y `Conversation` siguen válidas. Se añade una prueba que comprueba que el diálogo no es descendiente del `<nav>`. jsdom no calcula el layout, por lo que esa aserción estructural es la forma fiable de cubrir el defecto.

## Risks / Trade-offs

- [El portal queda fuera del `<nav>`, que usa `inert` al cerrarse] → Es correcto: al estar fuera, el diálogo sigue interactivo aunque el panel esté inerte. Se comprueba en una prueba con el panel cerrado.
- [Estilos heredados desde el contenedor raíz de `App`, como `text-zinc-900` o la fuente] → Las clases del diálogo ya fijan los colores del texto. Se verifica en el navegador que la tipografía no cambia, y si hace falta se declara en el propio diálogo.
- [Pruebas con `render` y desmontaje: el portal se limpia con el árbol] → Testing Library desmonta el árbol entre pruebas y no deja nodos huérfanos en `body`.
