/**
 * Operaciones sobre la partida (6.5 a 6.8) con MongoDB real y dfrotz real: rollback por edición,
 * deshacer, reinicio confirmado, guardar, borrado atómico y fallos de transacción simulados.
 * Solo con DFROTZ_PATH.
 */
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import type { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Interpreter, type InterpreterLimits } from "../src/game/interpreter.js";
import { deleteGame, confirmSaved, restartGame } from "../src/game/lifecycle.js";
import { editTurn, undoLastTurn } from "../src/game/rollback.js";
import { startGame, runTurn, type LiveGame } from "../src/game/turn-engine.js";
import { parseZHeader, type ZHeader } from "../src/game/zheader.js";
import { dfrotzSaveArgs } from "../src/game/interpreter.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import type { RestoreOptions } from "../src/game/restore.js";

const SETUP_TIMEOUT_MS = 180_000;
const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");
const LIMITS: InterpreterLimits = {
  turnTimeoutMs: 8000,
  turnQuiescenceMs: 500,
  maxOutputChars: 20_000,
};

describe.skipIf(!dfrotz || !existsSync(ADVENT))("operaciones de partida (integración)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;
  let story: ZHeader;
  let saveDir: string;
  let restoreOpts: RestoreOptions;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_session_ops_test"), "frotzia_session_ops_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
    saveDir = await mkdtemp(join(tmpdir(), "frotzia-ops-"));
    const parsed = parseZHeader(new Uint8Array(await readFile(ADVENT)));
    if (!parsed.ok) throw new Error("Advent.z5 no es una historia válida");
    story = parsed.header;
    restoreOpts = {
      story,
      storyPath: ADVENT,
      dfrotzPath: dfrotz as string,
      saveDir,
      saveVerb: "save",
      limits: LIMITS,
      seed: 1,
    };
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    for (const name of ["playSessions", "turns", "saves", "glossary"]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    if (saveDir) await rm(saveDir, { recursive: true, force: true });
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  const deps = () => ({ client: conn.client, repos });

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

  /** Partida con turno 0 (intro) y turno 1 (north). Devuelve el id y el proceso vivo. */
  async function playToTurnOne(): Promise<{ sid: string; live: LiveGame }> {
    const sid = await createSession();
    const started = await Interpreter.start(
      {
        command: dfrotz as string,
        args: dfrotzSaveArgs(ADVENT, undefined, 1),
        cwd: saveDir,
      },
      LIMITS,
    );
    const live: LiveGame = { interpreter: started.interpreter, story, saveVerb: "save", saveDir };
    await startGame(deps(), sid, live, started.intro.output);
    const one = await runTurn(deps(), sid, "north", live);
    expect(one).toMatchObject({ ok: true, turnNumber: 1 });
    return { sid, live };
  }

  async function counts(sid: string) {
    return {
      turns: await conn.db.collection("turns").countDocuments({ playSessionId: sid }),
      saves: await conn.db.collection("saves").countDocuments({ playSessionId: sid }),
    };
  }

  it("editar el turno 1 vuelve al save del turno 0 y ejecuta la entrada editada como turno 1", async () => {
    const { sid, live } = await playToTurnOne();
    const edited = await editTurn(deps(), sid, 1, "look", live, restoreOpts);
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.turn).toMatchObject({ ok: true, turnNumber: 1 });
    // Tras el rollback, "look" describe la sala inicial (carretera), no la del north.
    if (edited.turn.ok) expect(edited.turn.rawOutput).toContain("end of a road");
    expect(await counts(sid)).toEqual({ turns: 2, saves: 2 });
    await edited.live.interpreter.kill();
  });

  it("editar el turno 0 se rechaza sin tocar la partida", async () => {
    const { sid, live } = await playToTurnOne();
    expect(await editTurn(deps(), sid, 0, "look", live, restoreOpts)).toEqual({
      ok: false,
      reason: "turn_zero",
      notices: [],
    });
    expect(await counts(sid)).toEqual({ turns: 2, saves: 2 });
    await live.interpreter.kill();
  });

  it("un fallo de transacción en el rollback termina el proceso nuevo y deja el viejo intacto", async () => {
    const { sid, live } = await playToTurnOne();
    const brokenDeps = {
      client: {
        startSession: () => {
          throw new Error("transacción caída");
        },
      } as unknown as MongoClient,
      repos,
    };
    const res = await editTurn(brokenDeps, sid, 1, "look", live, restoreOpts);
    expect(res).toMatchObject({ ok: false, reason: "persist_failed" });
    expect(await counts(sid)).toEqual({ turns: 2, saves: 2 });
    // El proceso viejo sigue vivo y en el turno 1.
    const still = await live.interpreter.send("look");
    expect(still.output).toContain("deep valley to one side");
    await live.interpreter.kill();
  });

  it("deshacer en el turno 1 vuelve al turno 0; deshacer en el turno 0 no cambia nada", async () => {
    const { sid, live } = await playToTurnOne();
    const undone = await undoLastTurn(deps(), sid, live, restoreOpts);
    expect(undone).toMatchObject({ ok: true, turnNumber: 0 });
    if (!undone.ok) return;
    expect(await counts(sid)).toEqual({ turns: 1, saves: 1 });
    expect(await repos.playSessions.findById(sid)).toMatchObject({ activeTurn: 0 });

    const again = await undoLastTurn(deps(), sid, undone.live, restoreOpts);
    expect(again).toMatchObject({ ok: false, reason: "nothing_to_undo" });
    expect(await counts(sid)).toEqual({ turns: 1, saves: 1 });
    await undone.live.interpreter.kill();
  });

  it("/guardar confirma el turno activo sin crear turnos", async () => {
    const { sid, live } = await playToTurnOne();
    const res = await confirmSaved(repos, sid);
    expect(res).toMatchObject({ ok: true, activeTurn: 1 });
    expect(await counts(sid)).toEqual({ turns: 2, saves: 2 });
    await live.interpreter.kill();
  });

  it("/reiniciar sin confirmar no modifica la partida", async () => {
    const { sid, live } = await playToTurnOne();
    const res = await restartGame(deps(), sid, live, restoreOpts, false);
    expect(res).toMatchObject({ ok: false, reason: "not_confirmed" });
    expect(await counts(sid)).toEqual({ turns: 2, saves: 2 });
    await live.interpreter.kill();
  });

  it("/reiniciar confirmado deja solo el nuevo turno 0 y conserva el glosario", async () => {
    const { sid, live } = await playToTurnOne();
    await conn.db.collection("glossary").insertOne({ playSessionId: sid, term: "bosque" });
    const res = await restartGame(deps(), sid, live, restoreOpts, true);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(await counts(sid)).toEqual({ turns: 1, saves: 1 });
    expect(await repos.playSessions.findById(sid)).toMatchObject({ activeTurn: 0 });
    expect(await conn.db.collection("glossary").countDocuments({ playSessionId: sid })).toBe(1);
    const look = await res.live.interpreter.send("look");
    expect(look.output).toContain("end of a road");
    await res.live.interpreter.kill();
  });

  it("borrado con fallo de transacción no elimina nada", async () => {
    const { sid, live } = await playToTurnOne();
    const brokenDeps = {
      client: {
        startSession: () => {
          throw new Error("transacción caída");
        },
      } as unknown as MongoClient,
      repos,
    };
    const res = await deleteGame(brokenDeps, sid, live, saveDir);
    expect(res).toMatchObject({ ok: false, reason: "delete_failed" });
    expect(await repos.playSessions.findById(sid)).not.toBeNull();
    expect(await counts(sid)).toEqual({ turns: 2, saves: 2 });
    const still = await live.interpreter.send("look");
    expect(still.output).toContain("deep valley to one side");
    await live.interpreter.kill();
  });

  it("borrado correcto elimina partida, turnos, saves y glosario; después la partida no existe", async () => {
    const { sid, live } = await playToTurnOne();
    await conn.db.collection("glossary").insertOne({ playSessionId: sid, term: "bosque" });
    await mkdir(join(saveDir, "borrado"), { recursive: true });
    const dir = join(saveDir, "borrado");
    const res = await deleteGame(deps(), sid, live, dir);
    expect(res.ok).toBe(true);
    expect(await repos.playSessions.findById(sid)).toBeNull();
    expect(await counts(sid)).toEqual({ turns: 0, saves: 0 });
    expect(await conn.db.collection("glossary").countDocuments({ playSessionId: sid })).toBe(0);
    await expect(stat(dir)).rejects.toThrow();
    const again = await deleteGame(deps(), sid, undefined, saveDir);
    expect(again).toMatchObject({ ok: false, reason: "not_found" });
  });
});
