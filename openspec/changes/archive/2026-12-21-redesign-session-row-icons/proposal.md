# Proposal

## Why

Los iconos de fila del sidebar no identifican el estado de cada partida de un vistazo: las partidas archivadas se ven idénticas a las en curso (solo cambia la subsección donde aparecen) y el candado cerrado usado para las partidas finalizadas tiene baja legibilidad y comparte gráfico con otras semánticas de bloqueo. El usuario pidió identificar las partidas archivadas en el panel y rediseñó el indicador de partida finalizada con un icono más reconocible.

## What Changes

- Las filas de partidas archivadas del sidebar mostrarán un **icono de caja de archivo** (caja con tapa y una flecha apuntando hacia abajo en su interior) en lugar del mando de juego. Este icono tiene prioridad sobre el mando y sobre el icono de prohibido del juego deshabilitado; si la partida archivada además está finalizada, su fila muestra también el check de finalizada.
- Las partidas finalizadas (`continuable === false`) sustituyen el candado cerrado por una **marca de verificación (check) dentro de un círculo**, con el mismo disparador y el título atenuado de siempre.
- Nueva clave i18n con el nombre accesible del icono de archivada en los seis idiomas de UI; el icono de finalizada reutiliza la clave existente `lockedGame`.
- Dos iconos nuevos en `client/src/icons.tsx` y retirada de `LockIcon`, que queda sin usos tras el cambio.
- Sin cambios de servidor, API ni datos: solo presentación de filas en el cliente.

## Capabilities

### New Capabilities

(Ninguna.)

### Modified Capabilities

- `chat-interface`:
  - El requirement «Indicador de partidas finalizadas» cambia su marca: de candado cerrado a check dentro de un círculo (mismos condicionantes, título atenuado y nombre accesible).
  - Requirement nuevo «Icono de partida archivada en el panel»: las filas archivadas muestran el icono de caja de archivo con nombre accesible, con las reglas de prioridad frente al icono de juego deshabilitado y al check de finalizada.

## Impact

- `client/src/components/GameList.tsx`: lógica de iconos de fila en `renderRow` y sus comentarios.
- `client/src/icons.tsx`: iconos nuevos (caja de archivo con flecha abajo, check en círculo); retirada de `LockIcon`.
- `client/src/i18n.ts`: nueva clave `archivedGame` en la interfaz `Dict` y en los seis locales (`en`, `es`, `de`, `fr`, `it`, `pt`).
- `client/src/components/GameList.test.tsx`: actualización de las pruebas del icono de finalizada y nuevas pruebas del icono de archivada y de sus prioridades.
- No afectados: servidor, API, componentes restantes y tests E2E (sin referencias a estos iconos).
