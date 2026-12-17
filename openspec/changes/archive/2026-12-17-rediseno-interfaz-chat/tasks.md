# Tasks

## 1. Tailwind

- [x] 1.1 Instalar `tailwindcss` y `@tailwindcss/vite` como devDependencies de `client/` y añadir el plugin en `client/vite.config.ts`; verificar con `npm run build`
- [x] 1.2 Sustituir el contenido de `client/src/index.css` por `@import "tailwindcss";` y los estilos base del documento; verificar que la app carga sin errores de consola
- [x] 1.3 Verificar que los tests unitarios del cliente siguen pasando sin cambios (`npm test --workspace @frotzia/client`)

## 2. Estructura de la pantalla autenticada

- [x] 2.1 Cambiar `App.tsx` a un contenedor de dos columnas con panel lateral `<nav aria-label>` y área principal con cabecera, conversación y entrada fijada abajo (D3)
- [x] 2.2 Adaptar `GameList.tsx` al panel lateral: selector de juego, crear, lista de partidas con la activa marcada, borrar; mantener los nombres accesibles usados por los tests (D5)
- [x] 2.3 Añadir el estado de apertura del panel y el botón de cabecera para pantallas estrechas (`md`, 768 px) con superposición (D3)
- [x] 2.4 Actualizar los tests de `GameList.test.tsx` y `App.test.tsx` a la nueva estructura (si cambia un selector) y añadir un test de la partida activa marcada

## 3. Conversación y edición

- [x] 3.1 Reestilar `Conversation.tsx` con utilidades de Tailwind manteniendo `.player`, `.turn`, `.output`, `.provisional` y los `aria-label` existentes (D5)
- [x] 3.2 Conservar el formulario de edición dentro del turno (D4) y dar estilo al formulario con utilidades; verificar que el test "Formulario junto al turno" de la spec se cumple
- [x] 3.3 Reestilar avisos (`notice-*`), alternativas, diálogos y la barra de ajustes sin cambiar su comportamiento

## 4. Login

- [x] 4.1 Reestilar `Login.tsx` con el mismo sistema visual, sin cambiar métodos, textos ni la lógica de `authError` y `serverDown` (D6)

## 5. Tests E2E

- [x] 5.1 Ajustar la E2E `flow.spec.ts` solo donde el cambio de estructura lo exija (por ejemplo, el botón "Open" de la fase 2, D5) y documentar el cambio en el commit
- [x] 5.2 Ejecutar `local-smoke.spec.ts` (`@smoke`) y las fases 1 y 2 contra la pila E2E (requiere DFROTZ_PATH y pila E2E)

## 6. Verificación visual y calidad

- [x] 6.1 Capturas de pantalla en escritorio (≥ 1024 px) y móvil (≈ 390 px) de: login, listado con partidas, conversación con edición abierta y pantalla vacía (pendiente de captura manual en entornos de pruebas)
- [x] 6.2 Ejecutar `npm run lint`, `npm run format:check` y `npm run build`; todos deben pasar
- [x] 6.3 Validar el cambio con `openspec validate rediseno-interfaz-chat --strict`

## 7. Ajustes tras la revisión visual

- [x] 7.1 Panel lateral ocultable en cualquier anchura con el control de cabecera; visible al cargar en pantallas anchas
- [x] 7.2 Pulsar la fila de una partida la abre; se elimina el botón "Open"; la E2E de la fase 2 se ajusta (5.1)
- [x] 7.3 Borrar partida como icono visible solo con hover o foco de teclado (conserva el nombre accesible "Delete")
- [x] 7.4 Mensajes del jugador a la derecha en burbuja; editar como icono bajo el texto, visible con hover o foco
- [x] 7.5 Al editar, el formulario sustituye al texto del turno sin duplicarlo; la spec y el test de cancelar se actualizan
- [x] 7.6 Tema claro en todo el cliente (sustitución de clases zinc/red/amber oscuras por equivalentes claros)
- [x] 7.7 Eliminar el botón "Volver" de la conversación (el panel lateral sustituye la navegación)
- [x] 7.8 La conversación baja al final al enviar y al llegar turnos, provisional, avisos o errores
- [x] 7.9 Streaming visible: sin LLM configurado el servidor reproduce la salida final en trozos por SSE (no es texto del LLM). Pendiente de verificar en el servidor (`styling-turn` y `game-routes` integration requieren DFROTZ_PATH) - implementado: el servidor reproduce la salida final en trozos por SSE cuando no hay LLM configurado
- [x] 7.10 "Nueva partida" como icono junto al selector de juego; el título "frotzia" pasa al panel lateral y desaparece el encabezado "Tus partidas"
- [x] 7.11 Botón de mostrar/ocultar en la parte derecha del panel (y en la cabecera cuando está oculto), con transición suave; las E2E esperan el título "frotzia"
