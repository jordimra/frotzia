/**
 * Pila de pruebas de integración: MongoDB compartido (lo levanta `global-setup.ts` una vez por
 * ejecución), índices y repositorios en una sola llamada, más la limpieza de colecciones entre
 * tests. Sustituye el `beforeAll`/`beforeEach`/`afterAll` clonado en las suites de integración.
 *
 * Cada suite usa su propia base de datos (nombre único) para que compartir el servidor no mezcle
 * datos; lo específico de cada suite (catálogos, manifiestos, intérprete falso) se sigue armando
 * localmente en su `beforeAll`.
 */
import type { Db, MongoClient } from "mongodb";
import { connectMongo } from "../../src/store/mongo.js";
import { ensureIndexes } from "../../src/store/indexes.js";
import { createRepositories, type Repositories } from "../../src/store/repositories.js";
import { sharedReplSetUri } from "./shared-mongo.js";

export interface TestStackOptions {
  /** Nombre de la base de datos: único por suite. */
  readonly dbName: string;
  /** URI explícita; por defecto, la del replica set compartido para `dbName`. */
  readonly uri?: string;
}

export interface TestStack {
  readonly client: MongoClient;
  readonly db: Db;
  readonly repos: Repositories;
  close(): Promise<void>;
}

/** Conecta al replica set compartido, asegura los índices y crea los repositorios. */
export async function startTestStack(options: TestStackOptions): Promise<TestStack> {
  const conn = await connectMongo(options.uri ?? sharedReplSetUri(options.dbName), options.dbName);
  try {
    await ensureIndexes(conn.db);
    return {
      client: conn.client,
      db: conn.db,
      repos: createRepositories(conn.db),
      close: () => conn.close(),
    };
  } catch (err) {
    await conn.close().catch(() => undefined);
    throw err;
  }
}

/** Todas las colecciones que la aplicación persiste (lista de limpieza por defecto). */
const KNOWN_COLLECTIONS: readonly string[] = [
  "users",
  "games",
  "playSessions",
  "turns",
  "saves",
  "authSessions",
  "oauthStates",
  "llmUsage",
  "settings",
  "userSettings",
  "glossary",
];

/**
 * Vacía las colecciones indicadas (por defecto, todas las conocidas). Cada suite pasa su propia
 * lista: limpiar de más podría borrar datos que siembra en `beforeAll` y sobreviven entre tests.
 */
export async function cleanCollections(
  db: Db,
  collections: readonly string[] = KNOWN_COLLECTIONS,
): Promise<void> {
  for (const name of collections) {
    await db.collection(name).deleteMany({});
  }
}
