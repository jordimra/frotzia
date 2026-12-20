# Proposal

## Why

La vista de búsqueda de IFDB de la biblioteca rompe la homogeneidad con el resto de listados: el detalle se abre como vista conmutable con botón «Volver» en vez de ficha fija abajo al pulsar la fila (patrón ya usado en el catálogo local y en el panel de administración), y las filas no ofrecen acceso directo a la ficha del juego en IFDB. El usuario pidió homogeneizar la vista y añadir un enlace externo al juego en IFDB donde ahora está el botón «Detalle».

## What Changes

- Las filas de resultados de IFDB se vuelven pulsables (clic, Enter/Espacio, con marcar la fila seleccionada) y muestran su ficha en un panel fijo abajo del diálogo, con su «x» para cerrar — mismo patrón que la ficha del catálogo local.
- Se elimina el botón «Detalle» por fila y la vista conmutable de ficha con «Volver»; la descarga segura y las referencias externas viven ahora en la ficha inferior.
- Cada fila incorpora, a la derecha (donde estaba «Detalle»), un enlace a la página del juego en IFDB (`https://ifdb.org/viewgame?id=…`, pestaña nueva), revelado al pasar el ratón o enfocar y visible en dispositivos sin hover; pulsarlo no selecciona la fila.
- Nueva clave i18n (`ifdbViewOnIfdb`) en los 6 idiomas.
- Sin cambios de servidor ni de API.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: «Vista de búsqueda de IFDB en la biblioteca» pasa a exigir la ficha en panel fijo abajo al pulsar la fila (homogeneizada con la del catálogo) y un enlace al juego en IFDB por fila; escenarios nuevos para la ficha inferior y el enlace externo.

## Impact

- `client/src/components/LibraryDialog.tsx` (reestructura de `IfdbPanel`: lista con scroll propio + ficha inferior; icono `ExternalLinkIcon`), `client/src/i18n.ts` (clave nueva en los 6 locales) y `client/src/components/LibraryDialog.test.tsx` (los tres tests de ficha actualizados al pulsado de fila; tests nuevos del enlace y del cierre de la ficha).
- Sin cambios en servidor, API ni dependencias.
