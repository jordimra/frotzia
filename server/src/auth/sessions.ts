import { createHash, randomBytes } from "node:crypto";
import type { Repositories } from "../store/repositories.js";

export const SESSION_COOKIE = "frotzia_session";
export const OAUTH_COOKIE = "frotzia_oauth";

const DAY_MS = 86_400_000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

export interface IssuedSession {
  /** Token en claro: solo viaja en la cookie. En BD se guarda su hash. */
  token: string;
  csrfToken: string;
  expiresAt: Date;
}

export async function issueSession(
  repos: Repositories,
  userId: string,
  ttlDays: number,
  now: Date = new Date(),
): Promise<IssuedSession> {
  const token = randomToken();
  const csrfToken = randomToken();
  const expiresAt = new Date(now.getTime() + ttlDays * DAY_MS);
  await repos.authSessions.insert({ tokenHash: hashToken(token), userId, csrfToken, expiresAt });
  return { token, csrfToken, expiresAt };
}

export interface ActiveSession {
  userId: string;
  csrfToken: string;
}

/**
 * Valida la cookie y renueva la caducidad (actividad). Devuelve null si no hay token, es
 * desconocido o está caducado (en cuyo caso se elimina).
 */
export async function resolveSession(
  repos: Repositories,
  token: string | undefined,
  ttlDays: number,
  now: Date = new Date(),
): Promise<ActiveSession | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const doc = await repos.authSessions.findByTokenHash(tokenHash);
  if (!doc) return null;
  if (doc.expiresAt.getTime() <= now.getTime()) {
    await repos.authSessions.deleteByTokenHash(tokenHash);
    return null;
  }
  await repos.authSessions.renew(tokenHash, new Date(now.getTime() + ttlDays * DAY_MS));
  return { userId: doc.userId, csrfToken: doc.csrfToken };
}

export async function revokeSession(repos: Repositories, token: string | undefined): Promise<void> {
  if (token) await repos.authSessions.deleteByTokenHash(hashToken(token));
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (key && !(key in out)) out[key] = part.slice(i + 1).trim();
  }
  return out;
}

export function serializeCookie(
  name: string,
  value: string,
  opts: { maxAgeSec: number; secure: boolean },
): string {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${opts.maxAgeSec}`,
  ];
  if (opts.secure) parts.push("Secure");
  return parts.join("; ");
}
