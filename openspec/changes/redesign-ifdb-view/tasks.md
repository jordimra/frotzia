# Tasks

## 1. i18n

- [x] 1.1 En `client/src/i18n.ts`: clave `ifdbViewOnIfdb` en la interfaz `Dict` y en los 6 locales (D4). Verificación: test de paridad de `i18n.test.ts` en verde.

## 2. Vista IFDB

- [x] 2.1 En `LibraryDialog.tsx`: sacar `IfdbPanel` del scroller compartido y darle columna propia (búsqueda arriba, resultados con scroll en medio, ficha inferior al final) (D1); filas de resultado pulsables con selección alternante y marca (D2); ficha inferior homogeneizada con la del catálogo (misma geometría, «x» que cierra y deselecciona, sin «Volver» ni vista sustituta); deselección al cambiar la consulta y al fallar la carga de la ficha (D2). Verificación: `npm run build`.
- [x] 2.2 En `LibraryDialog.tsx`: enlace externo por fila a `https://ifdb.org/viewgame?id=…` (pestaña nueva, `noopener noreferrer`, detiene la propagación) con `ExternalLinkIcon` nuevo y revelado estándar del repo (D3); eliminar el botón «Detalle». Verificación: `npm run build` y revisión de clases del revelado.

## 3. Tests y verificación integral

- [x] 3.1 En `LibraryDialog.test.tsx`: actualizar los tres tests de ficha al pulsado de fila; tests nuevos del enlace externo (href/rel/nombre accesible/no selecciona la fila) y del cierre de la ficha con «x» (D5). Verificación: tests en verde.
- [x] 3.2 Ejecutar las comprobaciones del repo: `npx vitest run --root client`, `npm run format`, `npm run lint` y `npm run build`. Verificación: todo en verde.
