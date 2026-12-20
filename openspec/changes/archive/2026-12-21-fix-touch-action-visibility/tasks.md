# Tasks

## 1. Mecanismo

- [x] 1.1 En `client/src/index.css`: variante custom `no-hover` (`@media (hover: none) &`) con comentario del motivo (D1). Verificación: `npm run build` y comprobación en el CSS generado del orden de las reglas (D4): `no-hover:opacity-100` tras `opacity-0`, `no-hover:hidden` tras el `flex` base de la ranura del indicador y `disabled:opacity-0` tras `no-hover:opacity-100` en el icono de edición.

## 2. Controles

- [x] 2.1 En `GameList.tsx`: la ranura `.row-actions` (rama cerrada del menú) gana `no-hover:opacity-100` y la ranura `.row-indicator` gana `no-hover:hidden` (D2/D3). Verificación: test de `GameList.test.tsx` asserta ambas clases en sus ranuras.
- [x] 2.2 En `Conversation.tsx`: el icono de edición por turno gana `no-hover:opacity-100` (D2). Verificación: test de `Conversation.test.tsx` asserta la clase en el icono.
- [x] 2.3 En `LibraryDialog.tsx`: la acción «Jugar» de fila gana `no-hover:opacity-100` (D2). Verificación: test de `LibraryDialog.test.tsx` (donde ya se asiertan `opacity-0` y `group-hover:opacity-100`) asserta también la nueva clase.
- [x] 2.4 En `AdminDialog.tsx`: `HOVER_ACTION_CLASSES` gana `no-hover:opacity-100` (D2/D5). Verificación: test de `AdminDialog.test.tsx` asserta la clase en el lápiz de una fila de juegos.

## 3. Verificación integral

- [x] 3.1 Ejecutar las comprobaciones del repo: `npx vitest run --root client`, `npm run format`, `npm run lint` y `npm run build`. Verificación: todo en verde.
