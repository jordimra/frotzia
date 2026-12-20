# Tasks

## 1. i18n

- [ ] 1.1 Añadir las claves `exportSave`, `restoreSave`, `restoreSaveWarning`, `restoreSaveInvalid` y `restoredNotice` a la interfaz y a los 6 idiomas (en, es, de, fr, it, pt) en `client/src/i18n.ts`. Verificación: los tests de i18n (paridad de claves entre idiomas) pasan.

## 2. Servidor: exportación

- [ ] 2.1 Ruta `GET /sessions/:id/save`: dueño únicamente (ajena → 404), bytes del último save con `Content-Disposition` y nombre `<sesión>-<turno>.qzl`; 404 sin save. Verificación: tests de integración en `server/test/game-routes.integration.test.ts` (descarga con bytes idénticos, 404 sin save, 404 partida ajena, 401 sin sesión).

## 3. Servidor: importación

- [ ] 3.1 Repositorio: reemplazo atómico (misma transacción) de turnos y saves por el save base importado. Verificación: tests en `server/test/repositories.integration.test.ts` (historial anterior eliminado, save base presente, fallo atómico sin cambios).
- [ ] 3.2 Ruta `POST /sessions/:id/save`: cuerpo crudo con límite de 16 MB (413 al exceder), validación `checkSaveForStory` contra la historia (400 si inválida, partida intacta), restore con dfrotz `-L` en éxito. Verificación: tests de integración (import válido reemplaza estado, 400 save de otra historia, 400 fichero corrupto, 413 tamaño excedido, 404 partida ajena).

## 4. Cliente: acciones de fila

- [ ] 4.1 `GameList.tsx` + `App.tsx`: «Exportar save» y «Restaurar save…» en el menú «...» solo para juegos con `savesSupported`; export descarga el blob; import abre selector de fichero, `ConfirmDialog` con `restoreSaveWarning`, `POST` con cabeceras de mutación y recarga de la partida con `restoredNotice` en éxito. Verificación: casos en `GameList.test.tsx` (acciones presentes/ausentes según `savesSupported`) y `App.test.tsx` (export descarga, import confirma y avisa, cancelación no envía, 400 muestra `restoreSaveInvalid`).

## 5. Verificación global

- [ ] 5.1 `npm run lint` y `npm run format:check` en verde.
- [ ] 5.2 `npm test` completo (servidor y cliente) en verde.
- [ ] 5.3 `openspec validate add-save-export-import --strict` en verde.
