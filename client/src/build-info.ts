/**
 * Versión y build inyectados en tiempo de compilación por `client/vite.config.ts`. La versión
 * proviene de server/src/version.ts (la misma que reporta /health) y el build es la marca
 * temporal absoluta (epoch) del build del cliente, formateada aquí en la zona horaria de quien
 * mira la interfaz: la hora mostrada coincide con su reloj.
 *
 * Las constantes globales solo existen tras la sustitución de `define`; las comprobaciones de
 * `typeof` mantienen el módulo seguro si algún entorno (p. ej. un test suelto) las omite.
 */
declare const __APP_VERSION__: string | undefined;
declare const __BUILD_ID__: number | undefined;

const pad = (n: number): string => String(n).padStart(2, "0");

/** Formatea un epoch en milisegundos como marca temporal local (aaaammdd.hhmm). */
function formatBuildId(epochMs: number): string {
  const d = new Date(epochMs);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.${pad(
    d.getHours(),
  )}${pad(d.getMinutes())}`;
}

/** Versión de la aplicación (p. ej. «0.1.0»); «0.0.0» si el bundle no la lleva inyectada. */
export const APP_VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";

/** Build del cliente en la zona horaria local (aaaammdd.hhmm); null si el bundle no lo lleva. */
export const BUILD_ID: string | null =
  typeof __BUILD_ID__ === "number" ? formatBuildId(__BUILD_ID__) : null;
