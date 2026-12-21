# Tasks

## 1. Módulos compartidos

- [ ] 1.1 Crear `client/src/icons.tsx` con una definición única por icono SVG, consolidando las ~38 definiciones de App, Conversation, GameList, AdminDialog, LibraryDialog y NewGameDialog; `PanelIcon` parametrizado por tamaño (16/18). Verificación: `npm run typecheck --workspace client` compila y los tests de componentes pasan.
- [ ] 1.2 Crear el helper compartido de ApiError → texto (parametrizado por mapa código → mensaje) y el hook `useDebouncedQuery` (300 ms + descarte por secuencia). Verificación: test unitario del hook (no dispara antes de 300 ms; descarta respuestas obsoletas).
- [ ] 1.3 Crear el componente `InlineRename` (input con Enter/Escape/blur + commit) y la utilidad de formateo de fechas/timestamps. Verificación: typecheck del cliente y tests de los componentes que la usen.

## 2. Migración de componentes

- [ ] 2.1 Sustituir las definiciones locales de iconos por imports de `icons.tsx` en los seis componentes, eliminando los duplicados. Verificación: los `.test.tsx` de componentes pasan sin cambiar aserciones; humo visual en navegador (`npm run dev`).
- [ ] 2.2 Migrar `messageFor` (Conversation), `adminErrorText` (AdminDialog) y `errorText` (SettingsDialog) al helper compartido, conservando los mensajes por locale. Verificación: test de paridad de claves i18n y tests de componentes en verde.
- [ ] 2.3 Usar `useDebouncedQuery` en SearchDialog y en la pestaña IFDB de LibraryDialog; `InlineRename` en Conversation y GameList; la utilidad de fechas en GameList, AdminDialog y el nombre de fichero de exportación (App). Verificación: tests de SearchDialog, LibraryDialog, Conversation, GameList y App pasan.

## 3. Verificación integral

- [ ] 3.1 Ejecutar `npx vitest run --root client`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate centralize-client-ui-boilerplate --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
