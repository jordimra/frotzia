import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Repositories } from "../src/store/repositories.js";
import type { AdminIdentity } from "../src/config.js";
import type { ExternalProfile } from "../src/auth/oauth.js";
import { hashToken, OAUTH_COOKIE, SESSION_COOKIE } from "../src/auth/sessions.js";
import { authenticate, ownedBy, registerAuthRoutes } from "../src/web/auth-routes.js";
import { registerAdminRoutes } from "../src/web/admin-routes.js";
import { ORIGIN, TEST_SETUP_TIMEOUT_MS } from "./support/constants.js";
import { cookieValue, fakeProvider } from "./support/auth-helpers.js";
import { cleanCollections, startTestStack, type TestStack } from "./support/test-stack.js";

describe("autenticación (integración)", () => {
  let stack: TestStack;
  let repos: Repositories;
  let profiles: Map<string, ExternalProfile>;
  let verifiers: string[];

  beforeAll(async () => {
    stack = await startTestStack({ dbName: "frotzia_auth_test" });
    repos = stack.repos;
  }, TEST_SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    profiles = new Map();
    verifiers = [];
    await cleanCollections(stack.db, [
      "users",
      "authSessions",
      "oauthStates",
      "settings",
      "playSessions",
    ]);
  });

  afterAll(async () => {
    await stack?.close();
  }, TEST_SETUP_TIMEOUT_MS);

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
    // Ruta de prueba con el mismo patrón que tendrán las rutas de partida: 404 si es ajena.
    app.get<{ Params: { id: string } }>(
      "/probe/session/:id",
      { preHandler: [authenticate(deps)] },
      async (req, reply) => {
        const doc = await repos.playSessions.findById(req.params.id);
        if (!doc || !ownedBy(req.auth!.userId, doc.userId)) {
          return reply.code(404).send({ error: "not_found" });
        }
        return { ok: true };
      },
    );
    return app;
  }

  /** Paso 1: inicia el flujo y devuelve el state y la cookie de estado del navegador. */
  async function start(app: FastifyInstance, provider: string) {
    const res = await app.inject({ method: "GET", url: `/auth/${provider}/login` });
    const state = new URL(res.headers.location as string).searchParams.get("state") ?? "";
    return { res, state, oauthCookie: cookieValue(res.headers["set-cookie"], OAUTH_COOKIE) ?? "" };
  }

  /** Paso 2: callback. Devuelve la respuesta y el token de sesión si se emitió. */
  async function finish(
    app: FastifyInstance,
    provider: string,
    code: string,
    s: { state: string; oauthCookie: string },
    lang?: string,
  ) {
    const headers: Record<string, string> = { cookie: `${OAUTH_COOKIE}=${s.oauthCookie}` };
    if (lang) headers["accept-language"] = lang;
    const res = await app.inject({
      method: "GET",
      url: `/auth/${provider}/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(s.state)}`,
      headers,
    });
    return { res, token: cookieValue(res.headers["set-cookie"], SESSION_COOKIE) };
  }

  async function login(app: FastifyInstance, provider: string, code: string, lang?: string) {
    const s = await start(app, provider);
    return finish(app, provider, code, s, lang);
  }

  const ana = (id: string, email?: string): ExternalProfile => ({
    externalId: id,
    name: "Ana",
    ...(email ? { email } : {}),
  });

  describe("7.1 login OAuth", () => {
    it("login correcto: redirige, crea usuario y establece sesión", async () => {
      profiles.set("google:c1", ana("g-1", "ana@example.com"));
      const app = buildApp();
      const { res, token } = await login(app, "google", "c1");
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(`${ORIGIN}/`);
      expect(token).toBeTruthy();
      expect(await repos.users.count()).toBe(1);
      // El PKCE: el verificador enviado al proveedor no es el state.
      expect(verifiers).toHaveLength(1);
      expect(verifiers[0]).not.toBe("");
    });

    it("state inválido: ni cookie ni state coinciden → 400 sin crear usuarios", async () => {
      profiles.set("google:c1", ana("g-1"));
      const app = buildApp();
      const s = await start(app, "google");
      const res = await app.inject({
        method: "GET",
        url: `/auth/google/callback?code=c1&state=otro-state`,
        headers: { cookie: `${OAUTH_COOKIE}=${s.oauthCookie}` },
      });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(`${ORIGIN}/?authError=invalid_state`);
      expect(await repos.users.count()).toBe(0);
      expect(res.headers["set-cookie"]).toBeUndefined();
    });

    it("state reutilizado: el segundo callback redirige con invalid_state", async () => {
      profiles.set("google:c1", ana("g-1"));
      const app = buildApp();
      const s = await start(app, "google");
      expect((await finish(app, "google", "c1", s)).res.statusCode).toBe(302);
      const again = await finish(app, "google", "c1", s);
      expect(again.res.statusCode).toBe(302);
      expect(again.res.headers.location).toBe(`${ORIGIN}/?authError=invalid_state`);
      expect(again.token).toBeUndefined();
    });

    it("state de otro proveedor no sirve: redirige con invalid_state", async () => {
      profiles.set("github:c9", { externalId: "42" });
      const app = buildApp();
      const s = await start(app, "google");
      const res = await finish(app, "github", "c9", s);
      expect(res.res.statusCode).toBe(302);
      expect(res.res.headers.location).toBe(`${ORIGIN}/?authError=invalid_state`);
      expect(await repos.users.count()).toBe(0);
    });

    it("error del proveedor al intercambiar el código: redirige con provider_error sin crear sesión", async () => {
      const app = buildApp();
      const { res, token } = await login(app, "google", "codigo-malo");
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(`${ORIGIN}/?authError=provider_error`);
      expect(token).toBeUndefined();
      expect(await repos.users.count()).toBe(0);
    });

    it("proveedor no soportado: 404 y no se inicia ningún flujo", async () => {
      const app = buildApp();
      const res = await app.inject({ method: "GET", url: "/auth/twitter/login" });
      expect(res.statusCode).toBe(404);
      expect(res.headers.location).toBeUndefined();
      expect(await stack.db.collection("oauthStates").countDocuments({})).toBe(0);
    });
  });

  describe("7.2 identidad y uiLanguage inicial", () => {
    it("mismo email en Google y GitHub crea dos usuarios distintos", async () => {
      profiles.set("google:g", ana("g-1", "ana@example.com"));
      profiles.set("github:h", ana("42", "ana@example.com"));
      const app = buildApp();
      await login(app, "google", "g");
      await login(app, "github", "h");
      const users = await stack.db.collection("users").find({}).toArray();
      expect(users).toHaveLength(2);
      expect(new Set(users.map((u) => u["provider"]))).toEqual(new Set(["google", "github"]));
    });

    it("usuario recurrente reutiliza el documento y actualiza el nombre", async () => {
      profiles.set("google:c", ana("g-1"));
      const app = buildApp();
      await login(app, "google", "c");
      const firstId = (await repos.users.findByIdentity("google", "g-1"))?._id;
      profiles.set("google:c", { externalId: "g-1", name: "Ana B." });
      await login(app, "google", "c");
      const user = await repos.users.findByIdentity("google", "g-1");
      expect(user?._id).toBe(firstId);
      expect(user?.name).toBe("Ana B.");
      expect(await repos.users.count()).toBe(1);
    });

    it("uiLanguage se inicializa desde Accept-Language en el alta", async () => {
      profiles.set("google:c", ana("g-1"));
      const app = buildApp();
      await login(app, "google", "c", "es-ES,es;q=0.9");
      expect((await repos.users.findByIdentity("google", "g-1"))?.uiLanguage).toBe("es");
    });

    it("sin Accept-Language soportado el idioma inicial es en", async () => {
      profiles.set("google:c", ana("g-1"));
      const app = buildApp();
      await login(app, "google", "c", "xx-YY");
      expect((await repos.users.findByIdentity("google", "g-1"))?.uiLanguage).toBe("en");
    });

    it("en logins posteriores no se pisa el uiLanguage ya elegido", async () => {
      profiles.set("google:c", ana("g-1"));
      const app = buildApp();
      await login(app, "google", "c", "es");
      await login(app, "google", "c", "de");
      expect((await repos.users.findByIdentity("google", "g-1"))?.uiLanguage).toBe("es");
    });
  });

  describe("7.3 sesiones", () => {
    it("guarda solo el hash del token y emite cookie httpOnly y SameSite=Lax", async () => {
      profiles.set("google:c", ana("g-1"));
      const app = buildApp();
      const s = await start(app, "google");
      const { token } = await finish(app, "google", "c", s);
      expect(token).toBeTruthy();
      const stored = await stack.db
        .collection("authSessions")
        .findOne({ tokenHash: hashToken(token!) });
      expect(stored).not.toBeNull();
      expect(
        JSON.stringify(await stack.db.collection("authSessions").find({}).toArray()),
      ).not.toContain(token!);
      const cookie = (
        await app.inject({
          method: "GET",
          url: "/auth/google/login",
        })
      ).headers["set-cookie"];
      expect(String(cookie)).toContain("HttpOnly");
      expect(String(cookie)).toContain("SameSite=Lax");
    });

    it("petición sin cookie, con token desconocido o con sesión caducada recibe 401", async () => {
      profiles.set("google:c", ana("g-1"));
      const app = buildApp();
      const { token } = await login(app, "google", "c");
      expect((await app.inject({ method: "GET", url: "/me" })).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: "GET",
            url: "/me",
            headers: { cookie: `${SESSION_COOKIE}=desconocido` },
          })
        ).statusCode,
      ).toBe(401);
      await stack.db
        .collection("authSessions")
        .updateMany({}, { $set: { expiresAt: new Date(0) } });
      const expired = await app.inject({
        method: "GET",
        url: "/me",
        headers: { cookie: `${SESSION_COOKIE}=${token}` },
      });
      expect(expired.statusCode).toBe(401);
      expect(expired.body).not.toContain("g-1");
    });

    it("una sesión vigente renueva su caducidad", async () => {
      profiles.set("google:c", ana("g-1"));
      const app = buildApp();
      const { token } = await login(app, "google", "c");
      const past = new Date(Date.now() + 60_000);
      await stack.db.collection("authSessions").updateMany({}, { $set: { expiresAt: past } });
      await app.inject({
        method: "GET",
        url: "/me",
        headers: { cookie: `${SESSION_COOKIE}=${token}` },
      });
      const doc = await stack.db
        .collection("authSessions")
        .findOne({ tokenHash: hashToken(token!) });
      expect((doc?.["expiresAt"] as Date).getTime()).toBeGreaterThan(
        past.getTime() + 24 * 3600_000,
      );
    });

    it("logout invalida la sesión y las peticiones posteriores reciben 401", async () => {
      profiles.set("google:c", ana("g-1"));
      const app = buildApp();
      const { token } = await login(app, "google", "c");
      const cookie = `${SESSION_COOKIE}=${token}`;
      const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
      const csrf = me.json().csrfToken as string;
      const out = await app.inject({
        method: "POST",
        url: "/auth/logout",
        headers: { cookie, origin: ORIGIN, "x-csrf-token": csrf },
      });
      expect(out.statusCode).toBe(204);
      expect(String(out.headers["set-cookie"])).toContain("Max-Age=0");
      expect(
        (await app.inject({ method: "GET", url: "/me", headers: { cookie } })).statusCode,
      ).toBe(401);
    });
  });

  describe("7.4 autorización", () => {
    async function sessionOf(app: FastifyInstance, provider: string, code: string) {
      const { token } = await login(app, provider, code);
      const cookie = `${SESSION_COOKIE}=${token}`;
      const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
      return { cookie, csrf: me.json().csrfToken as string, id: me.json().id as string };
    }

    it("userId inyectado en el cuerpo se ignora", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const b = await sessionOf(app, "google", "b");
      const res = await app.inject({
        method: "PATCH",
        url: "/me/language",
        headers: {
          cookie: a.cookie,
          origin: ORIGIN,
          "x-csrf-token": a.csrf,
          "content-type": "application/json",
        },
        payload: { uiLanguage: "fr", userId: b.id },
      });
      expect(res.statusCode).toBe(200);
      expect((await repos.users.findById(a.id))?.uiLanguage).toBe("fr");
      expect((await repos.users.findById(b.id))?.uiLanguage).toBe("en");
    });

    it("recurso de otro usuario responde 404 igual que uno inexistente", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const b = await sessionOf(app, "google", "b");
      await repos.playSessions.create({
        _id: "ps-of-b",
        userId: b.id,
        gameId: "advent",
        playerLanguage: "en",
        stylingEnabled: false,
        activeTurn: 0,
        version: 0,
        createdAt: new Date(),
        lastActivityAt: new Date(),
      });
      const foreign = await app.inject({
        method: "GET",
        url: "/probe/session/ps-of-b",
        headers: { cookie: a.cookie },
      });
      const missing = await app.inject({
        method: "GET",
        url: "/probe/session/no-existe",
        headers: { cookie: a.cookie },
      });
      const owner = await app.inject({
        method: "GET",
        url: "/probe/session/ps-of-b",
        headers: { cookie: b.cookie },
      });
      expect(foreign.statusCode).toBe(404);
      expect(foreign.body).toBe(missing.body);
      expect(owner.statusCode).toBe(200);
    });

    it("POST con Origin ajeno o sin token CSRF recibe 403 y no cierra la sesión", async () => {
      profiles.set("google:a", ana("g-a"));
      const app = buildApp();
      const a = await sessionOf(app, "google", "a");
      const evil = await app.inject({
        method: "POST",
        url: "/auth/logout",
        headers: { cookie: a.cookie, origin: "https://evil.example", "x-csrf-token": a.csrf },
      });
      const noToken = await app.inject({
        method: "POST",
        url: "/auth/logout",
        headers: { cookie: a.cookie, origin: ORIGIN },
      });
      const wrongToken = await app.inject({
        method: "POST",
        url: "/auth/logout",
        headers: { cookie: a.cookie, origin: ORIGIN, "x-csrf-token": "x" },
      });
      expect(evil.statusCode).toBe(403);
      expect(noToken.statusCode).toBe(403);
      expect(wrongToken.statusCode).toBe(403);
      expect(
        (await app.inject({ method: "GET", url: "/me", headers: { cookie: a.cookie } })).statusCode,
      ).toBe(200);
    });

    it("no administrador recibe 403 en endpoints de administración", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      await sessionOf(app, "google", "a"); // primer usuario: administrador por bootstrap
      const b = await sessionOf(app, "google", "b");
      const res = await app.inject({
        method: "GET",
        url: "/admin/status",
        headers: { cookie: b.cookie },
      });
      expect(res.statusCode).toBe(403);
    });

    it("usuario incluido en la allowlist por identidad es administrador", async () => {
      profiles.set("github:h", { externalId: "42", name: "Ana" });
      profiles.set("google:a", ana("g-a"));
      const app = buildApp([{ provider: "github", externalId: "42" }]);
      await sessionOf(app, "google", "a");
      const h = await sessionOf(app, "github", "h");
      const res = await app.inject({
        method: "GET",
        url: "/admin/status",
        headers: { cookie: h.cookie },
      });
      expect(res.statusCode).toBe(200);
    });
  });

  describe("7.5 uiLanguage", () => {
    it("GET /me devuelve el idioma y PATCH válido lo actualiza", async () => {
      profiles.set("google:a", ana("g-a"));
      const app = buildApp();
      const { token } = await login(app, "google", "a", "es");
      const cookie = `${SESSION_COOKIE}=${token}`;
      expect(
        (await app.inject({ method: "GET", url: "/me", headers: { cookie } })).json().uiLanguage,
      ).toBe("es");
      const csrf = (await app.inject({ method: "GET", url: "/me", headers: { cookie } })).json()
        .csrfToken as string;
      const patch = await app.inject({
        method: "PATCH",
        url: "/me/language",
        headers: {
          cookie,
          origin: ORIGIN,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        payload: { uiLanguage: "de" },
      });
      expect(patch.statusCode).toBe(200);
      expect(
        (await app.inject({ method: "GET", url: "/me", headers: { cookie } })).json().uiLanguage,
      ).toBe("de");
    });

    it("código inválido responde 400 y conserva el valor anterior", async () => {
      profiles.set("google:a", ana("g-a"));
      const app = buildApp();
      const { token } = await login(app, "google", "a", "de");
      const cookie = `${SESSION_COOKIE}=${token}`;
      const csrf = (await app.inject({ method: "GET", url: "/me", headers: { cookie } })).json()
        .csrfToken as string;
      for (const bad of ["es-ES", "xx", "", 5]) {
        const res = await app.inject({
          method: "PATCH",
          url: "/me/language",
          headers: {
            cookie,
            origin: ORIGIN,
            "x-csrf-token": csrf,
            "content-type": "application/json",
          },
          payload: { uiLanguage: bad },
        });
        expect(res.statusCode).toBe(400);
      }
      expect(
        (await app.inject({ method: "GET", url: "/me", headers: { cookie } })).json().uiLanguage,
      ).toBe("de");
    });
  });

  describe("7.6 primer administrador", () => {
    it("arranque en vacío: el primer usuario es administrador y los siguientes no", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      await login(app, "google", "a");
      await login(app, "google", "b");
      expect((await repos.users.findByIdentity("google", "g-a"))?.isAdmin).toBe(true);
      expect((await repos.users.findByIdentity("google", "g-b"))?.isAdmin).toBe(false);
    });

    it("dos primeros logins simultáneos dejan exactamente un administrador", async () => {
      profiles.set("google:a", ana("g-a"));
      profiles.set("google:b", ana("g-b"));
      const app = buildApp();
      const sa = await start(app, "google");
      const sb = await start(app, "google");
      await Promise.all([finish(app, "google", "a", sa), finish(app, "google", "b", sb)]);
      const admins = await stack.db.collection("users").countDocuments({ isAdmin: true });
      expect(admins).toBe(1);
      expect(await repos.users.count()).toBe(2);
    });

    it("el reclamo del bootstrap solo gana una vez", async () => {
      expect(await repos.settings.claimBootstrap("u1")).toBe(true);
      expect(await repos.settings.claimBootstrap("u2")).toBe(false);
    });
  });

  describe("avatar del perfil OAuth (add-user-avatar)", () => {
    const avatar = "https://avatars.example/ana.png";
    const otro = "https://avatars.example/ana2.png";

    async function avatarUrlDe(app: FastifyInstance, token: string): Promise<string | null> {
      const res = await app.inject({
        method: "GET",
        url: "/me",
        headers: { cookie: `${SESSION_COOKIE}=${token}` },
      });
      expect(res.statusCode).toBe(200);
      return (res.json() as { avatarUrl: string | null }).avatarUrl;
    }

    it("login con avatar en el perfil: /me lo informa", async () => {
      profiles.set("google:c1", { ...ana("g-1"), avatarUrl: avatar });
      const app = buildApp();
      const { token } = await login(app, "google", "c1");
      expect(await avatarUrlDe(app, token!)).toBe(avatar);
    });

    it("re-login con avatar cambiado lo refresca (usuario recurrente)", async () => {
      profiles.set("google:c1", { ...ana("g-1"), avatarUrl: avatar });
      profiles.set("google:c2", { ...ana("g-1"), avatarUrl: otro });
      const app = buildApp();
      await login(app, "google", "c1");
      const { token } = await login(app, "google", "c2");
      expect(await avatarUrlDe(app, token!)).toBe(otro);
    });

    it("perfil sin avatar conserva el guardado precedentemente", async () => {
      profiles.set("google:c1", { ...ana("g-1"), avatarUrl: avatar });
      profiles.set("google:c2", ana("g-1"));
      const app = buildApp();
      await login(app, "google", "c1");
      const { token } = await login(app, "google", "c2");
      expect(await avatarUrlDe(app, token!)).toBe(avatar);
    });
  });
});
