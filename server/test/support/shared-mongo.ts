/**
 * URIs de las instancias MongoDB compartidas que levanta `global-setup.ts` una vez por ejecución
 * (agilidad de la suite). Cada suite usa su propia base de datos (nombre único), así que
 * compartir el servidor no mezcla datos entre suites.
 */

/** Separa la autoridad (esquema+host+puerto+ruta) de la query string de un URI. */
function splitUri(uri: string): { authority: string; query: string } {
  const q = uri.indexOf("?");
  return q === -1
    ? { authority: uri, query: "" }
    : { authority: uri.slice(0, q), query: uri.slice(q) };
}

/** Añade el nombre de la base al path de un URI cuya ruta está vacía (getUri sin BD). */
function withDb(uri: string, dbName: string): string {
  const { authority, query } = splitUri(uri);
  return `${authority.replace(/\/+$/, "")}/${dbName}${query}`;
}

/** URI del replica set compartido (necesario para transacciones). */
export function sharedReplSetUri(dbName: string): string {
  const base = process.env.FROTZIA_TEST_MONGO_URI;
  if (base === undefined) {
    throw new Error(
      "Falta FROTZIA_TEST_MONGO_URI: los tests de integración necesitan el globalSetup de server/vitest.config.ts",
    );
  }
  return withDb(base, dbName);
}

/** URI del servidor standalone compartido (no es replica set; se rechaza a propósito). */
export function sharedStandaloneUri(dbName?: string): string {
  const base = process.env.FROTZIA_TEST_MONGO_STANDALONE_URI;
  if (base === undefined) {
    throw new Error(
      "Falta FROTZIA_TEST_MONGO_STANDALONE_URI: los tests de integración necesitan el globalSetup de server/vitest.config.ts",
    );
  }
  return dbName === undefined ? base : withDb(base, dbName);
}
