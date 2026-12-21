# Proposal

## Why

El cliente duplica ~600-700 líneas de boilerplate repartidas en seis componentes: ~38 definiciones de iconos SVG con cinco pares idénticos byte a byte (`BanIcon`, `PencilIcon`, `SpinnerIcon` en `Conversation.tsx:801-877` y `GameList.tsx:562-836`; `PlusIcon` en `App.tsx:115` y `GameList.tsx:562`; `PanelIcon` en `App.tsx:95` y `Conversation.tsx:859`); tres variantes locales del mismo helper «ApiError.code → texto» (`messageFor` en Conversation, `adminErrorText` en AdminDialog, `errorText` en SettingsDialog); el mismo debounce de 300 ms con descarte por secuencia clonado en `SearchDialog.tsx:36-63` y `LibraryDialog.tsx:301-330`; la edición de título en línea duplicada entre Conversation y GameList; y formateo de fechas/timestamps a mano. El cliente ya tiene patrones de compartición que funcionan (`game-row-grid.ts`, `session-prefs.ts`, `ModalShell` usado por los seis diálogos), pero ninguno cubre estos casos.

## What Changes

- Crear `client/src/icons.tsx`: una única definición por icono; `PanelIcon` parametrizado por tamaño (16/18). Todos los componentes importan de ahí.
- Crear un helper único de ApiError → texto (parametrizado por mapa código → mensaje), sustituyendo las tres variantes locales; los mensajes por locale se mantienen idénticos.
- Crear el hook `useDebouncedQuery` (debounce 300 ms + descarte de respuestas obsoletas por secuencia) para SearchDialog y la pestaña IFDB de LibraryDialog.
- Crear el componente `InlineRename` (input con Enter/Escape/blur + commit) compartido por Conversation y GameList.
- Utilidad compartida de formateo de fechas/timestamps (listado de partidas, panel de administración, nombre de fichero de exportación).
- Sin cambio de comportamiento de UI: la salida renderizada y los tests existentes se mantienen.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: refactor puro de código de presentación con comportamiento observable idéntico; el cambio declara `skip_specs: true`.)

## Impact

- **Cliente**: `App.tsx`, `components/{Conversation,GameList,AdminDialog,SettingsDialog,SearchDialog,LibraryDialog,NewGameDialog}.tsx`, nuevos `icons.tsx` y módulos de apoyo; ajustes de imports en sus `.test.tsx`.
- **Servidor/API**: sin cambios. **i18n**: sin cambios de claves.
