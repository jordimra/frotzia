# Tasks

## 1. i18n

- [x] 1.1 Añadir las claves `moreGames`, `gamesFilter`, `sortAZ` y `sortZA` a la interfaz `Dict` y a los 6 diccionarios (textos recuperados del cambio revertido `add-configurable-games-folder`). Verificación: `npm run build --workspace=@frotzia/client` pasa (el tipado exige la clave en todos los idiomas).

## 2. Diálogo «Más juegos…»

- [x] 2.1 Crear `client/src/components/MoreGamesDialog.tsx`: portal a `document.body` (patrón `ConfirmDialog`/`NewGameDialog`), lista completa, conmutador de orden por título A–Z/Z–A, filtro de texto por título sin distinción de mayúsculas, `onSelect`/`onCancel`. Verificación: nuevo `MoreGamesDialog.test.tsx` con 4 tests en verde (orden y conmutación, filtro, selección notifica al padre, cancelar no cambia la selección).

## 3. Selector colapsado

- [x] 3.1 `GameList`: constante `MAX_INLINE_GAMES = 10`; con más de 10 juegos, los primeros 10 en línea más la opción centinela `__more_games__` («Más juegos…») que abre el diálogo sin cambiar la selección; si la selección queda fuera del tramo en línea, su opción se añade al selector. Verificación: 3 tests nuevos en `GameList.test.tsx` en verde (once juegos colapsan, diez no colapsan, elegir en el diálogo fija la selección y aparece en el selector).

## 4. Verificación global

- [x] 4.1 `npm test`, `npm run build`, `npm run lint` y `npm run format:check` en verde, y `openspec validate add-more-games-dialog --strict` válido.

## Workflow follow-up

- Commit único y push a `master` tras la revisión del usuario.
- Despliegue con `node scripts/deploy.mjs` y verificación de `http://servidor:1111/health` (flujo habitual del proyecto).
- Archivar el cambio con sync de specs (`openspec/changes/add-more-games-dialog` → `archive/`) cuando el usuario lo apruebe.
