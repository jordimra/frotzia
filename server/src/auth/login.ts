import type { AdminIdentity } from "../config.js";
import type { Repositories, UserDoc } from "../store/repositories.js";
import { languageFromAcceptLanguage } from "./languages.js";
import {
  generateCodeVerifier,
  generateState,
  type OAuthProviderPort,
  type ProviderName,
  ProviderError,
} from "./oauth.js";
import { issueSession, type IssuedSession } from "./sessions.js";

export const STATE_TTL_MS = 10 * 60_000;

export interface AuthDeps {
  readonly repos: Repositories;
  readonly providers: Record<ProviderName, OAuthProviderPort>;
  readonly admins: readonly AdminIdentity[];
  readonly ttlDays: number;
  readonly now?: () => Date;
}

/** Un usuario es administrador si está marcado en BD o figura en la allowlist por identidad. */
export function isAdminUser(user: UserDoc, admins: readonly AdminIdentity[]): boolean {
  return (
    user.isAdmin ||
    admins.some((a) => a.provider === user.provider && a.externalId === user.externalId)
  );
}

/** Inicia el flujo: guarda state + verificador (de un solo uso) y devuelve la URL del proveedor. */
export async function beginLogin(
  deps: AuthDeps,
  provider: ProviderName,
): Promise<{ url: string; state: string }> {
  const now = deps.now?.() ?? new Date();
  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  await deps.repos.oauthStates.insert({
    state,
    codeVerifier,
    provider,
    expiresAt: new Date(now.getTime() + STATE_TTL_MS),
  });
  return { url: deps.providers[provider].authorizationUrl(state, codeVerifier), state };
}

export type LoginResult =
  | { ok: true; userId: string; session: IssuedSession }
  | { ok: false; reason: "invalid_state" | "provider_error" };

/**
 * Completa el login. El state debe coincidir con la cookie del navegador que lo inició y con
 * uno vigente y no consumido del mismo proveedor. Solo tras validar se crean usuario y sesión.
 */
export async function completeLogin(
  deps: AuthDeps,
  provider: ProviderName,
  params: {
    code: string;
    state: string;
    cookieState: string | undefined;
    acceptLanguage: string | undefined;
  },
): Promise<LoginResult> {
  const now = deps.now?.() ?? new Date();
  if (params.cookieState === undefined || params.cookieState !== params.state) {
    return { ok: false, reason: "invalid_state" };
  }
  const stored = await deps.repos.oauthStates.consume(params.state);
  if (!stored || stored.provider !== provider || stored.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, reason: "invalid_state" };
  }

  let profile;
  try {
    profile = await deps.providers[provider].fetchProfile(params.code, stored.codeVerifier);
  } catch (err) {
    if (err instanceof ProviderError) return { ok: false, reason: "provider_error" };
    throw err;
  }

  const existed = await deps.repos.users.findByIdentity(provider, profile.externalId);
  const usersBefore = existed ? 1 : await deps.repos.users.count();
  const user = await deps.repos.users.upsertByIdentity(provider, profile.externalId, {
    ...(profile.name !== undefined ? { name: profile.name } : {}),
    ...(profile.email !== undefined ? { email: profile.email } : {}),
    uiLanguage: languageFromAcceptLanguage(params.acceptLanguage),
  });

  // Primer administrador (7.6): solo el reclamo atómico del documento `bootstrap` concede el
  // rol. Si dos altas simultáneas sobre BD vacía llegan aquí, una sola inserción prospera.
  if (!existed && usersBefore === 0) {
    if (await deps.repos.settings.claimBootstrap(user._id)) {
      await deps.repos.users.setAdmin(user._id, true);
    }
  }

  const session = await issueSession(deps.repos, user._id, deps.ttlDays, now);
  return { ok: true, userId: user._id, session };
}
