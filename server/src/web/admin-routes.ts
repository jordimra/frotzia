/**
 * Superficie de administración (add-admin-panel): gestión de usuarios, sesiones, partidas y
 * estado del sistema. Todo bajo `/admin` y protegido con `requireAdmin`. El modelo de
 * autorización de administración (flag en BD o allowlist `ADMIN_IDENTITIES`) no cambia.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type {
  AdminSession,
  AdminStatus,
  AdminUser,
  AdminSessionsListView,
  ErrorBody,
  RevokedResult,
  UsersListView,
} from "@frotzia/shared";
import { isAdminUser, type AuthDeps } from "../auth/login.js";
import type { AdminIdentity } from "../config.js";
import type { UserDoc } from "../store/repositories.js";
import { VERSION } from "../version.js";
import { authenticate, requireAdmin } from "./auth-routes.js";
import { parseOrReply } from "./reply-helpers.js";

export interface AdminRouteDeps {
  readonly auth: AuthDeps & { publicOrigin: string };
  /** Si el despliegue tiene LLM configurado (panel de estado; nunca se exponen secretos). */
  readonly llmConfigured: boolean;
}

/**
 * Si degradar `targetId` dejaría a la instalación sin administradores efectivos. En el flujo
 * secuencial es inalcanzable (quien llama siempre es administrador efectivo y no puede
 * degradarse a sí mismo: guard `self_demotion`), así que protege frente a degradaciones
 * concurrentes; se prueba como función pura.
 */
export function leavesNoAdmins(
  users: readonly UserDoc[],
  targetId: string,
  admins: readonly AdminIdentity[],
): boolean {
  return !users.some((u) => u._id !== targetId && isAdminUser(u, admins));
}

const adminBody = z.object({ isAdmin: z.boolean() });

export function registerAdminRoutes(app: FastifyInstance, deps: AdminRouteDeps): void {
  const auth = authenticate(deps.auth);
  const repos = deps.auth.repos;
  const admins = deps.auth.admins;

  const allowlisted = (provider: string, externalId: string): boolean =>
    admins.some((a) => a.provider === provider && a.externalId === externalId);

  /** Vista pública de un usuario para el panel: sin secretos ni tokens de sesión. */
  const userView = (u: UserDoc): AdminUser => ({
    id: u._id,
    provider: u.provider,
    name: u.name ?? null,
    email: u.email ?? null,
    isAdmin: isAdminUser(u, admins),
    allowlisted: allowlisted(u.provider, u.externalId),
  });

  // Listado de usuarios con su estado de administrador efectivo.
  app.get("/admin/users", { preHandler: [auth, requireAdmin] }, async () => {
    const users = await repos.users.list();
    return { users: users.map(userView) } satisfies UsersListView;
  });

  // Promoción y degradación con salvaguardas (D3): sin auto-degradación, sin tocar la
  // allowlist por BD y sin dejar la instalación sin administradores.
  app.patch<{ Params: { id: string } }>(
    "/admin/users/:id/admin",
    { preHandler: [auth, requireAdmin] },
    async (req, reply) => {
      const body = parseOrReply(adminBody, req.body, reply, {
        code: "invalid_request",
        message: "petición no válida",
      });
      if (!body.ok) return reply;
      const target = await repos.users.findById(req.params.id);
      if (!target) {
        return reply
          .code(404)
          .send({ error: "not_found", message: "usuario no encontrado" } satisfies ErrorBody);
      }
      if (!body.data.isAdmin) {
        if (target._id === req.auth!.userId) {
          return reply.code(409).send({
            error: "self_demotion",
            message: "no puedes degradarte a ti mismo",
          } satisfies ErrorBody);
        }
        if (allowlisted(target.provider, target.externalId)) {
          return reply.code(409).send({
            error: "allowlisted_admin",
            message: "el usuario es administrador por la allowlist de configuración",
          } satisfies ErrorBody);
        }
        if (leavesNoAdmins(await repos.users.list(), target._id, admins)) {
          return reply.code(409).send({
            error: "last_admin",
            message: "la instalación quedaría sin administradores",
          } satisfies ErrorBody);
        }
      }
      await repos.users.setAdmin(target._id, body.data.isAdmin);
      return userView({ ...target, isAdmin: body.data.isAdmin });
    },
  );

  // Sesiones activas: el identificador es el tokenHash (unidireccional, no permite autenticarse).
  // El modelo de sesión no guarda dispositivo ni IP, así que solo se informa de usuario y caducidad.
  app.get("/admin/sessions", { preHandler: [auth, requireAdmin] }, async () => {
    const [sessions, users] = await Promise.all([repos.authSessions.list(), repos.users.list()]);
    const byId = new Map(users.map((u) => [u._id, u]));
    return {
      sessions: sessions.map((s) => {
        const u = byId.get(s.userId);
        return {
          id: s.tokenHash,
          userId: s.userId,
          provider: u?.provider ?? null,
          userName: u?.name ?? null,
          userEmail: u?.email ?? null,
          // La caducidad viaja serializada como ISO 8601 (idéntico al stringify histórico del Date).
          expiresAt: s.expiresAt.toISOString(),
        } satisfies AdminSession;
      }),
    } satisfies AdminSessionsListView;
  });

  app.delete<{ Params: { id: string } }>(
    "/admin/sessions/:id",
    { preHandler: [auth, requireAdmin] },
    async (req, reply) => {
      const session = await repos.authSessions.findByTokenHash(req.params.id);
      if (!session) {
        return reply.code(404).send({ error: "not_found", message: "sesión no encontrada" });
      }
      await repos.authSessions.deleteByTokenHash(session.tokenHash);
      return reply.code(204).send();
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/admin/users/:id/sessions",
    { preHandler: [auth, requireAdmin] },
    async (req, reply) => {
      const user = await repos.users.findById(req.params.id);
      if (!user) {
        return reply
          .code(404)
          .send({ error: "not_found", message: "usuario no encontrado" } satisfies ErrorBody);
      }
      return { revoked: await repos.authSessions.deleteByUser(user._id) } satisfies RevokedResult;
    },
  );

  // Estado del sistema (movido desde auth-routes.ts y ampliado, D6): solo lectura, sin secretos.
  app.get("/admin/status", { preHandler: [auth, requireAdmin] }, async () => {
    const [users, games, playSessions, turns, saves] = await Promise.all([
      repos.users.count(),
      repos.games.count(),
      repos.playSessions.count(),
      repos.turns.count(),
      repos.saves.count(),
    ]);
    return {
      users,
      games,
      playSessions,
      turns,
      saves,
      version: VERSION,
      llmConfigured: deps.llmConfigured,
    } satisfies AdminStatus;
  });
}
