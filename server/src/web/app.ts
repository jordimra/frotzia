import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import { randomUUID } from "node:crypto";
import {
  Interpreter,
  InterpreterError,
  type InterpreterLimits,
  type InterpreterSpec,
  type TurnResult,
} from "../game/interpreter.js";
import {
  PoolBusyError,
  ProcessPool,
  SessionBusyError,
  SessionNotFoundError,
} from "../game/process-pool.js";
import { resolveDevStory, type DevCatalogEntry } from "../game/story-catalog.js";
import { VERSION } from "../version.js";

/** Partida de desarrollo: intérprete vivo más la introducción ya consumida. */
export interface DevSession {
  readonly interpreter: Interpreter;
  readonly intro: TurnResult;
  dispose(): Promise<void>;
}

export interface DevAppOptions {
  readonly nodeEnv: "development" | "production" | "test";
  readonly storiesDir: string;
  /** Cómo lanzar el intérprete para una historia concreta (dfrotz en producción, un falso en tests). */
  readonly interpreterSpec: (storyPath: string) => InterpreterSpec;
  readonly catalog: readonly DevCatalogEntry[];
  readonly limits: InterpreterLimits;
  readonly pool: ProcessPool<DevSession>;
  /** Propietario de las partidas de desarrollo (sin autenticación todavía). */
  readonly userId: string;
  /** Logger de la aplicación (Fastify/pino). Por defecto desactivado (add-structured-logging). */
  readonly logger?: FastifyServerOptions["logger"];
}

/** Rutas de redacción de pino para el serializado automático de peticiones (design D4). */
const REDACTED_HEADER_PATHS = ["req.headers.authorization", "req.headers.cookie"];

/** Extrae las rutas de un valor de `redact` de pino (string, array u objeto con `paths`). */
function redactPathsOf(redact: unknown): string[] {
  if (typeof redact === "string") return [redact];
  if (Array.isArray(redact)) return redact.filter((p): p is string => typeof p === "string");
  if (typeof redact === "object" && redact !== null && "paths" in redact)
    return redactPathsOf((redact as { paths: unknown }).paths);
  return [];
}

/**
 * Aplica la redacción de cabeceras sensibles al logger de objeto que pasa quien construye la app
 * (`false`/`"silent"` pasan sin cambios). Conserva cualquier `redact` previa del llamador.
 */
function withHeaderRedaction(
  logger: NonNullable<FastifyServerOptions["logger"]>,
): NonNullable<FastifyServerOptions["logger"]> {
  if (typeof logger !== "object" || logger === null) return logger;
  const paths = [...new Set([...redactPathsOf(logger.redact), ...REDACTED_HEADER_PATHS])];
  return { ...logger, redact: { paths, censor: "[redacted]" } };
}

interface ErrorBody {
  error: string;
  message: string;
}

const SESSION_PARAMS = {
  type: "object",
  properties: { id: { type: "string", format: "uuid" } },
  required: ["id"],
} as const;

/** Traduce errores de dominio a HTTP. Devuelve null si el error no es conocido. */
function toHttp(err: unknown): { status: number; body: ErrorBody } | null {
  if (err instanceof SessionBusyError)
    return { status: 409, body: { error: "busy", message: err.message } };
  if (err instanceof SessionNotFoundError)
    return { status: 404, body: { error: "not_found", message: err.message } };
  if (err instanceof PoolBusyError) {
    return err.code === "user_limit"
      ? { status: 429, body: { error: err.code, message: err.message } }
      : { status: 503, body: { error: err.code, message: err.message } };
  }
  if (err instanceof InterpreterError) {
    switch (err.code) {
      case "timeout":
        return { status: 504, body: { error: "timeout", message: err.message } };
      case "exited":
      case "closed":
        return { status: 410, body: { error: "session_ended", message: err.message } };
      case "invalid_input":
        return { status: 400, body: { error: "invalid_input", message: err.message } };
      default:
        return { status: 500, body: { error: err.code, message: err.message } };
    }
  }
  return null;
}

/** Errores que dejan la partida inservible: se elimina para que no quede en el pool. */
const FATAL_CODES = new Set(["timeout", "exited", "closed"]);

/**
 * Aplicación HTTP. /health existe siempre; las rutas /dev solo con NODE_ENV=development.
 * Ninguna respuesta incluye rutas del sistema de ficheros.
 */
export function buildApp(opts: DevAppOptions): FastifyInstance {
  const app = Fastify({ logger: withHeaderRedaction(opts.logger ?? false) });

  // Trazado de peticiones (observability): el id de la petición —el que ya lleva cada línea de
  // log de esa petición— se devuelve en X-Request-Id. Se fija en onRequest con raw.setHeader
  // porque onResponse llega tarde para cabeceras, y así se cubren también las respuestas SSE
  // hijackeadas y los 404 del notFound handler.
  app.addHook("onRequest", (req, reply, done) => {
    reply.raw.setHeader("X-Request-Id", req.id);
    done();
  });

  app.get("/health", async () => ({ status: "ok", version: VERSION }));

  if (opts.nodeEnv !== "development") return app;

  app.post<{ Body: { gameId: string } }>(
    "/dev/sessions",
    {
      schema: {
        body: {
          type: "object",
          properties: { gameId: { type: "string", minLength: 1, maxLength: 64 } },
          required: ["gameId"],
          additionalProperties: false,
        },
      },
    },
    async (req, reply) => {
      const story = await resolveDevStory(opts.storiesDir, opts.catalog, req.body.gameId);
      if (!story)
        return reply.code(404).send({ error: "unknown_game", message: "juego no encontrado" });

      const id = randomUUID();
      try {
        const intro = await opts.pool.run(
          id,
          opts.userId,
          async (): Promise<DevSession> => {
            const started = await Interpreter.start(
              opts.interpreterSpec(story.absolutePath),
              opts.limits,
            );
            return {
              interpreter: started.interpreter,
              intro: started.intro,
              dispose: () => started.interpreter.kill(),
            };
          },
          async (session) => session.intro,
        );
        return reply.code(201).send({ id, gameId: story.gameId, ...intro });
      } catch (err) {
        const mapped = toHttp(err);
        if (mapped) return reply.code(mapped.status).send(mapped.body);
        throw err;
      }
    },
  );

  app.post<{ Params: { id: string }; Body: { input: string } }>(
    "/dev/sessions/:id/input",
    {
      schema: {
        params: SESSION_PARAMS,
        body: {
          type: "object",
          properties: { input: { type: "string", minLength: 1, maxLength: 300 } },
          required: ["input"],
          additionalProperties: false,
        },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      try {
        const result = await opts.pool.run(
          id,
          opts.userId,
          async (): Promise<DevSession> => {
            throw new SessionNotFoundError();
          },
          (session) => session.interpreter.send(req.body.input),
        );
        return reply.send(result);
      } catch (err) {
        if (err instanceof InterpreterError && FATAL_CODES.has(err.code)) {
          await opts.pool.remove(id, opts.userId).catch(() => undefined);
        }
        const mapped = toHttp(err);
        if (mapped) return reply.code(mapped.status).send(mapped.body);
        throw err;
      }
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/dev/sessions/:id",
    { schema: { params: SESSION_PARAMS } },
    async (req, reply) => {
      try {
        await opts.pool.remove(req.params.id, opts.userId);
        return reply.code(204).send();
      } catch (err) {
        const mapped = toHttp(err);
        if (mapped) return reply.code(mapped.status).send(mapped.body);
        throw err;
      }
    },
  );

  return app;
}
