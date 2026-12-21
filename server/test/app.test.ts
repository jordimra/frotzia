import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance, FastifyServerOptions } from "fastify";
import { ProcessPool } from "../src/game/process-pool.js";
import { buildApp, type DevSession } from "../src/web/app.js";
import type { InterpreterLimits } from "../src/game/interpreter.js";

const here = dirname(fileURLToPath(import.meta.url));
const FAKE = join(here, "fixtures", "fake-interpreter.mjs");
const STORIES = join(here, "..", "..", "fixtures", "stories");
const CATALOG = [{ gameId: "advent", relativePath: "Advent.z5" }];

const LIMITS: InterpreterLimits = {
  turnTimeoutMs: 2000,
  turnQuiescenceMs: 200,
  maxOutputChars: 4000,
};

interface Ctx {
  app: FastifyInstance;
  pool: ProcessPool<DevSession>;
}
const open: Ctx[] = [];

function build(
  overrides: {
    nodeEnv?: "development" | "production";
    maxGlobal?: number;
    maxPerUser?: number;
    limits?: Partial<InterpreterLimits>;
    /** Logger para probar el trazado (add-structured-logging); por defecto desactivado. */
    logger?: FastifyServerOptions["logger"];
  } = {},
): Ctx {
  const pool = new ProcessPool<DevSession>({
    maxGlobal: overrides.maxGlobal ?? 10,
    maxPerUser: overrides.maxPerUser ?? 10,
    idleTimeoutMs: 60_000,
  });
  const app = buildApp({
    nodeEnv: overrides.nodeEnv ?? "development",
    storiesDir: STORIES,
    interpreterSpec: () => ({ command: process.execPath, args: [FAKE] }),
    catalog: CATALOG,
    limits: { ...LIMITS, ...overrides.limits },
    pool,
    userId: "dev",
    logger: overrides.logger,
  });
  const ctx = { app, pool };
  open.push(ctx);
  return ctx;
}

async function create(ctx: Ctx, gameId = "advent"): Promise<{ id: string; output: string }> {
  const res = await ctx.app.inject({ method: "POST", url: "/dev/sessions", payload: { gameId } });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: string; output: string };
}

function send(ctx: Ctx, id: string, input: string) {
  return ctx.app.inject({ method: "POST", url: `/dev/sessions/${id}/input`, payload: { input } });
}

afterEach(async () => {
  for (const { app, pool } of open.splice(0)) {
    await app.close();
    await pool.disposeAll();
  }
});

describe("GET /health", () => {
  it("responde en cualquier entorno", async () => {
    const ctx = build({ nodeEnv: "production" });
    const res = await ctx.app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok", version: "0.2.0" });
  });
});

describe("rutas /dev en desarrollo", () => {
  it("crea una sesión, devuelve la introducción y responde a la entrada", async () => {
    const ctx = build();
    const created = await create(ctx);
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.output).toContain("Bienvenido");

    const res = await send(ctx, created.id, "mirar");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ endReason: "prompt", truncated: false });
    expect((res.json() as { output: string }).output).toContain("Has dicho: mirar");
  });

  it("devuelve 404 para un juego inexistente", async () => {
    const ctx = build();
    const res = await ctx.app.inject({
      method: "POST",
      url: "/dev/sessions",
      payload: { gameId: "nope" },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: "unknown_game" });
  });

  it("devuelve 400 con entrada vacía o con salto de línea", async () => {
    const ctx = build();
    const { id } = await create(ctx);
    expect((await send(ctx, id, "")).statusCode).toBe(400);
    const multiline = await send(ctx, id, "uno\ndos");
    expect(multiline.statusCode).toBe(400);
    expect(multiline.json()).toMatchObject({ error: "invalid_input" });
  });

  it("devuelve 404 para una sesión desconocida", async () => {
    const ctx = build();
    const res = await send(ctx, "00000000-0000-4000-8000-000000000000", "mirar");
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: "not_found" });
  });

  it("devuelve 409 si llega una entrada mientras el turno anterior sigue en curso", async () => {
    const ctx = build();
    const { id } = await create(ctx);
    const pending = send(ctx, id, "hang");
    await new Promise((r) => setTimeout(r, 100));
    const busy = await send(ctx, id, "mirar");
    expect(busy.statusCode).toBe(409);
    expect(busy.json()).toMatchObject({ error: "busy" });
    const timedOut = await pending;
    expect(timedOut.statusCode).toBe(504);
  });

  it("devuelve 504 en timeout y elimina la sesión del pool", async () => {
    const ctx = build();
    const { id } = await create(ctx);
    const res = await send(ctx, id, "hang");
    expect(res.statusCode).toBe(504);
    expect(res.json()).toMatchObject({ error: "timeout" });
    expect(ctx.pool.size).toBe(0);
    expect((await send(ctx, id, "mirar")).statusCode).toBe(404);
  });

  it("devuelve 410 cuando el intérprete termina y elimina la sesión", async () => {
    const ctx = build();
    const { id } = await create(ctx);
    const res = await send(ctx, id, "crash");
    expect(res.statusCode).toBe(410);
    expect(res.json()).toMatchObject({ error: "session_ended" });
    expect(ctx.pool.size).toBe(0);
  });

  it("marca truncated cuando la salida supera el límite", async () => {
    const ctx = build({ limits: { maxOutputChars: 500 } });
    const { id } = await create(ctx);
    const res = await send(ctx, id, "big");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ truncated: true });
  });

  it("devuelve 503 cuando se alcanza el límite global de procesos", async () => {
    const ctx = build({ maxGlobal: 1, maxPerUser: 10 });
    const { id } = await create(ctx);
    // La única sesión está ocupada: no se puede expulsar y la nueva creación debe rechazarse.
    const pending = send(ctx, id, "hang");
    await new Promise((r) => setTimeout(r, 100));
    const res = await ctx.app.inject({
      method: "POST",
      url: "/dev/sessions",
      payload: { gameId: "advent" },
    });
    expect(res.statusCode).toBe(503);
    await pending;
    expect(res.json()).toMatchObject({ error: "global_limit" });
  });

  it("devuelve 429 cuando se alcanza el límite por usuario", async () => {
    const ctx = build({ maxGlobal: 10, maxPerUser: 1 });
    const { id } = await create(ctx);
    const pending = send(ctx, id, "hang");
    await new Promise((r) => setTimeout(r, 100));
    const res = await ctx.app.inject({
      method: "POST",
      url: "/dev/sessions",
      payload: { gameId: "advent" },
    });
    expect(res.statusCode).toBe(429);
    await pending;
    expect(res.json()).toMatchObject({ error: "user_limit" });
  });

  it("DELETE es idempotente: 204 también si la sesión ya no existe", async () => {
    const ctx = build();
    const { id } = await create(ctx);
    const del = await ctx.app.inject({ method: "DELETE", url: `/dev/sessions/${id}` });
    expect(del.statusCode).toBe(204);
    expect(ctx.pool.size).toBe(0);
    expect(
      (await ctx.app.inject({ method: "DELETE", url: `/dev/sessions/${id}` })).statusCode,
    ).toBe(204);
  });
});

describe("rutas /dev en producción", () => {
  it("no existen", async () => {
    const ctx = build({ nodeEnv: "production" });
    const res = await ctx.app.inject({
      method: "POST",
      url: "/dev/sessions",
      payload: { gameId: "advent" },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("observabilidad (add-structured-logging)", () => {
  /** Stream pino en memoria para capturar líneas de log. */
  function capture(lines: string[], level: string) {
    return { level, stream: { write: (line: string) => lines.push(line) } };
  }

  it("toda respuesta lleva X-Request-Id, también los 404", async () => {
    const ctx = build({ nodeEnv: "production" });
    const ok = await ctx.app.inject({ method: "GET", url: "/health" });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers["x-request-id"]).toBeTruthy();
    const missing = await ctx.app.inject({ method: "GET", url: "/no-existe" });
    expect(missing.statusCode).toBe(404);
    expect(missing.headers["x-request-id"]).toBeTruthy();
    expect(missing.headers["x-request-id"]).not.toBe(ok.headers["x-request-id"]);
  });

  it("todas las líneas de log de una petición comparten su X-Request-Id", async () => {
    const lines: string[] = [];
    const ctx = build({ logger: capture(lines, "info") });
    const res = await ctx.app.inject({ method: "GET", url: "/health" });
    const reqId = res.headers["x-request-id"];
    expect(reqId).toBeTruthy();
    const parsed = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    // Fastify registra la petición entrante y la completada: al menos dos líneas correlacionadas.
    expect(parsed.length).toBeGreaterThanOrEqual(2);
    for (const line of parsed) expect(line.reqId).toBe(reqId);
  });

  it("el nivel del logger filtra las líneas (LOG_LEVEL → config.logLevel)", async () => {
    const silent: string[] = [];
    const quiet = build({ logger: capture(silent, "silent") });
    await quiet.app.inject({ method: "GET", url: "/health" });
    expect(silent).toEqual([]);

    const loud: string[] = [];
    const verbose = build({ logger: capture(loud, "debug") });
    await verbose.app.inject({ method: "GET", url: "/health" });
    expect(loud.length).toBeGreaterThanOrEqual(2);
  });

  it("redacta las cabeceras de sesión y autenticación en los logs", async () => {
    const lines: string[] = [];
    // El serializador eco incluye cabeceras para verificar la redacción que aplica buildApp.
    const ctx = build({
      logger: {
        ...capture(lines, "info"),
        serializers: {
          req: (req: { headers: Record<string, unknown> }) => ({ headers: req.headers }),
        },
      },
    });
    const res = await ctx.app.inject({
      method: "GET",
      url: "/health",
      headers: { cookie: "frotzia_session=TOKEN-SECRETO", authorization: "Bearer TOKEN-SECRETO" },
    });
    expect(res.statusCode).toBe(200);
    const all = JSON.stringify(lines);
    expect(all).not.toContain("TOKEN-SECRETO");
    expect(all).toContain("[redacted]");
  });
});
