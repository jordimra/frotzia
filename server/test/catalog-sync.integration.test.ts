import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import { syncCatalogToStore } from "../src/game/catalog-sync.js";
import type { CatalogGame } from "../src/game/catalog.js";

const SETUP_TIMEOUT_MS = 180_000;

const header = { version: 5, release: 88, serial: "180101", checksum: 1234 };
const game = (gameId: string, title = gameId): CatalogGame => ({
  gameId,
  title,
  absolutePath: `/srv/stories/${gameId}.z5`,
  header,
  introInputs: [],
  saves: true,
});

describe("sincronización del catálogo con MongoDB (4.3)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_sync_test"), "frotzia_sync_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of ["games", "settings"]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  it("un juego nuevo entra como pendiente, sin idioma determinado", async () => {
    await syncCatalogToStore(repos, [game("advent")]);
    const doc = await repos.games.findById("advent");
    expect(doc?.gameLanguage).toEqual({ code: null, confidence: 0, source: "auto" });
    expect(doc?.status).toBe("pending");
    expect(doc?.saveVerb).toBe("save");
    expect(doc?.title).toBe("advent");
  });

  it("una corrección manual sobrevive a un reinicio del servidor", async () => {
    await syncCatalogToStore(repos, [game("pueblo")]);
    await conn.db.collection("games").updateOne(
      { _id: "pueblo" as never },
      {
        $set: {
          gameLanguage: { code: "es", confidence: 1, source: "manual" },
          status: "confirmed",
        },
      },
    );
    await syncCatalogToStore(repos, [game("pueblo", "Pueblo nuevo")]);
    const doc = await repos.games.findById("pueblo");
    expect(doc?.gameLanguage).toEqual({ code: "es", confidence: 1, source: "manual" });
    expect(doc?.status).toBe("confirmed");
    expect(doc?.title).toBe("Pueblo nuevo");
  });

  it("actualiza la ruta y la cabecera sin tocar gameLanguage ni saveVerb", async () => {
    await syncCatalogToStore(repos, [game("aisle")]);
    await conn.db
      .collection("games")
      .updateOne({ _id: "aisle" as never }, { $set: { saveVerb: "guardar" } });
    const moved = { ...game("aisle"), absolutePath: "/otro/Aisle.z5" };
    await syncCatalogToStore(repos, [moved]);
    const doc = await repos.games.findById("aisle");
    expect(doc?.storyPath).toBe("/otro/Aisle.z5");
    expect(doc?.saveVerb).toBe("guardar");
  });

  it("la migración del 'en' manual fijado devuelve el juego a pendiente, una sola vez", async () => {
    // Base heredada del arranque anterior: el juego ya existe con "en" manual, y la migración
    // aún no se ha registrado.
    await conn.db.collection("games").insertOne({
      _id: "advent",
      storyPath: "/srv/stories/advent.z5",
      title: "advent",
      header,
      gameLanguage: { code: "en", confidence: 1, source: "manual" },
      status: "confirmed",
      saveVerb: "save",
    } as never);
    const first = await syncCatalogToStore(repos, [game("advent")]);
    expect(first.migrated).toBe(1);
    expect((await repos.games.findById("advent"))?.status).toBe("pending");

    // Una corrección posterior a mano (en) no se vuelve a tocar en arranques siguientes.
    await conn.db.collection("games").updateOne(
      { _id: "advent" as never },
      {
        $set: {
          gameLanguage: { code: "en", confidence: 1, source: "manual" },
          status: "confirmed",
        },
      },
    );
    const second = await syncCatalogToStore(repos, [game("advent")]);
    expect(second.migrated).toBe(0);
    expect((await repos.games.findById("advent"))?.gameLanguage.code).toBe("en");
  });

  it("la migración no toca juegos con idioma detectado automáticamente", async () => {
    await syncCatalogToStore(repos, [game("aisle")]);
    await conn.db.collection("games").updateOne(
      { _id: "aisle" as never },
      {
        $set: {
          gameLanguage: { code: "en", confidence: 0.95, source: "auto" },
          status: "confirmed",
        },
      },
    );
    await syncCatalogToStore(repos, [game("aisle")]);
    expect((await repos.games.findById("aisle"))?.gameLanguage.source).toBe("auto");
  });
});
