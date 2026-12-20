# Tasks

## 1. Atajos globales en App

- [x] 1.1 `App.tsx`: listener de keydown con guardia de campos de texto; Ctrl/Cmd+K y «/» abren la búsqueda y focan su campo (inertes si `add-global-search` no está aplicado); Escape cierra el campo de búsqueda solo cuando no hay diálogo ni menú abierto. Verificación: casos en `App.test.tsx` (abrir con Ctrl+K y con «/», no dispara mientras se escribe en la conversación, Escape por capas).
- [x] 1.2 Unificar Escape en los diálogos (`NewGameDialog`, `SettingsDialog`, `AdminDialog`, `ConfirmDialog`): Escape cancela/cierra equivalentemente al botón de cancelación. Verificación: casos en los tests de cada diálogo (Escape equivale a cancelar).

## 2. Navegación con flechas en el listado

- [x] 2.1 `GameList.tsx`: keydown en el contenedor que desplaza el foco entre filas visibles con ArrowDown/ArrowUp (sin wrap en los extremos); Enter abre la fila enfocada (nativo del botón). Verificación: casos en `GameList.test.tsx` (flechas mueven el foco entre subsecciones, extremos sin wrap, Enter abre).

## 3. Verificación global

- [x] 3.1 `npm run lint` y `npm run format:check` en verde.
- [x] 3.2 `npm test` completo (servidor y cliente) en verde.
- [x] 3.3 `openspec validate add-keyboard-shortcuts --strict` en verde.
