# Tasks

## 1. Diálogos de confirmación compactos

- [x] 1.1 Añadir prop opcional `compact` a `ModalShell.tsx` con clase de panel compacta (ancho moderado, alto automático con tope de viewport y desplazamiento interno); `MODAL_PANEL_CLASS` vigente queda como modo por defecto.
- [x] 1.2 `ConfirmDialog.tsx` usa el modo compacto; verificar centrado, capa de fondo, Escape y foco sin cambios.
- [x] 1.3 Actualizar/añadir tests de `ModalShell.test.tsx` y `ConfirmDialog.test.tsx` (panel compacto, no desborda en pantalla estrecha, resto de modales sin cambios).

## 2. Lápiz de título en la cabecera

- [x] 2.1 `Conversation.tsx`: prop `onRenameTitle?: (title: string) => Promise<void>`, estado de edición en línea (Enter confirma, Escape cancela, blur confirma; vacío o sin cambio no envía) y botón lápiz junto al título con visibilidad hover/foco/sin-hover, `title`/tooltip `dict.renameTitle` y `group` en el `header`.
- [x] 2.2 `App.tsx`: conectar `onRenameTitle` con `renameSession` de la partida abierta (el listado y la cabecera se refrescan con el flujo existente); ante error, conservar el título y mostrar el error vía `onError`/`setError` como el resto de acciones.
- [x] 2.3 Tests de `Conversation.test.tsx` (lápiz visible al hover/foco, edición en línea, confirmación envía el nuevo título, cancelación restaura) y de `App.test.tsx` (conexionado con `api.renameSession`).

## 3. Punto azul: actividad dentro de la conversación cuenta como vista

- [x] 3.1 `App.tsx`: cuando el modo de vista es conversación y `loadList` termina con éxito, marcar la partida activa como visitada (`setSessionLastSeen(view.id, Date.now())`).
- [x] 3.2 Tests: en `App.test.tsx` (o `GameList.test.tsx` si procede) cubrir que actividad recibida con la conversación abierta no produce punto azul al salir, y que las partidas no abiertas conservan el punto.

## 4. Verificación

- [x] 4.1 `npm run format`, `npm run format:check`, `npm run lint`, `npm run build` y `npm test` en verde.
