/**
 * Contratos de la API HTTP de frotzia: fuente única de verdad de las formas de petición y respuesta
 * consumidas por servidor (`satisfies` en los literales) y cliente (tipos de `api.ts`). Los esquemas
 * Zod no se ejecutan en runtime de producción: son la fuente de los tipos y de los tests de paridad.
 */
export * from "./admin.js";
export * from "./errors.js";
export * from "./games.js";
export * from "./ifdb.js";
export * from "./me.js";
export * from "./sessions.js";
export * from "./settings.js";
