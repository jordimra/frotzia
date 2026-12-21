import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Repositories } from "../src/store/repositories.js";
import type { AdminIdentity, LoginMethod } from "../src/config.js";
import type { OAuthProviderPort, ProviderName } from "../src/auth/oauth.js";
import { createOAuthProviders } from "../src/auth/oauth.js";
import { registerAuthRoutes } from "../src/web/auth-routes.js";
import { ORIGIN, TEST_SETUP_TIMEOUT_MS } from "./support/constants.js";
import { cleanCollections, startTestStack, type TestStack } from "./support/test-stack.js";

function idleProvider(name: ProviderName): OAuthProviderPort {
  return {
    name,
    authorizationUrl: (state) => `https://fake.example/${name}?state=${encodeURIComponent(state)}`,
    fetchProfile: async () => {
      throw new Error("no debe llamarse en estas pruebas");
    },
  };
}

function sessionCookie(setCookie: string | string[] | undefined): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return list.find((c) => c.startsWith("frotzia_session="));
}

describe("login de desarrollo y métodos de inicio de sesión (integración)", () => {
  let stack: TestStack;
  let repos: Repositories;

  beforeAll(async () => {
    stack = await startTestStack({ dbName: "frotzia_devlogin_test" });
    repos = stack.repos;
  }, TEST_SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    await cleanCollections(stack.db, ["users", "authSessions", "oauthStates", "settings"]);
  });

  afterAll(async () => {
    await stack?.close();
  }, TEST_SETUP_TIMEOUT_MS);

  function buildApp(opts: {
    providers?: Partial<Record<ProviderName, OAuthProviderPort>>;
    loginMethods?: readonly LoginMethod[];
    devLogin?: boolean;
    admins?: AdminIdentity[];
  }): FastifyInstance {
    const app = Fastify({ logger: false });
    registerAuthRoutes(app, {
      repos,
      providers: opts.providers ?? {},
      admins: opts.admins ?? [],
      ttlDays: 30,
      publicOrigin: ORIGIN,
      ...(opts.loginMethods ? { loginMethods: opts.loginMethods } : {}),
      devLogin: opts.devLogin ?? false,
    });
    return app;
  }

  describe("GET /auth/providers", () => {
    it("devuelve exactamente los métodos activos, sin ids de cliente ni secretos", async () => {
      const app = buildApp({ loginMethods: ["github", "dev"] });
      const res = await app.inject({ method: "GET", url: "/auth/providers" });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ methods: ["github", "dev"] });
      expect(res.body).not.toMatch(/client|secret/i);
    });
  });

  describe("proveedor inactivo", () => {
    it("el login de un proveedor sin credenciales responde 404 sin guardar state", async () => {
      const app = buildApp({ providers: { github: idleProvider("github") } });
      const res = await app.inject({ method: "GET", url: "/auth/google/login" });
      expect(res.statusCode).toBe(404);
      expect(await stack.db.collection("oauthStates").countDocuments({})).toBe(0);
    });

    it("el proveedor activo sigue redirigiendo al proveedor", async () => {
      const app = buildApp({ providers: { github: idleProvider("github") } });
      const res = await app.inject({ method: "GET", url: "/auth/github/login" });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain("https://fake.example/github");
    });

    it("un callback de proveedor inactivo redirige con provider_disabled y no crea sesión", async () => {
      const app = buildApp({ providers: { github: idleProvider("github") } });
      const res = await app.inject({
        method: "GET",
        url: "/auth/google/callback?code=c&state=s",
      });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(`${ORIGIN}/?authError=provider_disabled`);
      expect(res.headers["set-cookie"]).toBeUndefined();
    });

    it("createOAuthProviders omite los proveedores sin credenciales", () => {
      const providers = createOAuthProviders({
        e2eFakeProviders: false,
        publicOrigin: ORIGIN,
        oauth: { github: { clientId: "h", clientSecret: "s" } },
      } as never);
      expect(providers.google).toBeUndefined();
      expect(providers.github?.name).toBe("github");
    });
  });

  describe("POST /auth/dev/login", () => {
    const post = (app: FastifyInstance, body: unknown, origin = ORIGIN) =>
      app.inject({
        method: "POST",
        url: "/auth/dev/login",
        headers: { origin, "content-type": "application/json" },
        payload: JSON.stringify(body),
      });

    it("no existe si el login de desarrollo está desactivado (404)", async () => {
      const app = buildApp({ devLogin: false });
      expect((await post(app, { name: "ana" })).statusCode).toBe(404);
      expect(await repos.users.count()).toBe(0);
    });

    it("con el login activo crea (dev, nombre) y establece una sesión", async () => {
      const app = buildApp({ devLogin: true });
      const res = await post(app, { name: "Ana" });
      expect(res.statusCode).toBe(204);
      expect(sessionCookie(res.headers["set-cookie"])).toContain("frotzia_session=");
      const user = await repos.users.findByIdentity("dev", "ana");
      expect(user?.provider).toBe("dev");
    });

    it("el login de desarrollo no aporta avatar: /me informa avatarUrl nulo (add-user-avatar)", async () => {
      const app = buildApp({ devLogin: true });
      const res = await post(app, { name: "Ana" });
      const cookie = sessionCookie(res.headers["set-cookie"]);
      expect(cookie).toBeTruthy();
      const me = await app.inject({ method: "GET", url: "/me", headers: { cookie: cookie! } });
      expect(me.statusCode).toBe(200);
      expect((me.json() as { avatarUrl: string | null }).avatarUrl).toBeNull();
    });

    it("reutiliza el usuario si se entra de nuevo con el mismo nombre", async () => {
      const app = buildApp({ devLogin: true });
      await post(app, { name: "ana" });
      await post(app, { name: "ANA" });
      expect(await repos.users.count()).toBe(1);
    });

    it("el primer usuario de desarrollo queda como administrador", async () => {
      const app = buildApp({ devLogin: true });
      await post(app, { name: "ana" });
      const user = await repos.users.findByIdentity("dev", "ana");
      expect(user?.isAdmin).toBe(true);
    });

    it("usuarios posteriores no son administradores", async () => {
      const app = buildApp({ devLogin: true });
      await post(app, { name: "ana" });
      await post(app, { name: "luis" });
      const luis = await repos.users.findByIdentity("dev", "luis");
      expect(luis?.isAdmin).toBe(false);
    });

    it("nombre vacío, de más de 32 caracteres o con caracteres no admitidos: 400 sin usuario", async () => {
      const app = buildApp({ devLogin: true });
      for (const name of ["", "   ", "a".repeat(33), "ana lopez", "ana/../x"]) {
        const res = await post(app, { name });
        expect(res.statusCode).toBe(400);
      }
      expect(await repos.users.count()).toBe(0);
    });

    it("sin nombre en el cuerpo: 400", async () => {
      const app = buildApp({ devLogin: true });
      expect((await post(app, {})).statusCode).toBe(400);
    });

    it("con Origin ajeno: 403 y sin sesión", async () => {
      const app = buildApp({ devLogin: true });
      const res = await post(app, { name: "ana" }, "https://evil.example");
      expect(res.statusCode).toBe(403);
      expect(res.headers["set-cookie"]).toBeUndefined();
    });

    it("la sesión de desarrollo permite llamar a /me", async () => {
      const app = buildApp({ devLogin: true });
      const login = await post(app, { name: "ana" });
      const cookie = sessionCookie(login.headers["set-cookie"])!.split(";")[0]!;
      const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ provider: "dev", isAdmin: true });
    });
  });
});
