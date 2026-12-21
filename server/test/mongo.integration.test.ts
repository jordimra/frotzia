import { afterAll, describe, expect, it } from "vitest";
import { connectMongo, ReplicaSetError, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { sharedReplSetUri, sharedStandaloneUri } from "./support/shared-mongo.js";
import { TEST_SETUP_TIMEOUT_MS } from "./support/constants.js";

describe("MongoDB: replica set e índices (integración)", () => {
  let conn: MongoConnection;

  afterAll(async () => {
    await conn?.close();
  }, TEST_SETUP_TIMEOUT_MS);

  it(
    "conecta a un replica set y crear los índices dos veces no falla",
    async () => {
      conn = await connectMongo(sharedReplSetUri("frotzia_test"), "frotzia_test");
      await ensureIndexes(conn.db);
      await expect(ensureIndexes(conn.db)).resolves.toBeUndefined();
    },
    TEST_SETUP_TIMEOUT_MS,
  );

  it(
    "rechaza un servidor que no es replica set",
    async () => {
      await expect(
        connectMongo(sharedStandaloneUri("frotzia_test"), "frotzia_test"),
      ).rejects.toBeInstanceOf(ReplicaSetError);
    },
    TEST_SETUP_TIMEOUT_MS,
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
