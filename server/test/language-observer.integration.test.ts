import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import { syncCatalogToStore } from "../src/game/catalog-sync.js";
import { observeGameOutput, DETECTION_TEXT_CAP } from "../src/game/language-observer.js";
import type { CatalogGame } from "../src/game/catalog.js";

const SETUP_TIMEOUT_MS = 180_000;
const THRESHOLDS = { minTextChars: 400, confidence: 0.8 };
const header = { version: 5, release: 88, serial: "180101", checksum: 1234 };
const game = (gameId: string): CatalogGame => ({
  gameId,
  title: gameId,
  absolutePath: `/srv/stories/${gameId}.z5`,
  header,
  introInputs: [],
  saves: true,
});

const SPANISH =
  "En el corazón del antiguo bosque, los árboles susurran secretos a quien sabe escuchar. " +
  "Un sendero de piedra serpentea entre helechos y musgo, llevando al viajero hacia una cabaña " +
  "abandonada cuya puerta entreabierta invita a entrar. Dentro, el polvo cubre una mesa de roble " +
  "y una lámpara de aceite espera ser encendida por una mano valiente. Las ventanas dejan pasar " +
  "una luz débil, y en las paredes hay dibujos de caballos que nadie recuerda haber pintado.";

describe("detección de gameLanguage al jugar (game-catalog, 4.3)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_observer_test"), "frotzia_observer_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of ["games", "settings"]) await conn.db.collection(name).deleteMany({});
  });

  afterAll(async () => {
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  it("un juego pendiente detecta el idioma al jugar con texto suficiente", async () => {
    await syncCatalogToStore(repos, [game("pueblo")]);
    const changed = await observeGameOutput(repos, "pueblo", SPANISH, THRESHOLDS);
    const doc = await repos.games.findById("pueblo");
    expect(doc?.gameLanguage.code).toBe("es");
    expect(doc?.gameLanguage.source).toBe("auto");
    expect(changed).toBe(true);
  });

  it("informa el cambio de código: null→idioma es true", async () => {
    await syncCatalogToStore(repos, [game("cambio")]);
    expect(await observeGameOutput(repos, "cambio", SPANISH, THRESHOLDS)).toBe(true);
  });

  it("informa sin cambio cuando el código ya era ese (pending→confirmed)", async () => {
    await syncCatalogToStore(repos, [game("reevaluar")]);
    await conn.db.collection("games").updateOne(
      { _id: "reevaluar" as never },
      {
        $set: {
          gameLanguage: { code: "es", confidence: 0.5, source: "auto" },
          status: "pending",
        },
      },
    );
    const changed = await observeGameOutput(repos, "reevaluar", SPANISH, THRESHOLDS);
    const doc = await repos.games.findById("reevaluar");
    expect(doc?.gameLanguage.code).toBe("es");
    expect(changed).toBe(false);
  });

  it("con texto insuficiente no cambia gameLanguage pero acumula salida entre partidas", async () => {
    await syncCatalogToStore(repos, [game("corto")]);
    const first = await observeGameOutput(repos, "corto", "Hola. ".repeat(20), THRESHOLDS);
    const second = await observeGameOutput(repos, "corto", "Otra partida. ".repeat(10), THRESHOLDS);
    const doc = await repos.games.findById("corto");
    expect(doc?.gameLanguage.code).toBeNull();
    expect(doc?.status).toBe("pending");
    expect(doc?.detectionText?.length).toBeGreaterThan(0);
    expect(first).toBe(false);
    expect(second).toBe(false);
  });

  it("el texto acumulado se limita al tope de detección", async () => {
    await syncCatalogToStore(repos, [game("largo")]);
    for (let i = 0; i < 5; i++) {
      await observeGameOutput(repos, "largo", "x".repeat(1_000), THRESHOLDS);
    }
    expect((await repos.games.findById("largo"))?.detectionText?.length).toBe(DETECTION_TEXT_CAP);
  });

  it("una corrección manual no se sobrescribe al jugar", async () => {
    await syncCatalogToStore(repos, [game("manual")]);
    await conn.db.collection("games").updateOne(
      { _id: "manual" as never },
      {
        $set: {
          gameLanguage: { code: "en", confidence: 1, source: "manual" },
          status: "confirmed",
        },
      },
    );
    const changed = await observeGameOutput(repos, "manual", SPANISH, THRESHOLDS);
    const doc = await repos.games.findById("manual");
    expect(doc?.gameLanguage).toEqual({ code: "en", confidence: 1, source: "manual" });
    expect(doc?.detectionText).toBeUndefined();
    expect(changed).toBe(false);
  });

  it("un juego ya confirmado por detección no se reevalúa", async () => {
    await syncCatalogToStore(repos, [game("fijo")]);
    await conn.db.collection("games").updateOne(
      { _id: "fijo" as never },
      {
        $set: {
          gameLanguage: { code: "fr", confidence: 0.95, source: "auto" },
          status: "confirmed",
        },
      },
    );
    const changed = await observeGameOutput(repos, "fijo", SPANISH, THRESHOLDS);
    expect((await repos.games.findById("fijo"))?.gameLanguage.code).toBe("fr");
    expect(changed).toBe(false);
  });

  it("un juego inexistente se ignora sin error", async () => {
    await expect(observeGameOutput(repos, "no-existe", SPANISH, THRESHOLDS)).resolves.toBe(false);
  });
});
