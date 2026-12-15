import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoMemoryReplSet, MongoMemoryServer } from "mongodb-memory-server";
import { connectMongo, ReplicaSetError, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";

const SETUP_TIMEOUT_MS = 180_000;

describe("MongoDB: replica set e índices (integración)", () => {
  let repl: MongoMemoryReplSet;
  let standalone: MongoMemoryServer;
  let conn: MongoConnection;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    standalone = await MongoMemoryServer.create();
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await conn?.close();
    await repl?.stop();
    await standalone?.stop();
  }, SETUP_TIMEOUT_MS);

  it(
    "conecta a un replica set y crear los índices dos veces no falla",
    async () => {
      conn = await connectMongo(repl.getUri("frotzia_test"), "frotzia_test");
      await ensureIndexes(conn.db);
      await expect(ensureIndexes(conn.db)).resolves.toBeUndefined();
    },
    SETUP_TIMEOUT_MS,
  );

  it(
    "rechaza un servidor que no es replica set",
    async () => {
      await expect(
        connectMongo(standalone.getUri("frotzia_test"), "frotzia_test"),
      ).rejects.toBeInstanceOf(ReplicaSetError);
    },
    SETUP_TIMEOUT_MS,
  );

  it("el índice único de turns impide dos turnos con el mismo número", async () => {
    const turns = conn.db.collection("turns");
    const indexes = await turns.indexes();
    const unique = indexes.find((i) => i.name === "turns_session_number_unique");
    expect(unique?.unique).toBe(true);

    await turns.insertOne({ playSessionId: "s1", number: 0 });
    await expect(turns.insertOne({ playSessionId: "s1", number: 0 })).rejects.toMatchObject({
      code: 11000,
    });
    await turns.deleteMany({});
  });

  it("el índice único de users impide dos usuarios con la misma identidad", async () => {
    const users = conn.db.collection("users");
    await users.insertOne({ provider: "github", externalId: "1" });
    await expect(users.insertOne({ provider: "github", externalId: "1" })).rejects.toMatchObject({
      code: 11000,
    });
    await users.deleteMany({});
  });

  it("authSessions y oauthStates tienen índice TTL sobre expiresAt", async () => {
    for (const name of ["authSessions", "oauthStates"]) {
      const indexes = await conn.db.collection(name).indexes();
      const ttl = indexes.find((i) => i.key.expiresAt === 1);
      expect(ttl?.expireAfterSeconds).toBe(0);
    }
  });
});
