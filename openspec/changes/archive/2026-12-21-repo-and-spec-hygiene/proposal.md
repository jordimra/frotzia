# Proposal

## Why

Quedan residuos de higiene en el repositorio y en la trazabilidad OpenSpec: `apply-output.json` está versionado en la raíz (commit `3e82121`) —es salida del proceso `apply` de un cambio ya archivado y referencia rutas inexistentes (`openspec/changes/confirmacion-borrado-ventana-completa`)—; dos cambios archivados tienen tareas sin marcar (`2026-12-20-add-ifdb-download` 2.1: el cliente IFDB está implementado en `server/src/ifdb/client.ts` pero la tarea nunca se marcó; `2026-12-17-confirmacion-borrado-ventana-completa` 2.1-2.2: verificaciones pendientes al archivar); el `AGENTS.md` local sigue citando `add-frotzia-core` como cambio activo (archivado el 2026-12-16; hoy no hay cambios activos); y `server/test/api-docs.test.ts` valida `docs/api.md` contra las rutas registradas pero no registra `ifdb-routes`.

## What Changes

- Retirar `apply-output.json` de git (`git rm --cached`) y añadirlo a `.gitignore`.
- Marcar la tarea 2.1 de `add-ifdb-download` en su `tasks.md` archivado (verificable en código).
- Resolver las tareas 2.1-2.2 de `confirmacion-borrado-ventana-completa`: ejecutar la batería de tests del cliente (2.1) y realizar la verificación en navegador (2.2); marcarlas si pasan, o dejarlas abiertas e informarlo.
- Actualizar `AGENTS.md` al estado actual (sin cambios activos; cómo continuar el flujo con nuevas propuestas).
- Registrar `ifdb-routes` en `api-docs.test.ts` para que las rutas de IFDB queden también sometidas a la validación cruzada con `docs/api.md`.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: herramienta de repositorio y documentación; el cambio declara `skip_specs: true`.)

## Impact

- **Repositorio**: `apply-output.json`, `.gitignore`, `AGENTS.md`.
- **OpenSpec**: `openspec/changes/archive/2026-12-20-add-ifdb-download/tasks.md` y `openspec/changes/archive/2026-12-17-confirmacion-borrado-ventana-completa/tasks.md`.
- **Tests**: `server/test/api-docs.test.ts`.
