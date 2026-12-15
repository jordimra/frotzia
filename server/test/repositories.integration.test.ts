import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import {
  createRepositories,
  VersionConflictError,
  type Repositories,
} from "../src/store/repositories.js";
import { runInTransaction } from "../src/store/transaction.js";

const SETUP_TIMEOUT_MS = 180_000;

describe("repositorios y transacciones (integración)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_repos_test"), "frotzia_repos_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of ["users", "playSessions", "turns", "saves", "oauthStates", "llmUsage"]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  it("upsertByIdentity crea un usuario una sola vez por (proveedor, id externo)", async () => {
    const a = await repos.users.upsertByIdentity("github", "42", { name: "Ana", uiLanguage: "es" });
    const b = await repos.users.upsertByIdentity("github", "42", {
      name: "Ana B",
      uiLanguage: "en",
    });
    expect(String(b._id)).toBe(String(a._id));
    expect(b.name).toBe("Ana B");
    expect(b.isAdmin).toBe(false);
    expect(await conn.db.collection("users").countDocuments({})).toBe(1);
  });

  it("un abort de transacción no deja turno ni save parciales", async () => {
    const playSessionId = "ps-abort";
    await expect(
      runInTransaction(conn.client, async (session) => {
        await repos.turns.insert(
          {
            playSessionId,
            number: 1,
            input: "norte",
            command: "north",
            rawOutput: "ok",
            createdAt: new Date(),
          },
          session,
        );
        await repos.saves.insert(
          { playSessionId, turnNumber: 1, data: new Uint8Array([1, 2, 3]), createdAt: new Date() },
          session,
        );
        throw new Error("fallo simulado al persistir el turno");
      }),
    ).rejects.toThrow("fallo simulado");

    expect(await repos.turns.listBySession(playSessionId)).toHaveLength(0);
    expect(await repos.saves.findByTurn(playSessionId, 1)).toBeNull();
  });

  it("una transacción confirmada deja turno y save visibles juntos", async () => {
    const playSessionId = "ps-commit";
    await runInTransaction(conn.client, async (session) => {
      await repos.turns.insert(
        {
          playSessionId,
          number: 1,
          input: "norte",
          command: "north",
          rawOutput: "ok",
          createdAt: new Date(),
        },
        session,
      );
      await repos.saves.insert(
        { playSessionId, turnNumber: 1, data: new Uint8Array([9, 8, 7]), createdAt: new Date() },
        session,
      );
    });

    const turns = await repos.turns.listBySession(playSessionId);
    expect(turns.map((t) => t.number)).toEqual([1]);
    const save = await repos.saves.findByTurn(playSessionId, 1);
    expect(save).not.toBeNull();
    expect(Buffer.from(save!.data.buffer.subarray(0, save!.data.length()))).toEqual(
      Buffer.from([9, 8, 7]),
    );
  });

  it("un state de OAuth solo se consume una vez", async () => {
    await repos.oauthStates.insert({
      state: "st-1",
      codeVerifier: "v",
      provider: "google",
      expiresAt: new Date(Date.now() + 60_000),
    });
    expect(await repos.oauthStates.consume("st-1")).not.toBeNull();
    expect(await repos.oauthStates.consume("st-1")).toBeNull();
  });

  it("llmUsage acumula requests y tokens del día", async () => {
    await repos.llmUsage.add("u1", "2026-12-15", 1, 100);
    await repos.llmUsage.add("u1", "2026-12-15", 2, 50);
    const usage = await repos.llmUsage.get("u1", "2026-12-15");
    expect(usage).toMatchObject({ requests: 3, tokens: 150 });
  });

  describe("guarda optimista por version en playSessions", () => {
    const now = new Date();
    const newSession = (id: string) => ({
      _id: id,
      userId: "u1",
      gameId: "advent",
      playerLanguage: "es",
      stylingEnabled: true,
      activeTurn: 0,
      version: 0,
      createdAt: now,
      lastActivityAt: now,
    });

    it("una escritura con versión obsoleta falla y no modifica la partida", async () => {
      await repos.playSessions.create(newSession("ps-ver-1"));
      await repos.playSessions.advanceVersion("ps-ver-1", 0, { activeTurn: 1 });
      await expect(
        repos.playSessions.advanceVersion("ps-ver-1", 0, { activeTurn: 5 }),
      ).rejects.toBeInstanceOf(VersionConflictError);
      const doc = await repos.playSessions.findById("ps-ver-1");
      expect(doc).toMatchObject({ activeTurn: 1, version: 1 });
    });

    it("dos escrituras concurrentes con la misma versión: solo una gana", async () => {
      await repos.playSessions.create(newSession("ps-ver-2"));
      const results = await Promise.allSettled([
        repos.playSessions.advanceVersion("ps-ver-2", 0, { activeTurn: 1 }),
        repos.playSessions.advanceVersion("ps-ver-2", 0, { activeTurn: 2 }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
      expect((await repos.playSessions.findById("ps-ver-2"))?.version).toBe(1);
    });
  });
});
