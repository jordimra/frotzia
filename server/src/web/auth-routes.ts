import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  beginLogin,
  completeLogin,
  isAdminUser,
  type AuthDeps,
  STATE_TTL_MS,
} from "../auth/login.js";
import { isProviderName, type ProviderName } from "../auth/oauth.js";
import { isSupportedLanguage } from "../auth/languages.js";
import {
  OAUTH_COOKIE,
  SESSION_COOKIE,
  parseCookies,
  resolveSession,
  revokeSession,
  serializeCookie,
} from "../auth/sessions.js";
import type { UserDoc } from "../store/repositories.js";

export interface AuthContext {
  readonly userId: string;
  readonly user: UserDoc;
  readonly csrfToken: string;
  readonly isAdmin: boolean;
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const DAY_SEC = 86_400;

/**
 * Hook de autenticación. Deriva el usuario solo de la cookie de sesión (nunca de cuerpo, query
 * o cabeceras del cliente). En métodos que modifican estado exige Origin igual al público y la
 * cabecera X-CSRF-Token igual al token de la sesión.
 */
export function authenticate(deps: AuthDeps & { publicOrigin: string }) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const session = await resolveSession(deps.repos, token, deps.ttlDays, deps.now?.());
    if (!session) {
      return reply.code(401).send({ error: "unauthorized", message: "sesión no válida" });
    }
    const user = await deps.repos.users.findById(session.userId);
    if (!user) return reply.code(401).send({ error: "unauthorized", message: "sesión no válida" });

    if (!SAFE_METHODS.has(req.method)) {
      const csrf = req.headers["x-csrf-token"];
      if (req.headers.origin !== deps.publicOrigin || csrf !== session.csrfToken) {
        return reply.code(403).send({ error: "csrf", message: "petición rechazada" });
      }
    }
    req.auth = {
      userId: user._id,
      user,
      csrfToken: session.csrfToken,
      isAdmin: isAdminUser(user, deps.admins),
    };
    return undefined;
  };
}

/** Solo administradores (7.4). Debe ir después de `authenticate`. */
export async function requireAdmin(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!req.auth?.isAdmin) {
    await reply.code(403).send({ error: "forbidden", message: "requiere administrador" });
  }
}

/** Recursos de otro usuario se tratan como inexistentes (404), nunca como 403. */
export function ownedBy(userId: string, ownerId: string | undefined): boolean {
  return ownerId !== undefined && ownerId === userId;
}

export function registerAuthRoutes(
  app: FastifyInstance,
  deps: AuthDeps & { publicOrigin: string },
): void {
  const secure = deps.publicOrigin.startsWith("https://");
  const auth = authenticate(deps);

  app.get<{ Params: { provider: string } }>("/auth/:provider/login", async (req, reply) => {
    if (!isProviderName(req.params.provider)) {
      return reply.code(404).send({ error: "unknown_provider", message: "proveedor no soportado" });
    }
    const { url, state } = await beginLogin(deps, req.params.provider);
    reply.header(
      "set-cookie",
      serializeCookie(OAUTH_COOKIE, state, { maxAgeSec: STATE_TTL_MS / 1000, secure }),
    );
    return reply.redirect(url);
  });

  app.get<{ Params: { provider: string }; Querystring: { code?: string; state?: string } }>(
    "/auth/:provider/callback",
    async (req, reply) => {
      if (!isProviderName(req.params.provider)) {
        return reply
          .code(404)
          .send({ error: "unknown_provider", message: "proveedor no soportado" });
      }
      const { code, state } = req.query;
      if (!code || !state) {
        return reply.code(400).send({ error: "invalid_state", message: "callback incompleto" });
      }
      const cookieState = parseCookies(req.headers.cookie)[OAUTH_COOKIE];
      const result = await completeLogin(deps, req.params.provider as ProviderName, {
        code,
        state,
        cookieState,
        acceptLanguage: req.headers["accept-language"],
      });
      if (!result.ok) {
        if (result.reason === "provider_error") {
          return reply
            .code(502)
            .send({ error: "provider_error", message: "el proveedor no respondió" });
        }
        return reply.code(400).send({ error: "invalid_state", message: "state inválido" });
      }
      reply.header("set-cookie", [
        serializeCookie(SESSION_COOKIE, result.session.token, {
          maxAgeSec: deps.ttlDays * DAY_SEC,
          secure,
        }),
        serializeCookie(OAUTH_COOKIE, "", { maxAgeSec: 0, secure }),
      ]);
      return reply.redirect(deps.publicOrigin + "/");
    },
  );

  app.post("/auth/logout", { preHandler: auth }, async (req, reply) => {
    await revokeSession(deps.repos, parseCookies(req.headers.cookie)[SESSION_COOKIE]);
    reply.header("set-cookie", serializeCookie(SESSION_COOKIE, "", { maxAgeSec: 0, secure }));
    return reply.code(204).send();
  });

  app.get("/me", { preHandler: auth }, async (req) => {
    const ctx = req.auth as AuthContext;
    return {
      id: ctx.userId,
      provider: ctx.user.provider,
      name: ctx.user.name ?? null,
      email: ctx.user.email ?? null,
      uiLanguage: ctx.user.uiLanguage,
      isAdmin: ctx.isAdmin,
      csrfToken: ctx.csrfToken,
    };
  });

  // userId del cuerpo se ignora: solo cuenta el usuario de la sesión.
  app.patch<{ Body: { uiLanguage?: unknown } }>(
    "/me/language",
    { preHandler: auth },
    async (req, reply) => {
      const lang = req.body?.uiLanguage;
      if (!isSupportedLanguage(lang)) {
        return reply.code(400).send({ error: "invalid_language", message: "idioma no soportado" });
      }
      await deps.repos.users.setUiLanguage(req.auth!.userId, lang);
      return { uiLanguage: lang };
    },
  );

  app.get("/admin/status", { preHandler: [auth, requireAdmin] }, async () => ({
    users: await deps.repos.users.count(),
  }));
}
