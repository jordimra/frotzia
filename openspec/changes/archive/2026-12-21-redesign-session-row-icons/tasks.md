# Tasks

## 1. Primitivas del cliente: iconos e i18n

- [x] 1.1 Iconos nuevos en `client/src/icons.tsx`: `ArchivedBoxIcon` (caja con tapa derivada de `UnarchiveIcon` y flecha hacia abajo en su interior, geometría de design D1) y `CheckCircleIcon` (círculo `r=10` al estilo de `BanIcon` con palomita interior). Solo aditivo: `LockIcon` se retira en 2.1. Verificación: `npm run build` compila el cliente sin errores.
- [x] 1.2 Clave `archivedGame` («Partida archivada» y sus equivalentes) en la interfaz `Dict` y en los seis locales (`en`, `es`, `de`, `fr`, `it`, `pt`), junto a `lockedGame`. Verificación: build verde (el tipo `Dict` exige la clave en todos los locales).

## 2. Filas del sidebar

- [x] 2.1 `client/src/components/GameList.tsx` en `renderRow`: ranura 1 `archived ? ArchivedBoxIcon : gameDisabled ? BanIcon : GamepadIcon` — la caja con `role="img"`, `aria-label`/`title` de `dict.archivedGame`, clases de alineación del mando y tono `text-zinc-400` (design D2); ranura 2 sustituye `LockIcon` por `CheckCircleIcon` conservando `dict.lockedGame` y el atenuado del título; retirar el import de `LockIcon` y actualizar el docblock del componente y los comentarios de fila. Verificación: `npm run build` verde y sin referencias a `LockIcon` en `client/src`.
- [x] 2.2 `client/src/components/GameList.test.tsx`: las pruebas de finalizada siguen localizando la marca por nombre accesible (`getByRole("img", { name: dict.lockedGame })`), basta revisar sus aserciones de texto; añadir pruebas de los escenarios del delta: fila archivada muestra la caja (`dict.archivedGame`) y no el mando, archivada de juego deshabilitado muestra la caja en lugar de `dict.gameDisabled`, archivada y finalizada muestra ambos iconos, y desarchivar restaura el mando. Verificación: las pruebas cubren los escenarios de `specs/chat-interface/spec.md` (se ejecutan en 3.1).

## 3. Verificación global

- [x] 3.1 `npm run format`, `npm run format:check`, `npm run lint`, `npm run build` y `npm test` en verde, y `openspec validate redesign-session-row-icons --strict` válido.

## Workflow follow-up

- Commit único y push a `master` tras la revisión del usuario.
- Despliegue con `node scripts/deploy.mjs` y verificación de `http://servidor:1111/health` (flujo habitual del proyecto).
- Archivar el cambio con sync de specs (`openspec/changes/redesign-session-row-icons` → `archive/`) cuando el usuario lo apruebe.
