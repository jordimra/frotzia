import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  isSessionArchived,
  isSessionPinned,
  sessionNormalizationEnabled,
  sessionStatus,
  sessionTitle,
  VersionConflictError,
  type Repositories,
} from "../src/store/repositories.js";
import { runInTransaction } from "../src/store/transaction.js";
import { TEST_SETUP_TIMEOUT_MS } from "./support/constants.js";
import { cleanCollections, startTestStack, type TestStack } from "./support/test-stack.js";

describe("repositorios y transacciones (integración)", () => {
  let stack: TestStack;
  let repos: Repositories;

  beforeAll(async () => {
    stack = await startTestStack({ dbName: "frotzia_repos_test" });
    repos = stack.repos;
  }, TEST_SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    await cleanCollections(stack.db, [
      "users",
      "games",
      "playSessions",
      "turns",
      "saves",
      "authSessions",
      "oauthStates",
      "llmUsage",
      "userSettings",
    ]);
  });

  afterAll(async () => {
    await stack?.close();
  }, TEST_SETUP_TIMEOUT_MS);

  it("upsertByIdentity crea un usuario una sola vez por (proveedor, id externo)", async () => {
    const a = await repos.users.upsertByIdentity("github", "42", { name: "Ana", uiLanguage: "es" });
    const b = await repos.users.upsertByIdentity("github", "42", {
      name: "Ana B",
      uiLanguage: "en",
    });
    expect(String(b._id)).toBe(String(a._id));
    expect(b.name).toBe("Ana B");
    expect(b.isAdmin).toBe(false);
    expect(await stack.db.collection("users").countDocuments({})).toBe(1);
  });

  it("upsertByIdentity persista el avatarUrl y lo conserva si un upsert posterior no lo trae (add-user-avatar)", async () => {
    const url = "https://avatars.example/42";
    const a = await repos.users.upsertByIdentity("github", "42", {
      name: "Ana",
      avatarUrl: url,
      uiLanguage: "es",
    });
    expect(a.avatarUrl).toBe(url);
    // Un perfil sin avatar no pisa el guardado (misma semántica que name/email).
    const b = await repos.users.upsertByIdentity("github", "42", { uiLanguage: "en" });
    expect(b.avatarUrl).toBe(url);
    const c = await repos.users.upsertByIdentity("github", "42", {
      avatarUrl: "https://avatars.example/42-nuevo",
      uiLanguage: "en",
    });
    expect(c.avatarUrl).toBe("https://avatars.example/42-nuevo");
  });

  it("un abort de transacción no deja turno ni save parciales", async () => {
    const playSessionId = "ps-abort";
    await expect(
      runInTransaction(stack.client, async (session) => {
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
    await runInTransaction(stack.client, async (session) => {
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

  // Exportación e importación de saves (add-save-export-import).

  /** Partida con tres turnos (0 a 2), cada uno con su save de bytes distinguibles. */
  async function seedGameWithSaves(playSessionId: string, version = 0) {
    await repos.playSessions.create({
      _id: playSessionId,
      userId: "u-save-test",
      gameId: "advent",
      playerLanguage: "en",
      stylingEnabled: false,
      activeTurn: 2,
      version,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    });
    for (let n = 0; n <= 2; n++) {
      const saveId = await repos.saves.insert({
        playSessionId,
        turnNumber: n,
        data: new Uint8Array([n, n, n]),
        createdAt: new Date(),
      });
      await repos.turns.insert({
        playSessionId,
        number: n,
        input: n === 0 ? "" : `cmd${n}`,
        command: n === 0 ? "" : `cmd${n}`,
        rawOutput: `salida ${n}`,
        saveId,
        createdAt: new Date(),
      });
    }
  }

  it("findLatest devuelve el save de mayor número de turno", async () => {
    await seedGameWithSaves("ps-latest");
    const latest = await repos.saves.findLatest("ps-latest");
    expect(latest?.turnNumber).toBe(2);
    expect(Buffer.from(latest!.data.buffer.subarray(0, latest!.data.length()))).toEqual(
      Buffer.from([2, 2, 2]),
    );
    expect(await repos.saves.findLatest("ps-inexistente")).toBeNull();
  });

  it("replaceHistoryWithBase deja solo el turno 0 con el save base importado", async () => {
    await seedGameWithSaves("ps-replace");
    const imported = new Uint8Array([255, 254, 253]);
    await runInTransaction(stack.client, async (tx) => {
      await repos.saves.replaceHistoryWithBase("ps-replace", imported, 0, tx);
    });

    const turns = await repos.turns.listBySession("ps-replace");
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ number: 0, input: "", rawOutput: "" });
    expect(turns[0]?.saveId).toBeDefined();
    expect(await repos.saves.count()).toBe(1);
    const base = await repos.saves.findByTurn("ps-replace", 0);
    expect(base).not.toBeNull();
    expect(Buffer.from(base!.data.buffer.subarray(0, base!.data.length()))).toEqual(
      Buffer.from(imported),
    );
    const session = await repos.playSessions.findById("ps-replace");
    expect(session).toMatchObject({ activeTurn: 0, version: 1 });
  });

  it("replaceHistoryWithBase con versión en conflicto lanza y no cambia nada", async () => {
    await seedGameWithSaves("ps-conflict");
    await expect(
      runInTransaction(stack.client, async (tx) =>
        repos.saves.replaceHistoryWithBase("ps-conflict", new Uint8Array([1]), 7, tx),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);
    expect((await repos.turns.listBySession("ps-conflict")).map((t) => t.number)).toEqual([
      0, 1, 2,
    ]);
    expect(await repos.saves.count()).toBe(3);
    expect(await repos.playSessions.findById("ps-conflict")).toMatchObject({
      activeTurn: 2,
      version: 0,
    });
  });

  it("un abort de la transacción del replaceHistoryWithBase no deja cambios parciales", async () => {
    await seedGameWithSaves("ps-abort-replace");
    await expect(
      runInTransaction(stack.client, async (tx) => {
        await repos.saves.replaceHistoryWithBase("ps-abort-replace", new Uint8Array([1, 2]), 0, tx);
        throw new Error("fallo simulado tras el reemplazo");
      }),
    ).rejects.toThrow("fallo simulado");
    expect((await repos.turns.listBySession("ps-abort-replace")).map((t) => t.number)).toEqual([
      0, 1, 2,
    ]);
    expect(await repos.saves.count()).toBe(3);
  });

  it("listByUser pagina por limit/offset sobre el orden de actividad descendente", async () => {
    const userId = "u-paged";
    const base = Date.parse("2026-01-01T00:00:00.000Z");
    for (let n = 0; n < 4; n++) {
      await repos.playSessions.create({
        _id: `ps-paged-${n}`,
        userId,
        gameId: "advent",
        playerLanguage: "en",
        stylingEnabled: false,
        activeTurn: 0,
        version: 0,
        createdAt: new Date(base),
        // Actividad creciente con n: el orden descendente deja ps-paged-3 primero.
        lastActivityAt: new Date(base + n * 60_000),
      });
    }
    const ids = (list: Awaited<ReturnType<Repositories["playSessions"]["listByUser"]>>) =>
      list.map((s) => s._id);

    expect(ids(await repos.playSessions.listByUser(userId))).toEqual([
      "ps-paged-3",
      "ps-paged-2",
      "ps-paged-1",
      "ps-paged-0",
    ]);
    expect(ids(await repos.playSessions.listByUser(userId, { limit: 2 }))).toEqual([
      "ps-paged-3",
      "ps-paged-2",
    ]);
    expect(ids(await repos.playSessions.listByUser(userId, { limit: 2, offset: 2 }))).toEqual([
      "ps-paged-1",
      "ps-paged-0",
    ]);
    // Un offset más allá del final devuelve vacío, sin solaparse con la página anterior.
    expect(await repos.playSessions.listByUser(userId, { limit: 2, offset: 4 })).toEqual([]);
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

  describe("normalización conversacional de la partida (add-input-normalization)", () => {
    const now = new Date();
    const newSession = (id: string, normalizationEnabled?: boolean) => ({
      _id: id,
      userId: "u1",
      gameId: "advent",
      playerLanguage: "es",
      stylingEnabled: true,
      activeTurn: 0,
      version: 0,
      createdAt: now,
      lastActivityAt: now,
      ...(normalizationEnabled !== undefined ? { normalizationEnabled } : {}),
    });

    it("setNormalization escribe el ajuste y se lee de la partida", async () => {
      await repos.playSessions.create(newSession("ps-norm-1"));
      await repos.playSessions.setNormalization("ps-norm-1", false);
      expect(sessionNormalizationEnabled(await repos.playSessions.findById("ps-norm-1"))).toBe(
        false,
      );
      await repos.playSessions.setNormalization("ps-norm-1", true);
      expect(sessionNormalizationEnabled(await repos.playSessions.findById("ps-norm-1"))).toBe(
        true,
      );
    });

    it("los documentos heredados sin el campo se leen como activados", async () => {
      await repos.playSessions.create(newSession("ps-norm-2"));
      expect(sessionNormalizationEnabled(await repos.playSessions.findById("ps-norm-2"))).toBe(
        true,
      );
    });
  });

  describe("estado de preparación de la partida (fix-new-game-startup-and-header-title)", () => {
    const now = new Date();
    const newSession = (id: string, status?: "creating" | "ready" | "failed") => ({
      _id: id,
      userId: "u1",
      gameId: "advent",
      playerLanguage: "es",
      stylingEnabled: true,
      activeTurn: -1,
      version: 0,
      createdAt: now,
      lastActivityAt: now,
      ...(status !== undefined ? { status } : {}),
    });

    it("una partida creada en preparación se lee como creating y evoluciona a ready", async () => {
      await repos.playSessions.create(newSession("ps-st-1", "creating"));
      expect(sessionStatus(await repos.playSessions.findById("ps-st-1"))).toBe("creating");
      await repos.playSessions.setStatus("ps-st-1", "ready");
      const doc = await repos.playSessions.findById("ps-st-1");
      expect(sessionStatus(doc)).toBe("ready");
      expect(doc?.statusError).toBeUndefined();
    });

    it("setStatus failed guarda el código identificable del error", async () => {
      await repos.playSessions.create(newSession("ps-st-2", "creating"));
      await repos.playSessions.setStatus("ps-st-2", "failed", "intro_not_reached");
      const doc = await repos.playSessions.findById("ps-st-2");
      expect(sessionStatus(doc)).toBe("failed");
      expect(doc?.statusError).toBe("intro_not_reached");
    });

    it("un documento heredado sin campo status se lee como ready", async () => {
      await repos.playSessions.create(newSession("ps-st-3"));
      const doc = await repos.playSessions.findById("ps-st-3");
      expect(doc?.status).toBeUndefined();
      expect(sessionStatus(doc)).toBe("ready");
    });

    it("el barrido de arranque marca failed con creation_lost solo las partidas en creating", async () => {
      await repos.playSessions.create(newSession("ps-st-4", "creating"));
      await repos.playSessions.create(newSession("ps-st-5", "ready"));
      await repos.playSessions.create(newSession("ps-st-6"));
      expect(await repos.playSessions.failStuckCreating()).toBe(1);
      const stuck = await repos.playSessions.findById("ps-st-4");
      expect(sessionStatus(stuck)).toBe("failed");
      expect(stuck?.statusError).toBe("creation_lost");
      expect(sessionStatus(await repos.playSessions.findById("ps-st-5"))).toBe("ready");
      expect(sessionStatus(await repos.playSessions.findById("ps-st-6"))).toBe("ready");
    });
  });

  describe("partidas fijadas y título personalizado (redesign-main-layout)", () => {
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

    it("setPinned persiste el estado fijado y lo alterna", async () => {
      await repos.playSessions.create(newSession("ps-pin-1"));
      expect(isSessionPinned((await repos.playSessions.findById("ps-pin-1")) ?? {})).toBe(false);
      await repos.playSessions.setPinned("ps-pin-1", true);
      expect(isSessionPinned((await repos.playSessions.findById("ps-pin-1")) ?? {})).toBe(true);
      await repos.playSessions.setPinned("ps-pin-1", false);
      expect(isSessionPinned((await repos.playSessions.findById("ps-pin-1")) ?? {})).toBe(false);
    });

    it("un documento heredado sin el campo pinned se lee como no fijado", async () => {
      await repos.playSessions.create(newSession("ps-pin-2"));
      const doc = await repos.playSessions.findById("ps-pin-2");
      expect(doc?.pinned).toBeUndefined();
      expect(isSessionPinned(doc ?? {})).toBe(false);
    });

    it("setCustomTitle guarda el título y sessionTitle aplica el fallback", async () => {
      await repos.playSessions.create(newSession("ps-pin-3"));
      const doc = await repos.playSessions.findById("ps-pin-3");
      expect(sessionTitle(doc ?? {}, "Advent")).toBe("Advent");
      await repos.playSessions.setCustomTitle("ps-pin-3", "Mi aventura");
      const renamed = await repos.playSessions.findById("ps-pin-3");
      expect(renamed?.customTitle).toBe("Mi aventura");
      expect(sessionTitle(renamed ?? {}, "Advent")).toBe("Mi aventura");
    });
  });

  describe("partidas archivadas (add-session-archive)", () => {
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

    it("setArchived persiste el estado archivado y lo alterna", async () => {
      await repos.playSessions.create(newSession("ps-arc-1"));
      expect(isSessionArchived((await repos.playSessions.findById("ps-arc-1")) ?? {})).toBe(false);
      await repos.playSessions.setArchived("ps-arc-1", true);
      expect(isSessionArchived((await repos.playSessions.findById("ps-arc-1")) ?? {})).toBe(true);
      await repos.playSessions.setArchived("ps-arc-1", false);
      expect(isSessionArchived((await repos.playSessions.findById("ps-arc-1")) ?? {})).toBe(false);
    });

    it("un documento heredado sin el campo archived se lee como no archivado", async () => {
      await repos.playSessions.create(newSession("ps-arc-2"));
      const doc = await repos.playSessions.findById("ps-arc-2");
      expect(doc?.archived).toBeUndefined();
      expect(isSessionArchived(doc ?? {})).toBe(false);
    });
  });

  describe("userSettings (add-runtime-settings-dialog)", () => {
    it("sin documento guardado, get devuelve null", async () => {
      expect(await repos.userSettings.get("u-nadie")).toBeNull();
    });

    it("guarda y lee los tres grupos de overrides con updatedAt", async () => {
      await repos.userSettings.set("u1", {
        llm: { provider: "ollama", baseUrl: "http://127.0.0.1:11434", model: "gemma4:e2b" },
        thresholds: { inputTranslationConfidence: 0.9 },
        quotas: { requestsPerMinute: 30 },
      });
      const doc = await repos.userSettings.get("u1");
      expect(doc).not.toBeNull();
      expect(doc?._id).toBe("u1");
      expect(doc?.llm).toMatchObject({ provider: "ollama", model: "gemma4:e2b" });
      expect(doc?.thresholds).toEqual({ inputTranslationConfidence: 0.9 });
      expect(doc?.quotas).toEqual({ requestsPerMinute: 30 });
      expect(doc?.updatedAt).toBeInstanceOf(Date);
    });

    it("set reemplaza el documento: un campo ausente deja de ser override", async () => {
      await repos.userSettings.set("u1", { llm: { model: "a" }, quotas: { requestsPerMinute: 5 } });
      // El patch que elimina todos los campos de un grupo lo deja fuera del nuevo documento.
      await repos.userSettings.set("u1", { llm: { model: "b" } });
      const doc = await repos.userSettings.get("u1");
      expect(doc?.llm).toEqual({ model: "b" });
      expect(doc?.quotas).toBeUndefined();
      expect(await stack.db.collection("userSettings").countDocuments({ _id: "u1" })).toBe(1);
    });

    it("delete elimina el documento del usuario", async () => {
      await repos.userSettings.set("u1", { llm: { model: "a" } });
      await repos.userSettings.delete("u1");
      expect(await repos.userSettings.get("u1")).toBeNull();
      expect(await stack.db.collection("userSettings").countDocuments({})).toBe(0);
    });

    it("el aislamiento por usuario: cada _id ve solo sus propios overrides", async () => {
      await repos.userSettings.set("u1", { llm: { model: "modelo-de-u1" } });
      await repos.userSettings.set("u2", { thresholds: { gameLangConfidence: 0.5 } });
      const d1 = await repos.userSettings.get("u1");
      const d2 = await repos.userSettings.get("u2");
      expect(d1?.llm).toEqual({ model: "modelo-de-u1" });
      expect(d1?.thresholds).toBeUndefined();
      expect(d2?.llm).toBeUndefined();
      expect(d2?.thresholds).toEqual({ gameLangConfidence: 0.5 });
    });
  });

  describe("métodos de administración (add-admin-panel)", () => {
    const gameDoc = (id: string) => ({
      _id: id,
      storyPath: `stories/${id}.z5`,
      title: id,
      header: { version: 3, release: 1, serial: "S", checksum: 0 },
      gameLanguage: { code: null, confidence: 0, source: "auto" },
      status: "pending",
      saveVerb: "save",
    });

    it("users.list devuelve todos los usuarios con su estado de administrador", async () => {
      await repos.users.upsertByIdentity("github", "42", { name: "Ana", uiLanguage: "es" });
      const bob = await repos.users.upsertByIdentity("github", "43", {
        name: "Bob",
        uiLanguage: "en",
      });
      await repos.users.setAdmin(String(bob._id), true);
      const list = await repos.users.list();
      expect(list).toHaveLength(2);
      const ana = list.find((u) => u.externalId === "42");
      const b = list.find((u) => u.externalId === "43");
      expect(ana?.isAdmin).toBe(false);
      expect(b?.isAdmin).toBe(true);
    });

    it("count informa los totales de juegos, partidas, turnos y guardados", async () => {
      await repos.games.upsert(gameDoc("g1"));
      await repos.games.upsert(gameDoc("g2"));
      await repos.playSessions.create({
        _id: "ps-c1",
        userId: "u1",
        gameId: "g1",
        playerLanguage: "es",
        stylingEnabled: false,
        activeTurn: 0,
        version: 0,
        createdAt: new Date(),
        lastActivityAt: new Date(),
      });
      await repos.turns.insert({
        playSessionId: "ps-c1",
        number: 1,
        input: "n",
        command: "north",
        rawOutput: "ok",
        createdAt: new Date(),
      });
      await repos.saves.insert({
        playSessionId: "ps-c1",
        turnNumber: 1,
        data: new Uint8Array([1]),
        createdAt: new Date(),
      });
      expect(await repos.games.count()).toBe(2);
      expect(await repos.playSessions.count()).toBe(1);
      expect(await repos.turns.count()).toBe(1);
      expect(await repos.saves.count()).toBe(1);
      expect(await repos.users.count()).toBe(0);
    });

    it("authSessions.list filtra por usuario y ordena por caducidad creciente", async () => {
      const base = Date.now();
      await repos.authSessions.insert({
        tokenHash: "h2",
        userId: "u2",
        csrfToken: "c2",
        expiresAt: new Date(base + 20_000),
      });
      await repos.authSessions.insert({
        tokenHash: "h1",
        userId: "u1",
        csrfToken: "c1",
        expiresAt: new Date(base + 10_000),
      });
      await repos.authSessions.insert({
        tokenHash: "h3",
        userId: "u1",
        csrfToken: "c3",
        expiresAt: new Date(base + 30_000),
      });
      const all = await repos.authSessions.list();
      expect(all.map((s) => s.tokenHash)).toEqual(["h1", "h2", "h3"]);
      const u1 = await repos.authSessions.list("u1");
      expect(u1.map((s) => s.tokenHash)).toEqual(["h1", "h3"]);
    });

    it("deleteByUser elimina solo las sesiones del usuario indicado", async () => {
      await repos.authSessions.insert({
        tokenHash: "h1",
        userId: "u1",
        csrfToken: "c1",
        expiresAt: new Date(Date.now() + 10_000),
      });
      await repos.authSessions.insert({
        tokenHash: "h2",
        userId: "u1",
        csrfToken: "c2",
        expiresAt: new Date(Date.now() + 20_000),
      });
      await repos.authSessions.insert({
        tokenHash: "h3",
        userId: "u2",
        csrfToken: "c3",
        expiresAt: new Date(Date.now() + 30_000),
      });
      expect(await repos.authSessions.deleteByUser("u1")).toBe(2);
      expect((await repos.authSessions.list("u1")).length).toBe(0);
      expect((await repos.authSessions.list("u2")).map((s) => s.tokenHash)).toEqual(["h3"]);
    });
  });

  describe("deshabilitación de juegos (disable-games-from-admin)", () => {
    const gameDoc = {
      _id: "g1",
      storyPath: "stories/g1.z5",
      title: "g1",
      header: { version: 3, release: 1, serial: "S", checksum: 0 },
      gameLanguage: { code: null, confidence: 0, source: "auto" },
      status: "pending",
      saveVerb: "save",
    };

    it("setDisabled persiste el flag en el documento", async () => {
      await repos.games.upsert(gameDoc);
      expect((await repos.games.findById("g1"))?.disabled).toBeUndefined();
      await repos.games.setDisabled("g1", true);
      expect((await repos.games.findById("g1"))?.disabled).toBe(true);
      await repos.games.setDisabled("g1", false);
      expect((await repos.games.findById("g1"))?.disabled).toBe(false);
    });

    it("syncFromCatalog no pisa el flag de deshabilitado", async () => {
      await repos.games.upsert(gameDoc);
      await repos.games.setDisabled("g1", true);
      await repos.games.syncFromCatalog({
        _id: "g1",
        storyPath: "stories/g1.z5",
        title: "g1-renombrado",
        header: { version: 3, release: 1, serial: "S", checksum: 0 },
      });
      const doc = await repos.games.findById("g1");
      expect(doc?.disabled).toBe(true);
      expect(doc?.title).toBe("g1-renombrado");
    });
  });

  describe("búsqueda global de partidas (add-global-search)", () => {
    const now = new Date();
    const gameDoc = {
      _id: "advent",
      storyPath: "stories/advent.z5",
      title: "Advent",
      header: { version: 3, release: 1, serial: "S", checksum: 0 },
      gameLanguage: { code: "en", confidence: 1, source: "manual" },
      status: "confirmed",
      saveVerb: "save",
    };
    const newSession = (
      id: string,
      opts: { userId?: string; customTitle?: string; lastActivityAt?: Date } = {},
    ) => ({
      _id: id,
      userId: opts.userId ?? "u1",
      gameId: "advent",
      playerLanguage: "es",
      stylingEnabled: false,
      activeTurn: 0,
      version: 0,
      createdAt: now,
      lastActivityAt: opts.lastActivityAt ?? now,
      ...(opts.customTitle !== undefined ? { customTitle: opts.customTitle } : {}),
    });
    const turn = (playSessionId: string, number: number, input: string, rawOutput: string) => ({
      playSessionId,
      number,
      input,
      command: input,
      rawOutput,
      createdAt: now,
    });

    beforeEach(async () => {
      await repos.games.upsert(gameDoc);
    });

    it("coincide por el título personalizado y por el del juego", async () => {
      await repos.playSessions.create(newSession("ps-b-1", { customTitle: "Mi aventura" }));
      await repos.playSessions.create(newSession("ps-b-2"));
      const hits = await repos.playSessions.searchByUser("u1", "aventura");
      expect(hits.map((h) => h.session._id)).toEqual(["ps-b-1"]);
      const advent = await repos.playSessions.searchByUser("u1", "advent");
      expect(advent.map((h) => h.session._id)).toEqual(["ps-b-2"]);
      expect(advent[0]?.title).toBe("Advent");
      // Solo coincidió el título: no hay extracto de turno.
      expect(advent[0]?.excerpt).toBeUndefined();
    });

    it("coincide por la entrada de un turno sin distinguir mayúsculas", async () => {
      await repos.playSessions.create(newSession("ps-b-3"));
      await repos.turns.insert(turn("ps-b-3", 1, "look at the LAMP", "You see a lamp."));
      const hits = await repos.playSessions.searchByUser("u1", "LAMP");
      expect(hits.map((h) => h.session._id)).toEqual(["ps-b-3"]);
      expect(hits[0]?.excerpt).toContain("LAMP");
    });

    it("coincide por la salida cruda y el extracto sale del primer turno coincidente", async () => {
      await repos.playSessions.create(newSession("ps-b-4"));
      await repos.turns.insert(turn("ps-b-4", 1, "north", "You are in a cave."));
      await repos.turns.insert(turn("ps-b-4", 2, "south", "It is pitch black."));
      await repos.turns.insert(turn("ps-b-4", 3, "west", "A small cave here."));
      const hits = await repos.playSessions.searchByUser("u1", "cave");
      expect(hits).toHaveLength(1);
      expect(hits[0]?.excerpt).toContain("You are in a cave.");
    });

    it("el extracto se acota a ~120 caracteres y marca los extremos recortados", async () => {
      await repos.playSessions.create(newSession("ps-b-5"));
      const filler = "x ".repeat(200);
      await repos.turns.insert(turn("ps-b-5", 1, "go", `${filler}NEEDLE ${filler}`));
      const hits = await repos.playSessions.searchByUser("u1", "needle");
      expect(hits[0]?.excerpt?.length).toBeLessThanOrEqual(122);
      expect(hits[0]?.excerpt?.startsWith("…")).toBe(true);
      expect(hits[0]?.excerpt?.endsWith("…")).toBe(true);
      expect(hits[0]?.excerpt).toContain("NEEDLE");
    });

    it("escapa los metacarácteres de la consulta (coincidencia literal)", async () => {
      await repos.playSessions.create(newSession("ps-b-9"));
      await repos.turns.insert(turn("ps-b-9", 1, "a.b", "nada"));
      const hits = await repos.playSessions.searchByUser("u1", "a.b");
      expect(hits.map((h) => h.session._id)).toEqual(["ps-b-9"]);
      expect(await repos.playSessions.searchByUser("u1", "axb")).toHaveLength(0);
    });

    it("acota la búsqueda al usuario de la sesión", async () => {
      await repos.playSessions.create(
        newSession("ps-b-6", { userId: "u2", customTitle: "Secreta" }),
      );
      expect(await repos.playSessions.searchByUser("u1", "secreta")).toHaveLength(0);
      const hits = await repos.playSessions.searchByUser("u2", "secreta");
      expect(hits.map((h) => h.session._id)).toEqual(["ps-b-6"]);
    });

    it("ordena por actividad más reciente primero", async () => {
      await repos.playSessions.create(
        newSession("ps-b-8a", {
          customTitle: "orden viejo",
          lastActivityAt: new Date(now.getTime() - 1000),
        }),
      );
      await repos.playSessions.create(newSession("ps-b-8b", { customTitle: "orden nuevo" }));
      const hits = await repos.playSessions.searchByUser("u1", "orden");
      expect(hits.map((h) => h.session._id)).toEqual(["ps-b-8b", "ps-b-8a"]);
    });

    it("limita los resultados a 20 partidas", async () => {
      for (let i = 0; i < 25; i++) {
        await repos.playSessions.create(newSession(`ps-b-7-${i}`, { customTitle: `Match ${i}` }));
      }
      const hits = await repos.playSessions.searchByUser("u1", "match");
      expect(hits).toHaveLength(20);
    });
  });
});
