/**
 * Formateo compartido de fechas/timestamps del cliente (centralize-client-ui-boilerplate):
 * vista localizable para listados y paneles, y marca de tiempo local para nombres de fichero.
 */

/** Vista localizable de un timestamp (listado de partidas, panel de administración). */
export function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString();
}

/** Marca de tiempo local `yyyyMMdd_hhmmss` (nombre de fichero de exportación: última actividad). */
export function fileStamp(value: string): string {
  const d = new Date(value);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
