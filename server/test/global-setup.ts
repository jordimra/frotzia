/**
 * MongoDB compartido de los tests de integración (agilidad de la suite): en vez de que cada
 * suite arranque su propia instancia de `mongod` (el cuello de botella de la suite y motivo del
 * límite histórico de 2 workers), global-setup levanta una única vez un replica set y un
 * servidor standalone. Cada suite conecta a su propia base de datos (nombres únicos por suite),
 * por lo que compartir el servidor no mezcla datos entre suites.
 *
 * Las URIs se publican en variables de entorno, que los workers fork heredan del proceso
 * principal: `FROTZIA_TEST_MONGO_URI` (replica set) y `FROTZIA_TEST_MONGO_STANDALONE_URI`
 * (sin replica set, para probar el rechazo de servidores no válidos).
 */
import { MongoMemoryReplSet, MongoMemoryServer } from "mongodb-memory-server";

export default async function setup(): Promise<() => Promise<void>> {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const standalone = await MongoMemoryServer.create();
  process.env.FROTZIA_TEST_MONGO_URI = repl.getUri();
  process.env.FROTZIA_TEST_MONGO_STANDALONE_URI = standalone.getUri();
  return async () => {
    await repl.stop();
    await standalone.stop();
  };
}
