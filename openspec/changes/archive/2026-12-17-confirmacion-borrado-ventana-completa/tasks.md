# Tasks

## 1. Diálogo en portal

- [x] 1.1 En `client/src/components/ConfirmDialog.tsx`, renderizar la superposición con `createPortal` de `react-dom` en `document.body`, sin cambiar sus props, su marcado ni sus clases. Verificar con `npm run typecheck` en `client` y comprobando que `GameList.tsx` y `Conversation.tsx` compilan sin cambios.
- [x] 1.2 En `client/src/components/GameList.test.tsx`, añadir una prueba que abra el diálogo de borrado y compruebe que `screen.getByRole("dialog")` no es descendiente del `<nav>` ni del contenedor del componente. Debe fallar antes de 1.1 y pasar después.
- [x] 1.3 En `client/src/components/GameList.test.tsx`, añadir una prueba que confirme que, tras cancelar y tras confirmar el borrado, no queda ningún nodo `role="dialog"` ni capa de fondo en `document.body`. Verificar con `npm test` en `client`.
- [x] 1.4 En `client/src/App.test.tsx`, añadir una prueba con el panel lateral cerrado (`inert`) y un diálogo abierto, que compruebe que el botón Confirmar del diálogo sigue activo, es decir, que no queda dentro del subárbol inerte. Verificar con `npm test` en `client`.

## 2. Verificación integral

- [x] 2.1 Ejecutar la batería completa del cliente (`npm test`, `npm run typecheck` y el lint del proyecto) y verificar que no hay fallos en `Conversation.test.tsx`, `GameList.test.tsx` ni `App.test.tsx`.
- [x] 2.2 En el navegador (`npm run dev` o el despliegue habitual), borrar una partida con el panel abierto en pantalla ancha y en pantalla estrecha (<768 px). Verificar que el fondo oscuro cubre toda la ventana, el diálogo queda centrado, la tipografía no cambia y que Cancelar y Confirmar cierran el diálogo. Repetir con la confirmación de crear partida en un juego sin guardado.

## Workflow follow-up

- Archivar el cambio cuando se cumplan los requisitos de revisión del proyecto.
- Verificar el resultado archivado.
