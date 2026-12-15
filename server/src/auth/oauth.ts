import { GitHub, Google, generateCodeVerifier, generateState } from "arctic";
import type { AppConfig } from "../config.js";

export { generateCodeVerifier, generateState };

export type ProviderName = "google" | "github";

export function isProviderName(name: string): name is ProviderName {
  return name === "google" || name === "github";
}

export interface ExternalProfile {
  /** Id estable del proveedor (sub en Google, id numérico en GitHub). */
  externalId: string;
  name?: string;
  email?: string;
}

export class ProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Puerto de un proveedor OAuth. Los tests lo sustituyen por uno simulado. */
export interface OAuthProviderPort {
  readonly name: ProviderName;
  /** URL de autorización del proveedor para este state y verificador PKCE. */
  authorizationUrl(state: string, codeVerifier: string): string;
  /** Intercambia el código y devuelve el perfil. Lanza ProviderError si el proveedor falla. */
  fetchProfile(code: string, codeVerifier: string): Promise<ExternalProfile>;
}

async function getJson(url: string, headers: Record<string, string>): Promise<unknown> {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new ProviderError(`perfil no disponible (${res.status})`);
  return res.json();
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Google (OpenID Connect) con PKCE nativo de arctic. El perfil se lee de userinfo.
 */
export function createGoogleProvider(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
): OAuthProviderPort {
  const client = new Google(clientId, clientSecret, redirectUri);
  return {
    name: "google",
    authorizationUrl(state, codeVerifier) {
      return client
        .createAuthorizationURL(state, codeVerifier, ["openid", "profile", "email"])
        .toString();
    },
    async fetchProfile(code, codeVerifier) {
      const tokens = await client.validateAuthorizationCode(code, codeVerifier);
      const info = (await getJson("https://openidconnect.googleapis.com/v1/userinfo", {
        Authorization: `Bearer ${tokens.accessToken()}`,
      })) as Record<string, unknown>;
      const externalId = str(info["sub"]);
      if (!externalId) throw new ProviderError("userinfo sin sub");
      const profile: ExternalProfile = { externalId };
      const name = str(info["name"]);
      const email = str(info["email"]);
      if (name !== undefined) profile.name = name;
      if (email !== undefined) profile.email = email;
      return profile;
    },
  };
}

/**
 * GitHub. arctic no implementa PKCE para GitHub: el verificador se genera y se guarda con el
 * state (de un solo uso), pero no viaja al proveedor. El state sigue siendo de un solo uso.
 */
export function createGitHubProvider(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
): OAuthProviderPort {
  const client = new GitHub(clientId, clientSecret, redirectUri);
  return {
    name: "github",
    authorizationUrl(state) {
      return client.createAuthorizationURL(state, ["read:user", "user:email"]).toString();
    },
    async fetchProfile(code) {
      const tokens = await client.validateAuthorizationCode(code);
      const info = (await getJson("https://api.github.com/user", {
        Authorization: `Bearer ${tokens.accessToken()}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "frotzia",
      })) as Record<string, unknown>;
      const id = info["id"];
      if (typeof id !== "number" && typeof id !== "string")
        throw new ProviderError("perfil sin id");
      const profile: ExternalProfile = { externalId: String(id) };
      const name = str(info["name"]);
      const email = str(info["email"]);
      if (name !== undefined) profile.name = name;
      if (email !== undefined) profile.email = email;
      return profile;
    },
  };
}

/**
 * Proveedor simulado para E2E. El "código" es `e2e:<externalId>`; la autorización la resuelve
 * el propio servidor en /e2e/oauth/authorize. Solo se crea con E2E_FAKE_PROVIDERS=true.
 */
export function createFakeProvider(name: ProviderName, publicOrigin: string): OAuthProviderPort {
  return {
    name,
    authorizationUrl(state) {
      return `${publicOrigin}/e2e/oauth/authorize?provider=${name}&state=${encodeURIComponent(state)}`;
    },
    async fetchProfile(code) {
      if (!code.startsWith("e2e:") || code.length <= 4)
        throw new ProviderError("código simulado inválido");
      return { externalId: code.slice(4), name: "E2E", email: "e2e@example.invalid" };
    },
  };
}

/** Solo devuelve los proveedores activos: un proveedor sin credenciales no existe para el login. */
export function createOAuthProviders(
  config: AppConfig,
): Partial<Record<ProviderName, OAuthProviderPort>> {
  if (config.e2eFakeProviders) {
    return {
      ...(config.oauth.google ? { google: createFakeProvider("google", config.publicOrigin) } : {}),
      ...(config.oauth.github ? { github: createFakeProvider("github", config.publicOrigin) } : {}),
    };
  }
  const redirect = (name: ProviderName) => `${config.publicOrigin}/auth/${name}/callback`;
  const providers: Partial<Record<ProviderName, OAuthProviderPort>> = {};
  if (config.oauth.google) {
    providers.google = createGoogleProvider(
      config.oauth.google.clientId,
      config.oauth.google.clientSecret,
      redirect("google"),
    );
  }
  if (config.oauth.github) {
    providers.github = createGitHubProvider(
      config.oauth.github.clientId,
      config.oauth.github.clientSecret,
      redirect("github"),
    );
  }
  return providers;
}
