import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { connectMongo, type MongoConnection } from "../src/store/mongo.js";
import { ensureIndexes } from "../src/store/indexes.js";
import { createRepositories, type Repositories } from "../src/store/repositories.js";
import type { AdminIdentity } from "../src/config.js";
import {
  ProviderError,
  type ExternalProfile,
  type OAuthProviderPort,
  type ProviderName,
} from "../src/auth/oauth.js";
import { OAUTH_COOKIE, SESSION_COOKIE } from "../src/auth/sessions.js";
import { VERSION } from "../src/version.js";
import { registerAuthRoutes } from "../src/web/auth-routes.js";
import { registerAdminRoutes } from "../src/web/admin-routes.js";

const SETUP_TIMEOUT_MS = 180_000;
const ORIGIN = "http://localhost:3000";

/** Proveedor simulado: el "código" identifica el perfil que devuelve. */
function fakeProvider(
  name: ProviderName,
  profiles: Map<string, ExternalProfile>,
  verifiers: string[],
) {
  const port: OAuthProviderPort = {
    name,
    authorizationUrl: (state) => `https://fake.example/${name}?state=${encodeURIComponent(state)}`,
    async fetchProfile(code, codeVerifier) {
      verifiers.push(codeVerifier);
      const profile = profiles.get(`${name}:${code}`);
      if (!profile) throw new ProviderError("código rechazado");
      return profile;
    },
  };
  return port;
}

function cookieValue(setCookie: string | string[] | undefined, name: string): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = list.find((c) => c.startsWith(`${name}=`));
  return found?.slice(name.length + 1).split(";")[0];
}

interface Session {
  cookie: string;
  csrf: string;
  id: string;
}

describe("rutas de administración (integración)", () => {
  let repl: MongoMemoryReplSet;
  let conn: MongoConnection;
  let repos: Repositories;
  let profiles: Map<string, ExternalProfile>;
  let verifiers: string[];

  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    conn = await connectMongo(repl.getUri("frotzia_admin_test"), "frotzia_admin_test");
    await ensureIndexes(conn.db);
    repos = createRepositories(conn.db);
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    profiles = new Map();
    verifiers = [];
    for (const name of [
      "users",
      "games",
      "playSessions",
      "turns",
      "saves",
      "authSessions",
      "oauthStates",
      "settings",
    ]) {
      await conn.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    await conn?.close();
    await repl?.stop();
  }, SETUP_TIMEOUT_MS);

  function buildApp(admins: AdminIdentity[] = []): FastifyInstance {
    const app = Fastify({ logger: false });
    const deps = {
      repos,
      providers: {
        google: fakeProvider("google", profiles, verifiers),
        github: fakeProvider("github", profiles, verifiers),
      },
      admins,
      ttlDays: 30,
      publicOrigin: ORIGIN,
    };
    registerAuthRoutes(app, deps);
    registerAdminRoutes(app, { auth: deps, llmConfigured: false });
    return app;
  }

  /** Inicia sesión con el flujo OAuth simulado y devuelve cookie, CSRF e id de usuario. */
  async function sessionOf(app: FastifyInstance, provider: string, code: string): Promise<Session> {
    const start = await app.inject({ method: "GET", url: `/auth/${provider}/login` });
    const state = new URL(start.headers.location as string).searchParams.get("state") ?? "";
    const oauthCookie = cookieValue(start.headers["set-cookie"], OAUTH_COOKIE) ?? "";
    const callback = await app.inject({
      method: "GET",
      url: `/auth/${provider}/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
      headers: { cookie: `${OAUTH_COOKIE}=${oauthCookie}` },
    });
    const token = cookieValue(callback.headers["set-cookie"], SESSION_COOKIE);
    const cookie = `${SESSION_COOKIE}=${token}`;
    const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
    return { cookie, csrf: me.json().csrfToken as string, id: me.json().id as string };
  }

  const ana = (id: string): ExternalProfile => ({ externalId: id, name: "Ana" });

  /** Petición que modifica estado: exige Origin y X-CSRF-Token como el hook de autenticación. */
  function mutate(
    app: FastifyInstance,
    method: "PATCH" | "DELETE",
    url: string,
    s: Session,
    body?: unknown,
  ) {
    return app.inject({
      method,
      url,
      headers: { cookie: s.cookie, origin: ORIGIN, "x-csrf-token": s.csrf },
      ...(body !== undefined ? { payload: body } : {}),
    });
  }

  describe("gestión de usuarios", () => {
    it("sin sesión recibe 401 y no administrador 403 en los endpoints de administración", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      const first = await sessionOf(app, "google", "a"); // primer usuario: admin por bootstrap
      const second = await sessionOf(app, "google", "b");
      for (const url of ["/admin/users", "/admin/sessions", "/admin/status"]) {
        expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
        expect(
          (await app.inject({ method: "GET", url, headers: { cookie: second.cookie } })).statusCode,
        ).toBe(403);
      }
      expect(first.id).toBeTruthy();
    });

    it("el administrador lista usuarios con su estado efectivo", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", { externalId: "g-b", name: "Bea", email: "bea@example.com" });
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      await sessionOf(app, "google", "b");
      const res = await app.inject({
        method: "GET",
        url: "/admin/users",
        headers: { cookie: a.cookie },
      });
      expect(res.statusCode).toBe(200);
      const users = res.json().users as Array<Record<string, unknown>>;
      expect(users).toHaveLength(2);
      const byExternal = new Map(users.map((u) => [u.id, u]));
      const aView = byExternal.get(a.id);
      expect(aView).toMatchObject({
        provider: "google",
        name: "Ana",
        isAdmin: true,
        allowlisted: false,
      });
      const bView = users.find((u) => u.name === "Bea");
      expect(bView).toMatchObject({ email: "bea@example.com", isAdmin: false, allowlisted: false });
    });

    it("promover a un usuario le concede permisos de administración", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const b = await sessionOf(app, "google", "b");
      const res = await mutate(app, "PATCH", `/admin/users/${b.id}/admin`, a, { isAdmin: true });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ id: b.id, isAdmin: true });
      const me = await app.inject({ method: "GET", url: "/me", headers: { cookie: b.cookie } });
      expect(me.json().isAdmin).toBe(true);
    });

    it("degradar a otro administrador funciona si persiste al menos uno", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const b = await sessionOf(app, "google", "b");
      await mutate(app, "PATCH", `/admin/users/${b.id}/admin`, a, { isAdmin: true });
      const res = await mutate(app, "PATCH", `/admin/users/${b.id}/admin`, a, { isAdmin: false });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ id: b.id, isAdmin: false });
    });

    it("rechaza la auto-degradación (409 self_demotion)", async () => {
      profiles.set("google:a", ana("g-a"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const res = await mutate(app, "PATCH", `/admin/users/${a.id}/admin`, a, { isAdmin: false });
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe("self_demotion");
      const me = await app.inject({ method: "GET", url: "/me", headers: { cookie: a.cookie } });
      expect(me.json().isAdmin).toBe(true);
    });

    it("rechaza degradar a un administrador de la allowlist (409 allowlisted_admin)", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const admins: AdminIdentity[] = [
        { provider: "google", externalId: "g-a" },
        { provider: "google", externalId: "g-b" },
      ];
      const app = buildApp(admins);
      const a = await sessionOf(app, "google", "a");
      const b = await sessionOf(app, "google", "b");
      const res = await mutate(app, "PATCH", `/admin/users/${b.id}/admin`, a, { isAdmin: false });
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe("allowlisted_admin");
      // La allowlist sigue concediendo admin a b.
      const me = await app.inject({ method: "GET", url: "/me", headers: { cookie: b.cookie } });
      expect(me.json().isAdmin).toBe(true);
    });

    it("usuario inexistente recibe 404 y cuerpo inválido 400", async () => {
      profiles.set("google:a", ana("g-a"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const missing = await mutate(app, "PATCH", "/admin/users/no-existe/admin", a, {
        isAdmin: true,
      });
      expect(missing.statusCode).toBe(404);
      const bad = await mutate(app, "PATCH", `/admin/users/${a.id}/admin`, a, {});
      expect(bad.statusCode).toBe(400);
    });
  });

  describe("gestión de sesiones", () => {
    it("lista las sesiones activas con su usuario y caducidad", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", { externalId: "g-b", name: "Bea" });
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      await sessionOf(app, "google", "b");
      const res = await app.inject({
        method: "GET",
        url: "/admin/sessions",
        headers: { cookie: a.cookie },
      });
      expect(res.statusCode).toBe(200);
      const sessions = res.json().sessions as Array<Record<string, unknown>>;
      expect(sessions).toHaveLength(2);
      expect(sessions.every((s) => typeof s.id === "string" && s.id.length > 0)).toBe(true);
      const bea = sessions.find((s) => s.userName === "Bea");
      expect(bea).toMatchObject({ provider: "google" });
      expect(bea?.expiresAt).toBeTruthy();
      // Nunca se exponen secretos ni tokens.
      expect(JSON.stringify(res.json())).not.toContain("csrfToken");
    });

    it("revocar una sesión invalida su cookie (401 en peticiones posteriores)", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const b = await sessionOf(app, "google", "b");
      const list = await app.inject({
        method: "GET",
        url: "/admin/sessions",
        headers: { cookie: a.cookie },
      });
      const bSession = (list.json().sessions as Array<{ id: string; userId: string }>).find(
        (s) => s.userId === b.id,
      );
      expect(bSession).toBeTruthy();
      const del = await mutate(app, "DELETE", `/admin/sessions/${bSession!.id}`, a);
      expect(del.statusCode).toBe(204);
      expect(
        (await app.inject({ method: "GET", url: "/me", headers: { cookie: b.cookie } })).statusCode,
      ).toBe(401);
      // La sesión de a sigue vigente.
      expect(
        (await app.inject({ method: "GET", url: "/me", headers: { cookie: a.cookie } })).statusCode,
      ).toBe(200);
    });

    it("revocar todas las sesiones de un usuario invalida todas sus cookies", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const b1 = await sessionOf(app, "google", "b");
      const b2 = await sessionOf(app, "google", "b"); // segunda sesión del mismo usuario
      const res = await mutate(app, "DELETE", `/admin/users/${b1.id}/sessions`, a);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ revoked: 2 });
      for (const cookie of [b1.cookie, b2.cookie]) {
        expect(
          (await app.inject({ method: "GET", url: "/me", headers: { cookie } })).statusCode,
        ).toBe(401);
      }
      expect(
        (await app.inject({ method: "GET", url: "/me", headers: { cookie: a.cookie } })).statusCode,
      ).toBe(200);
    });

    it("sesión o usuario inexistente reciben 404", async () => {
      profiles.set("google:a", ana("g-a"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const missing = await mutate(app, "DELETE", "/admin/sessions/hash-inexistente", a);
      expect(missing.statusCode).toBe(404);
      const missingUser = await mutate(app, "DELETE", "/admin/users/no-existe/sessions", a);
      expect(missingUser.statusCode).toBe(404);
    });
  });

  describe("estado del sistema", () => {
    it("informa de conteos, versión y LLM configurado", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      await sessionOf(app, "google", "a");
      await sessionOf(app, "google", "b");
      await repos.games.upsert({
        _id: "advent",
        storyPath: "stories/advent.z5",
        title: "Advent",
        header: { version: 3, release: 1, serial: "S", checksum: 0 },
        gameLanguage: { code: null, confidence: 0, source: "auto" },
        status: "pending",
        saveVerb: "save",
      });
      const a = await sessionOf(app, "google", "a");
      const res = await app.inject({
        method: "GET",
        url: "/admin/status",
        headers: { cookie: a.cookie },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        users: 2,
        games: 1,
        playSessions: 0,
        turns: 0,
        saves: 0,
        version: VERSION,
        llmConfigured: false,
      });
    });
  });
});
