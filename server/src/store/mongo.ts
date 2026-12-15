import { MongoClient, type Db } from "mongodb";

/** El servidor no es un replica set utilizable: sin replica set no hay transacciones (D4). */
export class ReplicaSetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReplicaSetError";
  }
}

export interface MongoConnection {
  readonly client: MongoClient;
  readonly db: Db;
  close(): Promise<void>;
}

interface HelloResponse {
  setName?: unknown;
  isWritablePrimary?: unknown;
}

/** Conecta, comprueba que es un replica set con primario y devuelve la base configurada. */
export async function connectMongo(uri: string, dbName: string): Promise<MongoConnection> {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    await assertReplicaSet(client);
  } catch (err) {
    await client.close().catch(() => undefined);
    throw err;
  }
  return {
    client,
    db: client.db(dbName),
    close: () => client.close(),
  };
}

/** Lanza ReplicaSetError si el servidor no es un replica set con primario escribible. */
export async function assertReplicaSet(client: MongoClient): Promise<void> {
  const hello = (await client.db("admin").command({ hello: 1 })) as HelloResponse;
  if (typeof hello.setName !== "string") {
    throw new ReplicaSetError("MongoDB no está configurado como replica set (falta setName)");
  }
  if (hello.isWritablePrimary !== true) {
    throw new ReplicaSetError("el replica set no tiene un primario escribible");
  }
}
