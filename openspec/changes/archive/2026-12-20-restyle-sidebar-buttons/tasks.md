# Tasks

## 1. Botones de acción del panel lateral

- [x] 1.1 Restilizar «Nueva partida» en `GameList.tsx`: fuera `bg-zinc-900`/`text-zinc-50`/`font-medium`; botón con `flex items-center gap-2`, `text-left`, `text-zinc-800`, `hover:bg-zinc-100` y sin bordes; icono de más a la izquierda del texto (componente `PlusIcon` en línea, recuperable de `git show cbcbf42:client/src/components/GameList.tsx`, con `aria-hidden`). Verificación: tests de `GameList.test.tsx` en verde, incluyendo aserciones del nuevo estilo (sin clase de borde, `text-left`, presencia del icono) y del nombre accesible «New game» intacto.
- [x] 1.2 Restilizar «Ajustes» y «Cerrar sesión» en `App.tsx`: fuera `border border-zinc-300`; mismo patrón que 1.1 (`flex items-center gap-2`, `text-left`, `text-zinc-800`, `hover:bg-zinc-100`); iconos nuevos en línea junto a `PanelIcon` — engranaje para «Ajustes» y flecha de salida para «Cerrar sesión», ambos `aria-hidden`. Verificación: tests de `App.test.tsx` en verde (los flujos que pulsan «Ajustes»/«Cerrar sesión»/«Neues Spiel» por nombre accesible siguen pasando) con aserciones de presencia de icono.

## 2. Verificación global

- [x] 2.1 `npm test`, `npm run build`, `npm run lint` y `npm run format:check` en verde, y `openspec validate restyle-sidebar-buttons --strict` válido.

## Workflow follow-up

- Commit único y push a `master` tras la revisión del usuario.
- Despliegue con `node scripts/deploy.mjs` y verificación de `http://servidor:1111/health` (flujo habitual del proyecto).
- Archivar el cambio con sync de specs (`openspec/changes/restyle-sidebar-buttons` → `archive/`) cuando el usuario lo apruebe.
