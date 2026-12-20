/**
 * Versión y build inyectados en tiempo de compilación por `client/vite.config.ts`. La versión
 * proviene de server/src/version.ts (la misma que reporta /health) y el build es la marca
 * temporal UTC (aaaammdd.hhmm) del build del cliente.
 *
 * Las constantes globales solo existen tras la sustitución de `define`; las comprobaciones de
 * `typeof` mantienen el módulo seguro si algún entorno (p. ej. un test suelto) las omite.
 */
declare const __APP_VERSION__: string | undefined;
declare const __BUILD_ID__: string | undefined;

/** Versión de la aplicación (p. ej. «0.1.0»); «0.0.0» si el bundle no la lleva inyectada. */
export const APP_VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";

/** Build del cliente (aaaammdd.hhmm UTC); null si el bundle no lo lleva inyectado. */
export const BUILD_ID: string | null = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : null;
