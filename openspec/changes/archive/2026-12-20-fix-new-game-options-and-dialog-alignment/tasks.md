# Tasks

## 1. Diálogos: opciones siempre visibles y formularios alineados

- [x] 1.1 En `NewGameDialog.tsx`: renderizar la zona de opciones de forma permanente (el aviso de no guardado sigue condicionado al juego elegido sin guardado) y alinear con columna de etiqueta fija `w-48 shrink-0` (texto de la etiqueta en `span`; en las filas de casillas, texto primero y control después en la segunda columna). Verificación: `NewGameDialog.test.tsx` en verde — opciones (dos comboboxes y casillas) visibles antes de elegir juego; elegir marca el juego (`aria-pressed`) y muestra el aviso de no guardado; confirmar deshabilitado sin elección; resto de tests adaptados.
- [x] 1.2 En `SettingsDialog.tsx`: mismo patrón con columna de etiqueta `w-64 shrink-0` en las filas de las tres secciones (Interfaz, LLM y Avanzados); la fila del botón de prueba de conexión no cambia. Verificación: `SettingsDialog.test.tsx` en verde (las consultas por etiqueta y placeholder siguen resolviendo).

## 2. Verificación global

- [x] 2.1 Tests del cliente, `npm run build`, `npm run lint` y `npm run format:check` en verde, y `openspec validate fix-new-game-options-and-dialog-alignment --strict` válido. (Sin cambios de servidor: no se relanza la suite del servidor.)

## Workflow follow-up

- Commit único y push a `master` tras la revisión del usuario.
- Despliegue con `node scripts/deploy.mjs` y verificación de `http://servidor:1111/health` (flujo habitual del proyecto).
- Archivar el cambio con sync de specs (`openspec/changes/fix-new-game-options-and-dialog-alignment` → `archive/`) cuando el usuario lo apruebe.
