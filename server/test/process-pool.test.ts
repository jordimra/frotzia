import { describe, expect, it } from "vitest";
import {
  PoolBusyError,
  ProcessPool,
  SessionBusyError,
  SessionNotFoundError,
  type PooledResource,
} from "../src/game/process-pool.js";

class FakeProc implements PooledResource {
  disposed = 0;
  constructor(readonly id: string) {}
  async dispose(): Promise<void> {
    this.disposed++;
  }
}

function setup(limits: { maxGlobal?: number; maxPerUser?: number; idleTimeoutMs?: number } = {}) {
  let clock = 1000;
  const pool = new ProcessPool<FakeProc>(
    {
      maxGlobal: limits.maxGlobal ?? 3,
      maxPerUser: limits.maxPerUser ?? 2,
      idleTimeoutMs: limits.idleTimeoutMs ?? 500,
    },
    () => clock,
  );
  const procs = new Map<string, FakeProc>();
  const create = (id: string) => async () => {
    const p = new FakeProc(id);
    procs.set(id, p);
    return p;
  };
  const use = (sid: string, uid: string) => pool.run(sid, uid, create(sid), async (p) => p.id);
  const tick = (ms: number) => {
    clock += ms;
  };
  return { pool, procs, use, tick, create };
}

describe("ProcessPool", () => {
  it("reutiliza el proceso de una partida existente", async () => {
    const { pool, use, procs } = setup();
    await use("s1", "u1");
    await use("s1", "u1");
    expect(pool.size).toBe(1);
    expect(procs.size).toBe(1);
  });

  it("al superar el límite global termina el inactivo más antiguo", async () => {
    const { pool, use, procs, tick } = setup({ maxGlobal: 2, maxPerUser: 5 });
    await use("a", "u1");
    tick(10);
    await use("b", "u2");
    tick(10);
    await use("c", "u3");
    expect(pool.size).toBe(2);
    expect(procs.get("a")?.disposed).toBe(1);
    expect(procs.get("b")?.disposed).toBe(0);
  });

  it("con todos los procesos ocupados rechaza con global_limit", async () => {
    const { pool, procs } = setup({ maxGlobal: 1, maxPerUser: 5 });
    let release!: () => void;
    const hold = pool.run(
      "a",
      "u1",
      async () => new FakeProc("a"),
      () => new Promise<void>((r) => (release = r)),
    );
    await expect(
      pool.run(
        "b",
        "u2",
        async () => new FakeProc("b"),
        async () => 1,
      ),
    ).rejects.toMatchObject({
      code: "global_limit",
    });
    expect(procs.size).toBe(0);
    release();
    await hold;
  });

  it("al superar el límite por usuario termina solo su proceso inactivo más antiguo", async () => {
    const { pool, use, procs, tick } = setup({ maxGlobal: 10, maxPerUser: 2 });
    await use("x1", "u1");
    tick(5);
    await use("x2", "u1");
    await use("other", "u2");
    tick(5);
    await use("x3", "u1");
    expect(pool.countForUser("u1")).toBe(2);
    expect(procs.get("x1")?.disposed).toBe(1);
    expect(procs.get("x2")?.disposed).toBe(0);
    expect(procs.get("other")?.disposed).toBe(0);
  });

  it("con los procesos del usuario ocupados rechaza con user_limit", async () => {
    const { pool } = setup({ maxGlobal: 10, maxPerUser: 1 });
    let release!: () => void;
    const hold = pool.run(
      "a",
      "u1",
      async () => new FakeProc("a"),
      () => new Promise<void>((r) => (release = r)),
    );
    await expect(
      pool.run(
        "b",
        "u1",
        async () => new FakeProc("b"),
        async () => 1,
      ),
    ).rejects.toMatchObject({
      code: "user_limit",
    });
    release();
    await hold;
  });

  it("el barrido termina procesos inactivos por encima del límite y no los ocupados", async () => {
    const { pool, use, procs, tick } = setup({ idleTimeoutMs: 500 });
    await use("idle", "u1");
    await use("busy", "u1");
    let release!: () => void;
    const hold = pool.run(
      "busy",
      "u1",
      async () => new FakeProc("busy"),
      () => new Promise<void>((r) => (release = r)),
    );
    await new Promise((r) => setTimeout(r, 0)); // deja que run marque la partida como ocupada
    tick(600);
    expect(await pool.sweep()).toBe(1);
    expect(procs.get("idle")?.disposed).toBe(1);
    expect(procs.get("busy")?.disposed).toBe(0);
    release();
    await hold;
  });

  it("no admite dos operaciones a la vez sobre la misma partida", async () => {
    const { pool } = setup();
    let release!: () => void;
    const first = pool.run(
      "s",
      "u1",
      async () => new FakeProc("s"),
      () => new Promise<void>((r) => (release = r)),
    );
    await expect(
      pool.run(
        "s",
        "u1",
        async () => new FakeProc("s"),
        async () => 1,
      ),
    ).rejects.toBeInstanceOf(SessionBusyError);
    release();
    await first;
  });

  it("no revela partidas de otro usuario", async () => {
    const { pool, use } = setup();
    await use("s", "u1");
    await expect(
      pool.run(
        "s",
        "u2",
        async () => new FakeProc("s"),
        async () => 1,
      ),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it("si la creación falla no deja entradas en el pool", async () => {
    const { pool } = setup();
    await expect(
      pool.run(
        "s",
        "u1",
        async () => {
          throw new Error("spawn falló");
        },
        async () => 1,
      ),
    ).rejects.toThrow("spawn falló");
    expect(pool.size).toBe(0);
  });

  it("remove termina el proceso y lo elimina", async () => {
    const { pool, use, procs } = setup();
    await use("s", "u1");
    await pool.remove("s", "u1");
    expect(procs.get("s")?.disposed).toBe(1);
    expect(pool.size).toBe(0);
  });

  it("errores de capacidad son instancias de PoolBusyError", async () => {
    const { pool } = setup({ maxGlobal: 0 });
    await expect(
      pool.run(
        "s",
        "u1",
        async () => new FakeProc("s"),
        async () => 1,
      ),
    ).rejects.toBeInstanceOf(PoolBusyError);
  });

  it("disposeAll termina los procesos inactivos", async () => {
    const { pool, use, procs } = setup();
    await use("a", "u1");
    await use("b", "u2");
    await pool.disposeAll();
    expect(procs.get("a")?.disposed).toBe(1);
    expect(procs.get("b")?.disposed).toBe(1);
    expect(pool.size).toBe(0);
  });
});
