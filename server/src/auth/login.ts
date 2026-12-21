import type { AdminIdentity } from "../config.js";
import type { Repositories, UserDoc } from "../store/repositories.js";
import { languageFromAcceptLanguage } from "./languages.js";
import {
  generateCodeVerifier,
  generateState,
  type ExternalProfile,
  type OAuthProviderPort,
  type ProviderName,
  ProviderError,
} from "./oauth.js";
import { issueSession, type IssuedSession } from "./sessions.js";

export const STATE_TTL_MS = 10 * 60_000;

/** Nombre del login de desarrollo: se normaliza a minúsculas y solo admite estos caracteres. */
const DEV_NAME = /^[a-z0-9_-]{1,32}$/;

export interface AuthDeps {
  readonly repos: Repositories;
  /** Solo los proveedores activos (con credenciales). Un proveedor ausente no admite login. */
  readonly providers: Partial<Record<ProviderName, OAuthProviderPort>>;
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

/**
 * Inicia el flujo: guarda state + verificador (de un solo uso) y devuelve la URL del proveedor.
 * Devuelve null si el proveedor no está activo; en ese caso no se guarda nada.
 */
export async function beginLogin(
  deps: AuthDeps,
  provider: ProviderName,
): Promise<{ url: string; state: string } | null> {
  const port = deps.providers[provider];
  if (!port) return null;
  const now = deps.now?.() ?? new Date();
  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  await deps.repos.oauthStates.insert({
    state,
    codeVerifier,
    provider,
    expiresAt: new Date(now.getTime() + STATE_TTL_MS),
  });
  return { url: port.authorizationUrl(state, codeVerifier), state };
}

export type LoginResult =
  | { ok: true; userId: string; session: IssuedSession }
  | { ok: false; reason: "invalid_state" | "provider_error" | "provider_disabled" };

/**
 * Crea o actualiza el usuario por (proveedor, id externo), concede el primer administrador si
 * corresponde y emite la sesión. Lo comparten el login OAuth y el de desarrollo.
 */
async function establishSession(
  deps: AuthDeps,
  identity: { provider: string; externalId: string; profile: Partial<ExternalProfile> },
  acceptLanguage: string | undefined,
  now: Date,
): Promise<{ userId: string; session: IssuedSession }> {
  const { provider, externalId, profile } = identity;
  const existed = await deps.repos.users.findByIdentity(provider, externalId);
  const usersBefore = existed ? 1 : await deps.repos.users.count();
  const user = await deps.repos.users.upsertByIdentity(provider, externalId, {
    ...(profile.name !== undefined ? { name: profile.name } : {}),
    ...(profile.email !== undefined ? { email: profile.email } : {}),
    ...(profile.avatarUrl !== undefined ? { avatarUrl: profile.avatarUrl } : {}),
    uiLanguage: languageFromAcceptLanguage(acceptLanguage),
  });

  // Primer administrador (7.6): solo el reclamo atómico del documento `bootstrap` concede el
  // rol. Si dos altas simultáneas sobre BD vacía llegan aquí, una sola inserción prospera.
  if (!existed && usersBefore === 0) {
    if (await deps.repos.settings.claimBootstrap(user._id)) {
      await deps.repos.users.setAdmin(user._id, true);
    }
  }

  const session = await issueSession(deps.repos, user._id, deps.ttlDays, now);
  return { userId: user._id, session };
}

/**
 * Completa el login OAuth. El state debe coincidir con la cookie del navegador que lo inició y
 * con uno vigente y no consumido del mismo proveedor. Solo tras validar se crean usuario y sesión.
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
  const port = deps.providers[provider];
  if (!port) return { ok: false, reason: "provider_disabled" };
  const now = deps.now?.() ?? new Date();
  if (params.cookieState === undefined || params.cookieState !== params.state) {
    return { ok: false, reason: "invalid_state" };
  }
  const stored = await deps.repos.oauthStates.consume(params.state);
  if (!stored || stored.provider !== provider || stored.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, reason: "invalid_state" };
  }

  let profile: ExternalProfile;
  try {
    profile = await port.fetchProfile(params.code, stored.codeVerifier);
  } catch (err) {
    if (err instanceof ProviderError) return { ok: false, reason: "provider_error" };
    throw err;
  }

  const established = await establishSession(
    deps,
    { provider, externalId: profile.externalId, profile },
    params.acceptLanguage,
    now,
  );
  return { ok: true, ...established };
}

export type DevLoginResult =
  { ok: true; userId: string; session: IssuedSession } | { ok: false; reason: "invalid_name" };

/**
 * Login de desarrollo (add-local-dev-onboarding): identidad (`dev`, nombre normalizado). No hay
 * proveedor externo ni state; la comprobación de la ruta (activa solo en desarrollo) es del llamador.
 */
export async function completeDevLogin(
  deps: AuthDeps,
  params: { name: string; acceptLanguage: string | undefined },
): Promise<DevLoginResult> {
  const name = params.name.trim().toLowerCase();
  if (!DEV_NAME.test(name)) return { ok: false, reason: "invalid_name" };
  const now = deps.now?.() ?? new Date();
  const established = await establishSession(
    deps,
    { provider: "dev", externalId: name, profile: { name } },
    params.acceptLanguage,
    now,
  );
  return { ok: true, ...established };
}
