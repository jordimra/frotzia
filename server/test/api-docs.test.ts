import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { registerAuthRoutes } from "../src/web/auth-routes.js";
import { registerAdminRoutes } from "../src/web/admin-routes.js";
import { registerGameRoutes } from "../src/web/game-routes.js";
import { registerSettingsRoutes } from "../src/web/settings-routes.js";
import { registerIfdbRoutes } from "../src/web/ifdb-routes.js";

const here = dirname(fileURLToPath(import.meta.url));
const DOC = join(here, "..", "..", "docs", "api.md");

/** Rutas documentadas como "### METHOD /path" (con o sin nota tras el path). */
function documentedRoutes(): Array<{ method: string; url: string }> {
  const out: Array<{ method: string; url: string }> = [];
  for (const line of readFileSync(DOC, "utf8").split("\n")) {
    const m = /^### (GET|POST|PATCH|DELETE|PUT) (\/\S+)/.exec(line);
    if (m) out.push({ method: m[1] as string, url: m[2] as string });
  }
  return out;
}

describe("docs/api.md (10.3)", () => {
  // Las dependencias no se usan al registrar: solo se comprueba la tabla de rutas.
  const stub = {} as never;
  const app = Fastify({ logger: false });
  // devLogin activo para comprobar también la ruta condicional POST /auth/dev/login.
  registerAuthRoutes(app, {
    repos: stub,
    providers: stub,
    admins: [],
    ttlDays: 30,
    publicOrigin: "http://localhost:3000",
    devLogin: true,
  });
  registerAdminRoutes(app, {
    auth: {
      repos: stub,
      providers: stub,
      admins: [],
      ttlDays: 30,
      publicOrigin: "http://localhost:3000",
    },
    llmConfigured: false,
  });
  registerGameRoutes(app, {
    client: stub,
    repos: stub,
    pool: stub,
    catalog: [],
    dfrotzPath: "/x",
    saveTmpDir: "/x",
    storiesDir: "/x",
    reloadCatalog: async () => undefined,
    limits: { turnTimeoutMs: 1, turnQuiescenceMs: 1, maxOutputChars: 1 },
    maxInputChars: 300,
    settingsFor: async () => stub,
    translatorFor: () => stub,
    auth: {
      repos: stub,
      providers: stub,
      admins: [],
      ttlDays: 30,
      publicOrigin: "http://localhost:3000",
    },
  });
  registerSettingsRoutes(app, {
    auth: {
      repos: stub,
      providers: stub,
      admins: [],
      ttlDays: 30,
      publicOrigin: "http://localhost:3000",
    },
    defaults: {
      llm: null,
      thresholds: {
        gameLangMinTextChars: 400,
        gameLangConfidence: 0.8,
        inputTranslationConfidence: 0.7,
      },
      quotas: { requestsPerMinute: 20, dailyTokenBudget: 1_000_000 },
    },
    quota: stub,
  });
  registerIfdbRoutes(app, {
    client: stub,
    policy: stub,
    storiesDir: "/x",
    reloadCatalog: async () => undefined,
    auth: {
      repos: stub,
      providers: stub,
      admins: [],
      ttlDays: 30,
      publicOrigin: "http://localhost:3000",
    },
  });

  it("documenta al menos las rutas de auth, usuario, partidas y turnos", () => {
    expect(documentedRoutes().length).toBeGreaterThanOrEqual(15);
  });

  it("cada ruta documentada está registrada en Fastify", () => {
    const missing = documentedRoutes().filter(({ method, url }) => {
      // Fastify expone los parámetros como :param; la doc usa los mismos nombres.
      return !app.hasRoute({ method: method as "GET", url });
    });
    expect(missing).toEqual([]);
  });

  it("las rutas registradas de partidas y auth aparecen en la documentación", () => {
    const docKeys = new Set(documentedRoutes().map((r) => `${r.method} ${r.url}`));
    const registered = app.printRoutes({ commonPrefix: false });
    expect(registered.length).toBeGreaterThan(0);
    // Rutas que el servidor expone y el cliente usará: deben estar documentadas.
    for (const key of [
      "GET /me",
      "POST /sessions",
      "POST /sessions/:id/turns",
      "DELETE /sessions/:id",
      "GET /ifdb/search",
      "GET /ifdb/games/:tuid",
      "POST /ifdb/download",
    ]) {
      expect(docKeys.has(key)).toBe(true);
    }
  });
});
