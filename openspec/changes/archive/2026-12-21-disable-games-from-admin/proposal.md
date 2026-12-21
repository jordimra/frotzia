# Proposal

## Why

Los administradores necesitan retirar juegos del catálogo sin borrar ficheros ni romper partidas existentes, y el icono de editar de cada fila de «Administrar > Juegos» es redundante (pulsar la fila ya abre el panel de detalle). Al deshabilitar un juego, sus partidas activas deben quedar en solo lectura con indicación visual clara: icono y título atenuado en el panel de partidas y un aviso en la cabecera de la conversación.

## What Changes

- Servidor: flag `disabled` por juego (persistente), catálogo público excluye deshabilitados, listado de administración propio que los incluye marcados, rechazo de partidas nuevas y de toda mutación (comandos, edición de turno, reinicio, restauración de guardado) en partidas de juegos deshabilitados (error `game_disabled`). Las sesiones de juego conservan lectura y exportación de saves.
- El resumen y el detalle de partida informan `readOnly` y `savesSupported` para que el panel lateral no dependa del catálogo público.
- Administrar > Juegos: el icono de editar de cada fila se sustituye por deshabilitar/habilitar con doble confirmación (aviso + escritura del título exacto); el listado incluye los deshabilitados marcados para poder reactivarlos.
- Cliente: fila de partida con icono de juego deshabilitado y título atenuado; al abrirla, aviso en la cabecera de la conversación («juego deshabilitado, solo lectura»), entrada de comandos deshabilitada y acciones de mutación (editar turno, reiniciar, restaurar) no ofrecidas; exportación de saves disponible cuando el juego lo admita.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `game-catalog`: requirement nuevo «Deshabilitación de juegos» (flag, exclusión del catálogo público, rechazo de partidas nuevas, partidas existentes en solo lectura, reversibilidad y persistencia entre arranques).
- `admin-panel`: «Curaduría de juegos en el panel de administración» deja de ofrecer el icono de editar (la fila sigue abriendo el detalle) y requirement nuevo «Deshabilitar y habilitar juegos desde el panel» con doble confirmación por título exacto.
- `chat-interface`: requirement nuevo de presentación en solo lectura de las partidas de juegos deshabilitados (icono y título atenuado en la fila, aviso en la cabecera, entrada y acciones de mutación deshabilitadas, exportación de saves disponible).

## Impact

- Servidor: `server/src/store/repositories.ts` (`GameDoc.disabled`, `setDisabled`), `server/src/web/game-routes.ts` (filtro del catálogo público, guards de mutación, campos del resumen/detalle de partida) y superficie admin de listado de juegos; tests de integración.
- Cliente: `client/src/api.ts` (tipos), `client/src/components/AdminDialog.tsx` (listado admin, acción deshabilitar/habilitar, doble confirmación), `client/src/components/ConfirmDialog.tsx` (confirmación con texto esperado), `client/src/components/GameList.tsx` (icono + atenuación, acciones), `client/src/components/Conversation.tsx` y `client/src/App.tsx` (solo lectura y aviso), `client/src/i18n.ts` (claves nuevas en los 6 idiomas).
- Sin cambios en `dfrotz` ni en el formato de saves; el fichero de la historia deshabilitada permanece en el servidor.
