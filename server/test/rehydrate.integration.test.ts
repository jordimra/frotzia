/**
 * Rehidratación (6.4) con MongoDB real y dfrotz real. Simula un reinicio: el proceso se cierra,
 * se corrompe el save del último turno y se reconstruye desde el último save válido.
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { Binary } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Interpreter } from "../src/game/interpreter.js";
import { rehydrate, selectLastValidSave } from "../src/game/rehydrate.js";
import { parseZHeader, type ZHeader } from "../src/game/zheader.js";
import { runTurn, startGame, type LiveGame } from "../src/game/turn-engine.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";

const SETUP_TIMEOUT_MS = 180_000;
const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");
const LIMITS = { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 };

describe("selectLastValidSave (puro)", () => {
  const story = {} as ZHeader;
  it("sin ningún save devuelve null", () => {
    expect(selectLastValidSave([{ turnNumber: 0, bytes: undefined }], story)).toBeNull();
  });
  it("con saves inválidos devuelve null", () => {
    const bad = new Uint8Array([1, 2, 3]);
    expect(
      selectLastValidSave(
        [
          { turnNumber: 0, bytes: bad },
          { turnNumber: 1, bytes: undefined },
        ],
        story,
      ),
    ).toBeNull();
  });
});

describe("rehidratación (integración)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;
  let saveDir: string;
  let story: ZHeader;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_rehydrate_test"), "frotzia_rehydrate_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
    saveDir = await mkdtemp(join(tmpdir(), "frotzia-rehydrate-"));
    const parsed = parseZHeader(
      new Uint8Array(await readFile(ADVENT).catch(() => new Uint8Array())),
    );
    story = parsed.ok ? parsed.header : ({} as ZHeader);
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of ["playSessions", "turns", "saves"]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    if (saveDir) await rm(saveDir, { recursive: true, force: true });
    await conn?.close();
    await repl?.stop();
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

  function rehydrateOpts() {
    return {
      story,
      storyPath: ADVENT,
      dfrotzPath: dfrotz as string,
      saveDir,
      saveVerb: "save",
      limits: LIMITS,
      seed: 1,
    };
  }

  it.skipIf(!dfrotz || !existsSync(ADVENT))(
    "un save del último turno corrupto: se vuelve al turno anterior y se eliminan los posteriores",
    async () => {
      const sid = await createSession();
      const started = await Interpreter.start(
        {
          command: dfrotz as string,
          args: ["-m", "-q", "-R", ".", "-s", "1", ADVENT],
          cwd: saveDir,
        },
        LIMITS,
      );
      const live: LiveGame = { interpreter: started.interpreter, story, saveVerb: "save", saveDir };
      await startGame({ client: conn.client, repos }, sid, live, started.intro.output);
      const one = await runTurn({ client: conn.client, repos }, sid, "north", live);
      expect(one).toMatchObject({ ok: true, turnNumber: 1 });
      await started.interpreter.kill();

      // Reinicio simulado: el save del turno 1 queda corrupto en la base de datos.
      await conn.db
        .collection("saves")
        .updateOne(
          { playSessionId: sid, turnNumber: 1 },
          { $set: { data: new Binary(Buffer.from("nope")) } },
        );

      const res = await rehydrate({ client: conn.client, repos }, sid, rehydrateOpts());
      expect(res).toMatchObject({
        ok: true,
        turnNumber: 0,
        notices: [{ code: "resumed_from_turn", severity: "warning", activeTurn: 0 }],
      });
      if (!res.ok) return;

      expect(await conn.db.collection("turns").countDocuments({ playSessionId: sid })).toBe(1);
      expect(await conn.db.collection("saves").countDocuments({ playSessionId: sid })).toBe(1);
      expect(await repos.playSessions.findById(sid)).toMatchObject({ activeTurn: 0 });

      // El proceso nuevo está en el turno 0: la sala inicial, no la del north.
      const look = await res.live.interpreter.send("look");
      await res.live.interpreter.kill();
      expect(look.output).toContain("end of a road");
    },
  );

  it("sin ningún save válido la partida es no recuperable y no se toca nada", async () => {
    const sid = await createSession();
    await conn.db.collection("turns").insertOne({
      playSessionId: sid,
      number: 0,
      input: "",
      command: "",
      rawOutput: "intro",
      saveId: "missing",
      createdAt: new Date(),
    });
    const res = await rehydrate({ client: conn.client, repos }, sid, rehydrateOpts());
    expect(res).toEqual({ ok: false, reason: "unrecoverable" });
    expect(await conn.db.collection("turns").countDocuments({ playSessionId: sid })).toBe(1);
  });
});
