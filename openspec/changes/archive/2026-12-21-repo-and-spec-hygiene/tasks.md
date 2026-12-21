# Tasks

## 1. Repositorio

- [x] 1.1 Retirar `apply-output.json` del índice de git (`git rm --cached apply-output.json`), añadirlo a `.gitignore` y dejar el fichero local sin versionar. Verificación: `git ls-files apply-output.json` no devuelve nada y `git status` queda limpio tras el commit.
- [x] 1.2 Actualizar `AGENTS.md` al estado actual: ya no existe el cambio activo `add-frotzia-core` (archivado el 2026-12-16), reflejar el flujo de nuevas propuestas y los comandos vigentes. Verificación: revisión del documento; ninguna referencia a cambios inexistentes.

## 2. Trazabilidad OpenSpec

- [x] 2.1 Verificar la implementación de la tarea 2.1 de `add-ifdb-download` (`server/src/ifdb/client.ts`: cliente de búsqueda y ficha con User-Agent propio, timeout y parseo Zod; errores explícitos de red/403/contrato) y marcarla como `[x]` en su `tasks.md` archivado. Verificación: `openspec list --all --json` refleja 12/12 tareas completadas en ese cambio.
- [x] 2.2 Resolver las tareas 2.1-2.2 de `confirmacion-borrado-ventana-completa`: ejecutar la batería del cliente (`npm test --workspace client`, typecheck y lint) y realizar la verificación en navegador (fondo oscuro a pantalla completa, centrado y cierre con Cancelar/Confirmar en pantalla ancha y estrecha <768 px, para borrar partida y para crear partida sin guardado). Marcarlas solo si pasan; si alguna falla, dejarla abierta e informarlo al usuario. Verificación: `tasks.md` archivado honesto y suites del cliente en verde.

## 3. Test de documentación de API

- [x] 3.1 Registrar `ifdb-routes` en `server/test/api-docs.test.ts` (dependencias stub) para que las rutas de IFDB queden incluidas en la validación cruzada con `docs/api.md`. Verificación: `npx vitest run --root server -t "api-docs"` pasa y el conteo de rutas documentadas no disminuye.

## 4. Verificación integral

- [x] 4.1 Ejecutar `npm run lint`, `npm run format:check` y `openspec validate repo-and-spec-hygiene --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit y push (los cambios de tests y documentación se despliegan con el siguiente deploy habitual).
- Archivar el cambio cuando el usuario lo confirme.
