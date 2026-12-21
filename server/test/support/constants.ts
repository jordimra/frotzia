/**
 * Constantes compartidas por las suites de integración.
 */

/**
 * Timeout de los hooks de arranque/cierre de la pila de pruebas: el primer arranque de `mongod`
 * (replica set en memoria del global-setup) puede tardar; ver AGENTS.md.
 */
export const TEST_SETUP_TIMEOUT_MS = 180_000;

/** Origen público usado por las suites de integración (el hook de CSRF exige Origin coincidente). */
export const ORIGIN = "http://localhost:3000";
