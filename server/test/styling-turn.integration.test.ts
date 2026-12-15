/**
 * Estilización dentro del turno (9.3, 9.4) con MongoDB real y dfrotz real (requiere DFROTZ_PATH).
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dfrotzSaveArgs, Interpreter } from "../src/game/interpreter.js";
import { parseZHeader, type ZHeader } from "../src/game/zheader.js";
import { startGame, runTurn, type LiveGame, type TurnStyling } from "../src/game/turn-engine.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import { LruCache } from "../src/style/lru.js";
import type { StyleResult } from "../src/llm/provider.js";

const SETUP_TIMEOUT_MS = 180_000;
const dfrotz = process.env.DFROTZ_PATH;
const here = dirname(fileURLToPath(import.meta.url));
const ADVENT = join(here, "..", "..", "fixtures", "stories", "Advent.z5");
const LIMITS = { turnTimeoutMs: 8000, turnQuiescenceMs: 500, maxOutputChars: 20_000 };
const ready = Boolean(dfrotz) && existsSync(ADVENT);

describe.skipIf(!ready)("estilización en el turno (integración)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;
  let saveDir: string;
  let story: ZHeader;

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_styling_test"), "frotzia_styling_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
    saveDir = await mkdtemp(join(tmpdir(), "frotzia-styling-"));
    const parsed = parseZHeader(new Uint8Array(await readFile(ADVENT)));
    if (!parsed.ok) throw new Error("cabecera de Advent no válida");
    story = parsed.header;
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

  async function createSession(stylingEnabled: boolean): Promise<string> {
    const id = randomUUID();
    await repos.playSessions.create({
      _id: id,
      userId: "u1",
      gameId: "advent",
      playerLanguage: "es",
      stylingEnabled,
      activeTurn: -1,
      version: 0,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });
    return id;
  }

  function styling(
    styleTurn: () => Promise<StyleResult>,
    cache = new LruCache<string, StyleResult>(10),
  ): TurnStyling {
    return {
      provider: { styleTurn },
      timeoutMs: 2000,
      cache,
      uiLanguage: "es",
      gameLanguage: "en",
    };
  }

  it("turno estilizado válido: salida validada y término del glosario aplicado (9.3)", async () => {
    const sid = await createSession(true);
    const started = await Interpreter.start(
      { command: dfrotz as string, args: dfrotzSaveArgs(ADVENT, undefined, 1), cwd: saveDir },
      LIMITS,
    );
    const live: LiveGame = { interpreter: started.interpreter, story, saveVerb: "save", saveDir };
    const raw = started.intro.output;
    expect(raw).toContain("building");
    try {
      await repos.glossary.insertIfAbsent({
        playSessionId: sid,
        uiLanguage: "es",
        source: "building",
        target: "edificio",
        category: "object",
        forms: [],
      });
      const styleTurn = vi.fn(async (r: string): Promise<StyleResult> => ({
        text: toSpanishStyled(r),
        mappings: [],
      }));
      const zero = await startGame(
        { client: conn.client, repos, styling: styling(styleTurn) },
        sid,
        live,
        raw,
      );
      expect(zero).toMatchObject({ ok: true });
      expect(zero.fallbackReason).toBeNull();
      expect(zero.notices.some((n) => n.code === "raw_output")).toBe(false);
      const turn = await conn.db.collection("turns").findOne({ playSessionId: sid, number: 0 });
      expect(turn?.["styledOutput"]).toContain("edificio");
      expect(turn?.["fallbackReason"]).toBeUndefined();
    } finally {
      await started.interpreter.kill();
    }
  });

  it("acierto de caché en el orquestador: el segundo turno con la misma salida no llama al proveedor (9.3)", async () => {
    const cache = new LruCache<string, StyleResult>(10);
    const styleTurn = vi.fn(async (r: string): Promise<StyleResult> => ({
      text: toSpanishStyled(r),
      mappings: [],
    }));
    const sids = [await createSession(true), await createSession(true)];
    for (const sid of sids) {
      const started = await Interpreter.start(
        { command: dfrotz as string, args: dfrotzSaveArgs(ADVENT, undefined, 1), cwd: saveDir },
        LIMITS,
      );
      const live: LiveGame = { interpreter: started.interpreter, story, saveVerb: "save", saveDir };
      try {
        await repos.glossary.insertIfAbsent({
          playSessionId: sid,
          uiLanguage: "es",
          source: "building",
          target: "edificio",
          category: "object",
          forms: [],
        });
        const zero = await startGame(
          { client: conn.client, repos, styling: styling(styleTurn, cache) },
          sid,
          live,
          started.intro.output,
        );
        expect(zero.fallbackReason).toBeNull();
      } finally {
        await started.interpreter.kill();
      }
    }
    expect(styleTurn).toHaveBeenCalledTimes(1);
  });

  it("validación fallida en el turno: RAW con motivo validation_failed y aviso (9.3)", async () => {
    const sid = await createSession(true);
    const started = await Interpreter.start(
      { command: dfrotz as string, args: dfrotzSaveArgs(ADVENT, undefined, 1), cwd: saveDir },
      LIMITS,
    );
    const live: LiveGame = { interpreter: started.interpreter, story, saveVerb: "save", saveDir };
    try {
      await repos.glossary.insertIfAbsent({
        playSessionId: sid,
        uiLanguage: "es",
        source: "building",
        target: "edificio",
        category: "object",
        forms: [],
      });
      // Omite la traducción del término del glosario presente en la salida cruda.
      const styleTurn = async (r: string): Promise<StyleResult> => ({ text: r, mappings: [] });
      const zero = await startGame(
        { client: conn.client, repos, styling: styling(styleTurn) },
        sid,
        live,
        started.intro.output,
      );
      expect(zero).toMatchObject({
        ok: true,
        fallbackReason: "validation_failed",
        notices: [{ code: "raw_output", severity: "warning" }],
      });
      const turn = await conn.db.collection("turns").findOne({ playSessionId: sid, number: 0 });
      expect(turn?.["styledOutput"]).toBeUndefined();
      expect(turn?.["fallbackReason"]).toBe("validation_failed");
      expect(turn?.["rawOutput"]).toBe(started.intro.output);
    } finally {
      await started.interpreter.kill();
    }
  });

  it("con la estilización desactivada no se llama al proveedor (9.4)", async () => {
    const sid = await createSession(false);
    const styleTurn = vi.fn(async (): Promise<StyleResult> => ({ text: "x", mappings: [] }));
    const started = await Interpreter.start(
      { command: dfrotz as string, args: dfrotzSaveArgs(ADVENT, undefined, 1), cwd: saveDir },
      LIMITS,
    );
    const live: LiveGame = { interpreter: started.interpreter, story, saveVerb: "save", saveDir };
    try {
      const deps = { client: conn.client, repos, styling: styling(styleTurn) };
      expect(await startGame(deps, sid, live, started.intro.output)).toMatchObject({
        ok: true,
        styledOutput: null,
      });
      const one = await runTurn(deps, sid, "north", live);
      expect(one).toMatchObject({
        ok: true,
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      });
      expect(styleTurn).not.toHaveBeenCalled();
      const turn = await conn.db.collection("turns").findOne({ playSessionId: sid, number: 1 });
      expect(turn?.["styledOutput"]).toBeUndefined();
    } finally {
      await started.interpreter.kill();
    }
  });

  it("proveedor caído: el turno se persiste en crudo con aviso y fallback con motivo (9.3)", async () => {
    const sid = await createSession(true);
    const styleTurn = vi.fn(async (): Promise<StyleResult> => {
      throw new Error("HTTP 503");
    });
    const started = await Interpreter.start(
      { command: dfrotz as string, args: dfrotzSaveArgs(ADVENT, undefined, 1), cwd: saveDir },
      LIMITS,
    );
    const live: LiveGame = { interpreter: started.interpreter, story, saveVerb: "save", saveDir };
    try {
      const deps = { client: conn.client, repos, styling: styling(styleTurn) };
      await startGame(deps, sid, live, started.intro.output);
      const one = await runTurn(deps, sid, "north", live);
      expect(one).toMatchObject({
        ok: true,
        styledOutput: null,
        fallbackReason: "provider_unavailable",
        notices: [{ code: "raw_output", severity: "warning" }],
      });
      expect(styleTurn).toHaveBeenCalled();
      const turn = await conn.db.collection("turns").findOne({ playSessionId: sid, number: 1 });
      expect(turn?.["fallbackReason"]).toBe("provider_unavailable");
      expect(turn?.["rawOutput"]).toContain("deep valley to one side");
    } finally {
      await started.interpreter.kill();
    }
  });
}); /** Traduce el término del glosario y las direcciones (el validador exige que coincidan con uiLanguage). */
function toSpanishStyled(raw: string): string {
  const dirs: Record<string, string> = {
    northeast: "noreste",
    northwest: "noroeste",
    southeast: "sureste",
    southwest: "suroeste",
    north: "norte",
    south: "sur",
    east: "este",
    west: "oeste",
    up: "arriba",
    down: "abajo",
  };
  return raw
    .replace(/\bbuilding\b/g, "edificio")
    .replace(/\bthree\b/g, "tres")
    .replace(
      /\b(northeast|northwest|southeast|southwest|north|south|east|west|up|down)\b/g,
      (w) => dirs[w] ?? w,
    );
}
