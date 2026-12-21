/**
 * Ayudas de autenticación para las suites de integración: proveedor OAuth simulado, extracción de
 * cookies de sesión, usuarios con sesión real creada por el repositorio y cabeceras para peticiones
 * que modifican estado.
 */
import {
  ProviderError,
  type ExternalProfile,
  type OAuthProviderPort,
  type ProviderName,
} from "../../src/auth/oauth.js";
import { issueSession, SESSION_COOKIE } from "../../src/auth/sessions.js";
import type { Repositories } from "../../src/store/repositories.js";
import { ORIGIN } from "./constants.js";

/** Proveedor simulado: el "código" identifica el perfil que devuelve. */
export function fakeProvider(
  name: ProviderName,
  profiles: Map<string, ExternalProfile>,
  verifiers: string[],
): OAuthProviderPort {
  return {
    name,
    authorizationUrl: (state) => `https://fake.example/${name}?state=${encodeURIComponent(state)}`,
    async fetchProfile(code, codeVerifier) {
      verifiers.push(codeVerifier);
      const profile = profiles.get(`${name}:${code}`);
      if (!profile) throw new ProviderError("código rechazado");
      return profile;
    },
  };
}

/** Extrae el valor de una cookie por nombre de una cabecera Set-Cookie. */
export function cookieValue(
  setCookie: string | string[] | undefined,
  name: string,
): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = list.find((c) => c.startsWith(`${name}=`));
  return found?.slice(name.length + 1).split(";")[0];
}

/** Usuario con sesión real (cookie + csrf) creado por el repositorio. */
export async function userWithSession(
  repos: Repositories,
  externalId: string,
): Promise<{ id: string; cookie: string; csrf: string }> {
  const user = await repos.users.upsertByIdentity("google", externalId, { uiLanguage: "es" });
  const s = await issueSession(repos, user._id, 30);
  return { id: user._id, cookie: `${SESSION_COOKIE}=${s.token}`, csrf: s.csrfToken };
}

/** Usuario administrador con sesión real (creado por el repositorio y marcado como admin). */
export async function adminWithSession(
  repos: Repositories,
  externalId: string,
): Promise<{ id: string; cookie: string; csrf: string }> {
  const u = await userWithSession(repos, externalId);
  await repos.users.setAdmin(u.id, true);
  return u;
}

/**
 * Cabeceras de una petición que modifica estado: Origin y X-CSRF-Token como el hook de
 * autenticación. `csrfToken` ausente simula la petición sin token (la rechaza el hook).
 */
export function authHeaders(
  cookie: string,
  opts: { readonly origin?: string; readonly csrfToken?: string } = {},
): Record<string, string> {
  return {
    cookie,
    origin: opts.origin ?? ORIGIN,
    ...(opts.csrfToken !== undefined ? { "x-csrf-token": opts.csrfToken } : {}),
  };
}
