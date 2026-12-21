import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AuthProvidersView, ErrorBody, MeView, UiLanguageResult } from "@frotzia/shared";
import {
  beginLogin,
  completeDevLogin,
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
import type { LoginMethod } from "../config.js";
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

/** Códigos de error del flujo de login que el cliente traduce (add-local-dev-onboarding, D4). */
export const AUTH_ERROR_CODES = ["invalid_state", "provider_error", "provider_disabled"] as const;
export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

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
      return reply
        .code(401)
        .send({ error: "unauthorized", message: "sesión no válida" } satisfies ErrorBody);
    }
    const user = await deps.repos.users.findById(session.userId);
    if (!user)
      return reply
        .code(401)
        .send({ error: "unauthorized", message: "sesión no válida" } satisfies ErrorBody);

    if (!SAFE_METHODS.has(req.method)) {
      const csrf = req.headers["x-csrf-token"];
      if (req.headers.origin !== deps.publicOrigin || csrf !== session.csrfToken) {
        return reply
          .code(403)
          .send({ error: "csrf", message: "petición rechazada" } satisfies ErrorBody);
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
    await reply
      .code(403)
      .send({ error: "forbidden", message: "requiere administrador" } satisfies ErrorBody);
  }
}

/** Recursos de otro usuario se tratan como inexistentes (404), nunca como 403. */
export function ownedBy(userId: string, ownerId: string | undefined): boolean {
  return ownerId !== undefined && ownerId === userId;
}

export interface AuthRouteDeps extends AuthDeps {
  readonly publicOrigin: string;
  /** Métodos activos. Por defecto, los proveedores con credenciales. */
  readonly loginMethods?: readonly LoginMethod[];
  /** Login de desarrollo (POST /auth/dev/login). Solo se registra si es true. */
  readonly devLogin?: boolean;
}

/** Redirige a la aplicación con el código de error del login; el cliente lo traduce y lo retira. */
function redirectWithAuthError(publicOrigin: string, code: AuthErrorCode, reply: FastifyReply) {
  return reply.redirect(`${publicOrigin}/?authError=${encodeURIComponent(code)}`);
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const secure = deps.publicOrigin.startsWith("https://");
  const auth = authenticate(deps);
  const methods: readonly LoginMethod[] =
    deps.loginMethods ?? (Object.keys(deps.providers) as ProviderName[]);

  // Métodos de inicio de sesión activos. Pública: sin secretos ni ids de cliente (add-local-dev-onboarding).
  app.get("/auth/providers", async () => ({ methods: [...methods] }) satisfies AuthProvidersView);

  app.get<{ Params: { provider: string } }>("/auth/:provider/login", async (req, reply) => {
    if (!isProviderName(req.params.provider)) {
      return reply
        .code(404)
        .send({ error: "unknown_provider", message: "proveedor no soportado" } satisfies ErrorBody);
    }
    const started = await beginLogin(deps, req.params.provider);
    if (!started) {
      return reply
        .code(404)
        .send({ error: "unknown_provider", message: "proveedor no soportado" } satisfies ErrorBody);
    }
    reply.header(
      "set-cookie",
      serializeCookie(OAUTH_COOKIE, started.state, { maxAgeSec: STATE_TTL_MS / 1000, secure }),
    );
    return reply.redirect(started.url);
  });

  app.get<{ Params: { provider: string }; Querystring: { code?: string; state?: string } }>(
    "/auth/:provider/callback",
    async (req, reply) => {
      if (!isProviderName(req.params.provider)) {
        return reply.code(404).send({
          error: "unknown_provider",
          message: "proveedor no soportado",
        } satisfies ErrorBody);
      }
      const { code, state } = req.query;
      if (!code || !state) {
        return redirectWithAuthError(deps.publicOrigin, "invalid_state", reply);
      }
      const cookieState = parseCookies(req.headers.cookie)[OAUTH_COOKIE];
      const result = await completeLogin(deps, req.params.provider as ProviderName, {
        code,
        state,
        cookieState,
        acceptLanguage: req.headers["accept-language"],
      });
      if (!result.ok) {
        return redirectWithAuthError(deps.publicOrigin, result.reason, reply);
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

  // Login de desarrollo: solo existe con DEV_LOGIN=true (nunca en producción, ver config).
  if (deps.devLogin === true) {
    app.post<{ Body: { name?: unknown } }>("/auth/dev/login", async (req, reply) => {
      // Sin sesión todavía: la protección CSRF se reduce a exigir el Origin propio.
      if (req.headers.origin !== deps.publicOrigin) {
        return reply
          .code(403)
          .send({ error: "csrf", message: "petición rechazada" } satisfies ErrorBody);
      }
      const name = req.body?.name;
      if (typeof name !== "string") {
        return reply
          .code(400)
          .send({ error: "invalid_name", message: "nombre no válido" } satisfies ErrorBody);
      }
      const result = await completeDevLogin(deps, {
        name,
        acceptLanguage: req.headers["accept-language"],
      });
      if (!result.ok) {
        return reply
          .code(400)
          .send({ error: "invalid_name", message: "nombre no válido" } satisfies ErrorBody);
      }
      reply.header(
        "set-cookie",
        serializeCookie(SESSION_COOKIE, result.session.token, {
          maxAgeSec: deps.ttlDays * DAY_SEC,
          secure,
        }),
      );
      return reply.code(204).send();
    });
  }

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
      avatarUrl: ctx.user.avatarUrl ?? null,
      uiLanguage: ctx.user.uiLanguage,
      isAdmin: ctx.isAdmin,
      csrfToken: ctx.csrfToken,
    } satisfies MeView;
  });

  // userId del cuerpo se ignora: solo cuenta el usuario de la sesión.
  app.patch<{ Body: { uiLanguage?: unknown } }>(
    "/me/language",
    { preHandler: auth },
    async (req, reply) => {
      const lang = req.body?.uiLanguage;
      if (!isSupportedLanguage(lang)) {
        return reply
          .code(400)
          .send({ error: "invalid_language", message: "idioma no soportado" } satisfies ErrorBody);
      }
      await deps.repos.users.setUiLanguage(req.auth!.userId, lang);
      return { uiLanguage: lang } satisfies UiLanguageResult;
    },
  );
}
