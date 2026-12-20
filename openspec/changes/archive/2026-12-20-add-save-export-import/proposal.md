# Proposal

## Why

El usuario no puede sacar ni reintroducir el estado de sus partidas: los saves Quetzal se producen y persisten en el servidor (bytes opacos validados contra la cabecera IFhd de la historia), pero no hay forma de exportarlos ni de restaurarlos desde un fichero. La infraestructura ya existe (`SaveDoc`, `checkSaveForStory`, restore con dfrotz `-L`); falta exponerla al usuario con las medidas de seguridad y confirmación adecuada.

## What Changes

- El menú «...» de cada fila de partida añade «Exportar save» y «Restaurar save…» (ocultos en juegos sin soporte de guardado).
- «Exportar save» descarga el último save de la partida como fichero `<sesión>-<turno>.qzl`.
- «Restaurar save…» pide un fichero, muestra una confirmación explícita (la partida continúa desde el estado importado y su historial anterior se reemplaza), sube los bytes y restaura la partida; si el fichero no es un save válido de esa historia se rechaza con aviso y la partida no se modifica.
- Servidor: `GET /sessions/:id/save` (descarga; 404 sin save o en partidas ajenas) y `POST /sessions/:id/save` (bytes crudos con límite de tamaño; validación IFhd contra la historia antes de entregar a dfrotz; en éxito reemplaza turnos y saves y reinicia la partida desde el estado importado).
- Nuevas claves i18n (`exportSave`, `restoreSave`, `restoreSaveWarning`, `restoreSaveInvalid`, `restoredNotice`) en los 6 idiomas.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: se añade un requisito nuevo sobre las acciones de exportación y restauración de saves en el menú de fila.
- `save-persistence`: se añaden requisitos nuevos sobre la exportación del save de una partida y la importación de un save externo (validación IFhd, límite de tamaño y reemplazo del historial).

## Impact

- Servidor: rutas `GET/POST /sessions/:id/save` en `server/src/web/game-routes.ts`; acceso al último save y reemplazo atómico de turnos/saves en `server/src/store/repositories.ts`; reutilización de `checkSaveForStory` y del restore con dfrotz.
- Cliente: `client/src/components/GameList.tsx` (acciones del menú), `client/src/App.tsx` (descarga, selector de fichero, confirmación), `client/src/api.ts`, `client/src/i18n.ts`.
- Tests: `server/test/game-routes.integration.test.ts`, `server/test/repositories.integration.test.ts`, `client/src/components/GameList.test.tsx`, `client/src/App.test.tsx`.
- Sin impacto en despliegue.
