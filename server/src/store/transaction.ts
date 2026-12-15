import type { ClientSession, MongoClient } from "mongodb";

/**
 * Ejecuta fn dentro de una transacción multi-documento. Si fn lanza, la transacción se aborta
 * y no queda ninguna escritura parcial; el error se propaga. El driver reintenta errores
 * transitorios de la transacción.
 */
export async function runInTransaction<T>(
  client: MongoClient,
  fn: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = client.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}
