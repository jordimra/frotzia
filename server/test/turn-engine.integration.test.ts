/**
 * Orquestador de turno (6.3) con MongoDB real (replica set en memoria) y dfrotz real.
 * El caso de fallo de save usa un intérprete falso y no necesita dfrotz.
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { sharedReplSetUri } from "./support/shared-mongo.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dfrotzSaveArgs, Interpreter } from "../src/game/interpreter.js";
import { parseZHeader, type ZHeader } from "../src/game/zheader.js";
import { checkSaveForStory } from "../src/save/quetzal.js";
import { startGame, runTurn, type LiveGame } from "../src/game/turn-engine.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";

const SETUP_TIMEOUT_MS = 180_000;
const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");
const LIMITS = { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 };

describe("orquestador de turno (integración)", () => {
  let conn: MongoConnection;
  let repos: Repositories;
  let saveDir: string;
  let story: ZHeader;

  beforeAll(async () => {
    conn = await connectMongo(sharedReplSetUri("frotzia_turn_test"), "frotzia_turn_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
    saveDir = await mkdtemp(join(tmpdir(), "frotzia-turn-"));
    const parsed = parseZHeader(
      new Uint8Array(await readFile(ADVENT).catch(() => new Uint8Array())),
    );
    if (parsed.ok) story = parsed.header;
    else story = {} as ZHeader;
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of ["playSessions", "turns", "saves"]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    if (saveDir) await rm(saveDir, { recursive: true, force: true });
    await conn?.close();
  }, SETUP_TIMEOUT_MS);

  async function createSession(): Promise<string> {
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId: "u1",
      gameId: "advent",
      playerLanguage: "es",
      stylingEnabled: false,
      activeTurn: -1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    } as never);
    return id;
  }

  it("un save fallido no persiste el turno ni avanza la partida", async () => {
    const sid = await createSession();
    const dir = await mkdtemp(join(tmpdir(), "frotzia-turn-fail-"));
    // Intérprete falso: el verbo de guardar no abre diálogo, así que el save falla.
    const fake = {
      send: async () => ({ output: "No puedo hacer eso.", endReason: "prompt", truncated: false }),
    };
    const live = {
      interpreter: fake as unknown as Interpreter,
      story,
      saveVerb: "guardar",
      saveDir: dir,
    } satisfies LiveGame;

    const res = await runTurn({ client: conn.client, repos }, sid, "mirar", live);
    expect(res).toMatchObject({ ok: false, reason: "save_failed", detail: "no_dialog" });
    expect(await conn.db.collection("turns").countDocuments({})).toBe(0);
    expect(await conn.db.collection("saves").countDocuments({})).toBe(0);
    const session = await repos.playSessions.findById(sid);
    expect(session).toMatchObject({ activeTurn: -1, version: 0 });
    await rm(dir, { recursive: true, force: true });
  });

  it("un juego sin guardado persiste el turno sin escribir save", async () => {
    const sid = await createSession();
    const dir = await mkdtemp(join(tmpdir(), "frotzia-turn-nosave-"));
    const fake = {
      send: async () => ({ output: "The end of story.", endReason: "prompt", truncated: false }),
    };
    const live = {
      interpreter: fake as unknown as Interpreter,
      story,
      saveVerb: "save",
      saveDir: dir,
      savesSupported: false,
    } satisfies LiveGame;

    const res = await runTurn({ client: conn.client, repos }, sid, "mirar", live);
    expect(res).toMatchObject({ ok: true, turnNumber: 0, saveId: null });
    expect(await conn.db.collection("saves").countDocuments({})).toBe(0);
    const turn = await conn.db.collection("turns").findOne({ playSessionId: sid, number: 0 });
    expect(turn?.rawOutput).toBe("The end of story.");
    expect(turn?.saveId).toBeUndefined();
    await rm(dir, { recursive: true, force: true });
  });

  it("el turno registra la entrada original del jugador y el comando enviado", async () => {
    const sid = await createSession();
    const dir = await mkdtemp(join(tmpdir(), "frotzia-turn-input-"));
    const fake = {
      send: async () => ({ output: "The end of story.", endReason: "prompt", truncated: false }),
    };
    const live = {
      interpreter: fake as unknown as Interpreter,
      story,
      saveVerb: "save",
      saveDir: dir,
      savesSupported: false,
    } satisfies LiveGame;

    // Con `originalInput` (comando normalizado o traducido): entrada y comando se conservan por
    // separado. Sin `originalInput`, la entrada registrada es el comando.
    const one = await runTurn({ client: conn.client, repos }, sid, "north", live, "mirar el mapa");
    expect(one).toMatchObject({ ok: true, turnNumber: 0 });
    const two = await runTurn({ client: conn.client, repos }, sid, "look", live);
    expect(two).toMatchObject({ ok: true, turnNumber: 1 });

    const first = await conn.db.collection("turns").findOne({ playSessionId: sid, number: 0 });
    expect(first?.input).toBe("mirar el mapa");
    expect(first?.command).toBe("north");
    const second = await conn.db.collection("turns").findOne({ playSessionId: sid, number: 1 });
    expect(second?.input).toBe("look");
    expect(second?.command).toBe("look");
    await rm(dir, { recursive: true, force: true });
  });

  it("el turno 0 de un juego sin guardado se persiste sin save", async () => {
    const sid = await createSession();
    const dir = await mkdtemp(join(tmpdir(), "frotzia-start-nosave-"));
    const fake = {
      send: async () => ({ output: "", endReason: "prompt", truncated: false }),
    };
    const live = {
      interpreter: fake as unknown as Interpreter,
      story,
      saveVerb: "save",
      saveDir: dir,
      savesSupported: false,
    } satisfies LiveGame;

    const res = await startGame({ client: conn.client, repos }, sid, live, "Introducción");
    expect(res).toMatchObject({ ok: true, turnNumber: 0, saveId: null });
    expect(await conn.db.collection("saves").countDocuments({})).toBe(0);
    expect(await conn.db.collection("turns").countDocuments({ playSessionId: sid })).toBe(1);
    await rm(dir, { recursive: true, force: true });
  });

  it.skipIf(!dfrotz || !existsSync(ADVENT))(
    "turno 0 y un turno con save persisten turno, save y versión",
    async () => {
      const sid = await createSession();
      const started = await Interpreter.start(
        { command: dfrotz as string, args: dfrotzSaveArgs(ADVENT, undefined, 1), cwd: saveDir },
        LIMITS,
      );
      const live: LiveGame = {
        interpreter: started.interpreter,
        story,
        saveVerb: "save",
        saveDir,
      };
      try {
        const zero = await startGame(
          { client: conn.client, repos },
          sid,
          live,
          started.intro.output,
        );
        expect(zero).toMatchObject({ ok: true, turnNumber: 0 });

        const one = await runTurn({ client: conn.client, repos }, sid, "north", live);
        expect(one).toMatchObject({ ok: true, turnNumber: 1 });
        if (!one.ok) return;

        const session = await repos.playSessions.findById(sid);
        expect(session).toMatchObject({ activeTurn: 1, version: 2 });

        const turn = await conn.db.collection("turns").findOne({ playSessionId: sid, number: 1 });
        expect(turn?.saveId).toBe(one.saveId);
        expect(turn?.rawOutput).toContain("deep valley to one side");

        const save = await repos.saves.findByTurn(sid, 1);
        expect(String(save?._id)).toBe(one.saveId);
        const bytes = new Uint8Array(save?.data.buffer.subarray(0, save.data.length()) ?? []);
        expect(checkSaveForStory(bytes, story)).toMatchObject({ ok: true });
        // Al persistir, el temporal del save ya no está en el directorio.
      } finally {
        await started.interpreter.kill();
      }
    },
  );
});
