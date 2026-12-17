# Design

## Contexto

El cliente es una SPA con React 19 y Vite 6 (`client/`). Hoy tiene un único `index.css` de 72 líneas
y `App.tsx` pinta el listado de partidas y la conversación en la misma columna. Los tests son de dos
tipos: unitarios con Vitest y Testing Library (34 tests en `client/src/**/*.test.tsx`) y E2E con
Playwright (`e2e/tests/`). Ambos dependen de nombres accesibles y de algunas clases (`.player`,
`.turn`, `.provisional`), así que el rediseño tiene que conservarlos.

La edición de mensajes ya tiene una corrección en la rama `fix-editar-turno` (commit `1104a3e`): el
formulario se renderiza dentro del turno y no al final de la conversación. Este cambio parte de esa
corrección; la spec `chat-interface` (MODIFIED) la recoge como requisito.

## Decisiones

### D1. Tailwind CSS v4 con el plugin de Vite

Se usa `tailwindcss` v4 con `@tailwindcss/vite`, sin `tailwind.config.js` ni PostCSS: la configuración
vive en `client/vite.config.ts` y el CSS de entrada es `@import "tailwindcss";`. Es la forma actual de
Tailwind v4 y evita un paso de PostCSS aparte.

Alternativas descartadas: Tailwind v3 con PostCSS (configuración más antigua, sin ventaja aquí) y
CSS modules (no aporta el sistema de utilidades que se ha pedido).

### D2. Índice de estilos mínimo

`client/src/index.css` queda solo con `@import "tailwindcss";` y, si hace falta, los estilos base del
documento (`body` y fuentes). Los estilos por componente se expresan con clases de utilidad en el JSX.
Así se elimina el CSS global que hoy depende de nombres de clase sueltos.

### D3. Estructura de la pantalla autenticada

`App.tsx` pasa a un contenedor de dos columnas:

- Panel lateral (`<nav>` con `aria-label` del listado de partidas): selector de juego, botón de crear,
  lista de partidas con la activa marcada y botón de borrar. Reutiliza `GameList` como contenido,
  adaptándolo al panel.
- Área principal: cabecera con `uiLanguage` y cerrar sesión, `Conversation` y la entrada fijada abajo.

En pantallas estrechas (`md` de Tailwind, 768 px) el panel se oculta y un botón de cabecera lo abre
como superposición. El estado de apertura vive en `App.tsx`.

### D4. Edición dentro del turno

Se conserva la corrección de `fix-editar-turno`: el formulario se renderiza dentro de `<li class="turn">`
cuando `editing.turn === t.number`. Se mantienen `aria-label` y roles (`form` con nombre `Edit N`,
`textbox` "Edit", botón "Send") para que la E2E siga encontrándolos.

### D5. Selectores y textos que no cambian

No se cambian: textos traducidos de `i18n.ts`, roles y nombres accesibles usados en tests, y las
clases `.player`, `.turn`, `.provisional`, `.output` y `.notice-*` cuando los tests las usan. Si el
diseño exige cambiar alguna, se actualiza el test en la misma tarea.

Excepción: el botón "Open" de la lista pasa a ser la propia fila de la partida (botón de la fila). La
E2E de la fase 2 se ajusta en la misma tarea y se documenta en `tasks.md`.

### D6. Login

`Login.tsx` usa el mismo sistema visual, centrado, con los mismos métodos y textos. No cambia la lógica
de `authError`, `serverDown` ni del login de desarrollo.

## Riesgos

- **Tests que dependen de la estructura anterior**: los 34 unitarios y la E2E pueden fallar al mover
  los elementos. Se ejecutan tras cada bloque de tareas, no solo al final.
- **Tamaño del bundle**: Tailwind v4 solo incluye las utilidades usadas, así que el impacto es pequeño.
  Se comprueba con `npm run build` antes y después.
- **Imagen de producción**: el build del cliente se hace en la etapa `build` del Dockerfile con
  `npm ci` completo, así que las nuevas dependencias de desarrollo están disponibles sin cambiar el
  Dockerfile.

## Verificación

- `npm test --workspace @frotzia/client` y `npm run lint` pasan.
- `npm run build` genera `client/dist` sin errores.
- E2E fases 1 y 2 y smoke `@smoke` pasan en la pila correspondiente.
- Revisión visual en escritorio (≥ 1024 px) y en móvil (≈ 390 px) con captura de pantalla.
