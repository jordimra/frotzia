/**
 * Contratos del panel de administración (add-admin-panel): usuarios, sesiones activas y estado del
 * sistema. Todo bajo `/admin` y protegido con el rol de administrador; nunca se exponen secretos.
 */
import { z } from "zod";

/** Usuario en el panel: estado efectivo de administrador y su origen. */
export const adminUserSchema = z.object({
  id: z.string(),
  provider: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  /** true si es administrador por flag en BD o por la allowlist de configuración. */
  isAdmin: z.boolean(),
  /** true si la allowlist le concede admin: no se degrada por BD. */
  allowlisted: z.boolean(),
});

export type AdminUser = z.infer<typeof adminUserSchema>;

/**
 * Sesión activa en el panel. `id` es el tokenHash (unidireccional: no permite autenticarse). El
 * modelo de sesión no guarda dispositivo ni IP.
 */
export const adminSessionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  provider: z.string().nullable(),
  userName: z.string().nullable(),
  userEmail: z.string().nullable(),
  /** Caducidad serializada como ISO 8601. */
  expiresAt: z.string(),
});

export type AdminSession = z.infer<typeof adminSessionSchema>;

/** Estado del sistema (GET /admin/status): solo lectura, sin secretos. */
export const adminStatusSchema = z.object({
  users: z.number(),
  games: z.number(),
  playSessions: z.number(),
  turns: z.number(),
  saves: z.number(),
  version: z.string(),
  llmConfigured: z.boolean(),
});

export type AdminStatus = z.infer<typeof adminStatusSchema>;

/** Listado de usuarios del panel. */
export const usersListViewSchema = z.object({ users: z.array(adminUserSchema) });

export type UsersListView = z.infer<typeof usersListViewSchema>;

/** Listado de sesiones activas del panel. */
export const adminSessionsListViewSchema = z.object({
  sessions: z.array(adminSessionSchema),
});

export type AdminSessionsListView = z.infer<typeof adminSessionsListViewSchema>;

/** Resultado de revocar las sesiones de un usuario: número de sesiones revocadas. */
export const revokedResultSchema = z.object({ revoked: z.number() });

export type RevokedResult = z.infer<typeof revokedResultSchema>;
