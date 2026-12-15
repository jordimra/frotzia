import { describe, expect, it } from "vitest";
import { ProcessPool, SessionBusyError } from "../src/game/process-pool.js";

interface FakeResource {
  dispose(): Promise<void>;
}

describe("lock por partida (5.2)", () => {
  it("una segunda operación concurrente sobre la misma partida recibe SessionBusyError sin efectos", async () => {
    const pool = new ProcessPool<FakeResource>({
      maxGlobal: 5,
      maxPerUser: 5,
      idleTimeoutMs: 60_000,
    });
    const create = async (): Promise<FakeResource> => ({ dispose: async () => undefined });
    let effects = 0;

    const first = pool.run("s1", "u1", create, async () => {
      effects++;
      await new Promise((r) => setTimeout(r, 100));
      return "ok";
    });
    await expect(
      pool.run("s1", "u1", create, async () => {
        effects++;
        return "no debería ejecutarse";
      }),
    ).rejects.toBeInstanceOf(SessionBusyError);

    await expect(first).resolves.toBe("ok");
    expect(effects).toBe(1);
  });
});
