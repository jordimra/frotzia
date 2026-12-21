/**
 * Rutas IFDB (add-ifdb-download, D2): búsqueda, ficha con opciones y descarga, con autenticación
 * real (sesión + csrf) y el cliente de IFDB simulado. La descarga usa un directorio temporal.
 */
import Fastify, { type FastifyInstance } from "fastify";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "../src/store/repositories.js";
import { registerIfdbRoutes } from "../src/web/ifdb-routes.js";
import type { DownloadPolicy } from "../src/ifdb/download.js";
import { ORIGIN, TEST_SETUP_TIMEOUT_MS } from "./support/constants.js";
import { adminWithSession, authHeaders, userWithSession } from "./support/auth-helpers.js";
import { cleanCollections, startTestStack, type TestStack } from "./support/test-stack.js";

const POLICY: DownloadPolicy = {
  downloadHosts: ["ifarchive.org"],
  maxBytes: 4096,
  timeoutMs: 1000,
};

/** Cabecera Z-machine mínima válida (64 bytes). */
function zStoryBytes(): Buffer {
  const buf = Buffer.alloc(64);
  buf[0x00] = 5;
  buf[0x02] = 0;
  buf[0x03] = 1;
  Buffer.from("123456").copy(buf, 0x12);
  return buf;
}

/** Ficha de IFDB con una opción descargable, una no jugable y una de host prohibido. */
function gameJson(overrides: Record<string, unknown> = {}): unknown {
  return {
    identification: { format: "z-code" },
    bibliographic: { title: "Mi juego", author: "Ana" },
    ifdb: {
      tuid: "abc123",
      downloads: {
        links: [
          {
            url: "https://ifarchive.org/if-archive/games/zcode/mi.z5",
            title: "mi.z5",
            isGame: true,
            format: "z-code",
          },
          { url: "https://ifarchive.org/docs/manual.pdf", title: "manual", isGame: false },
          { url: "https://evil.example/mi.z5", title: "mala", isGame: true, format: "z-code" },
        ],
      },
    },
    ...overrides,
  };
}

describe("rutas IFDB (integración)", () => {
  let stack: TestStack;
  let repos: Repositories;
  let storiesDir: string;

  beforeAll(async () => {
    stack = await startTestStack({ dbName: "frotzia_ifdb_test" });
    repos = stack.repos;
  }, TEST_SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    storiesDir = mkdtempSync(join(tmpdir(), "frotzia-ifdb-routes-"));
    await cleanCollections(stack.db, ["users", "authSessions"]);
  });

  afterAll(async () => {
    rmSync(storiesDir, { recursive: true, force: true });
    await stack?.close();
  }, TEST_SETUP_TIMEOUT_MS);

  function buildApp(doFetch: typeof fetch, reloadCatalog = vi.fn(async () => undefined)) {
    const app = Fastify({ logger: false });
    registerIfdbRoutes(app, {
      client: { timeoutMs: POLICY.timeoutMs, fetch: doFetch },
      policy: POLICY,
      storiesDir,
      reloadCatalog,
      auth: { repos, providers: {} as never, admins: [], ttlDays: 30, publicOrigin: ORIGIN },
    });
    return { app, reloadCatalog };
  }

  const post = (
    app: FastifyInstance,
    url: string,
    u: { cookie: string; csrf: string },
    payload: unknown,
  ) =>
    app.inject({
      method: "POST",
      url,
      headers: {
        ...authHeaders(u.cookie, { csrfToken: u.csrf }),
        "content-type": "application/json",
      },
      payload: payload as Record<string, unknown>,
    });

  it("sin sesión responde 401 en las tres rutas", async () => {
    const { app } = buildApp(vi.fn() as unknown as typeof fetch);
    const u = { cookie: "", csrf: "" };
    expect((await app.inject({ method: "GET", url: "/ifdb/search?q=x" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/ifdb/games/abc123" })).statusCode).toBe(401);
    expect((await post(app, "/ifdb/download", u, { tuid: "abc123", link: 0 })).statusCode).toBe(
      401,
    );
  });

  it("la búsqueda exige término y devuelve resultados normalizados", async () => {
    const doFetch = vi.fn(async () => Response.json({ games: [{ tuid: "t1", title: "Juego" }] }));
    const { app } = buildApp(doFetch as typeof fetch);
    const u = await userWithSession(repos, "busca");
    const bad = await app.inject({
      method: "GET",
      url: "/ifdb/search",
      headers: { cookie: u.cookie },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({
      method: "GET",
      url: "/ifdb/search?q=juego",
      headers: { cookie: u.cookie },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({
      results: [{ tuid: "t1", title: "Juego", author: "", devsys: "", year: null, rating: null }],
    });
  });

  it("IFDB caído responde 502 explícito", async () => {
    const doFetch = vi.fn(async () => new Response("", { status: 403 }));
    const { app } = buildApp(doFetch as typeof fetch);
    const u = await userWithSession(repos, "caido");
    const res = await app.inject({
      method: "GET",
      url: "/ifdb/search?q=x",
      headers: { cookie: u.cookie },
    });
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toBe("ifdb_unavailable");
  });

  it("la ficha marca como descargable solo la opción jugable en Z-code y allowlist", async () => {
    const doFetch = vi.fn(async () => Response.json(gameJson()));
    const { app } = buildApp(doFetch as typeof fetch);
    const u = await userWithSession(repos, "ficha");
    const bad = await app.inject({
      method: "GET",
      url: "/ifdb/games/no-valido!",
      headers: { cookie: u.cookie },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({
      method: "GET",
      url: "/ifdb/games/abc123",
      headers: { cookie: u.cookie },
    });
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.downloads.map((d: { downloadable: boolean }) => d.downloadable)).toEqual([
      true,
      false,
      false,
    ]);
    // La URL viaja en la ficha para mostrar las referencias externas.
    expect(body.downloads[2].url).toBe("https://evil.example/mi.z5");
  });

  it("la ficha expone la descripción bibliográfica solo cuando IFDB la declara", async () => {
    const u = await userWithSession(repos, "ficha-descripcion");
    const con = buildApp(
      vi.fn(async () =>
        Response.json(
          gameJson({ bibliographic: { title: "Mi juego", description: "Una sinopsis." } }),
        ),
      ) as typeof fetch,
    ).app;
    const resCon = await con.inject({
      method: "GET",
      url: "/ifdb/games/abc123",
      headers: { cookie: u.cookie },
    });
    expect(resCon.json().description).toBe("Una sinopsis.");

    const sin = buildApp(vi.fn(async () => Response.json(gameJson())) as typeof fetch).app;
    const resSin = await sin.inject({
      method: "GET",
      url: "/ifdb/games/abc123",
      headers: { cookie: u.cookie },
    });
    expect("description" in resSin.json()).toBe(false);
  });

  it("la descarga importa el juego, escribe el fichero y recarga el catálogo", async () => {
    const doFetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("/viewgame")
        ? Response.json(gameJson())
        : new Response(new Uint8Array(zStoryBytes())),
    );
    const { app, reloadCatalog } = buildApp(doFetch as typeof fetch);
    const u = await adminWithSession(repos, "descarga");
    const res = await post(app, "/ifdb/download", u, { tuid: "abc123", link: 0 });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ gameId: "ifdb-abc123", title: "Mi juego" });
    expect(readdirSync(storiesDir).sort()).toEqual(["catalog.json", "ifdb-abc123.z5"]);
    expect(reloadCatalog).toHaveBeenCalledTimes(1);
  });

  it("un índice de enlace inexistente responde 400 sin descargar", async () => {
    const doFetch = vi.fn(async () => Response.json(gameJson()));
    const { app, reloadCatalog } = buildApp(doFetch as typeof fetch);
    const u = await adminWithSession(repos, "indice");
    const res = await post(app, "/ifdb/download", u, { tuid: "abc123", link: 9 });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("not_downloadable");
    expect(reloadCatalog).not.toHaveBeenCalled();
    expect(readdirSync(storiesDir)).toEqual([]);
  });

  it("una opción de host prohibido se rechaza sin descargar", async () => {
    const doFetch = vi.fn(async () => Response.json(gameJson()));
    const { app } = buildApp(doFetch as typeof fetch);
    const u = await adminWithSession(repos, "host");
    // El índice 2 de la ficha apunta a evil.example (descargable=false en la política).
    const res = await post(app, "/ifdb/download", u, { tuid: "abc123", link: 2 });
    expect(res.statusCode).toBe(400);
    expect(readdirSync(storiesDir)).toEqual([]);
  });

  it("un cuerpo inválido responde 400", async () => {
    const { app } = buildApp(vi.fn() as unknown as typeof fetch);
    const u = await adminWithSession(repos, "cuerpo");
    expect((await post(app, "/ifdb/download", u, { tuid: "abc123" })).statusCode).toBe(400);
    expect((await post(app, "/ifdb/download", u, { tuid: "abc123", link: -1 })).statusCode).toBe(
      400,
    );
  });

  it("un no administrador recibe 403 sin tocar disco ni catálogo (admin-only-ifdb-download)", async () => {
    const doFetch = vi.fn(async () => Response.json(gameJson()));
    const { app, reloadCatalog } = buildApp(doFetch as typeof fetch);
    const u = await userWithSession(repos, "no-admin");
    const res = await post(app, "/ifdb/download", u, { tuid: "abc123", link: 0 });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe("forbidden");
    // requireAdmin rechaza antes del handler: ni IFDB, ni disco, ni recarga de catálogo.
    expect(doFetch).not.toHaveBeenCalled();
    expect(reloadCatalog).not.toHaveBeenCalled();
    expect(readdirSync(storiesDir)).toEqual([]);
  });

  it("descarga una opción http/www con formato zcode upgradeándola a https (relax-ifdb-download-policy)", async () => {
    const game = gameJson({
      ifdb: {
        tuid: "abc123",
        downloads: {
          links: [
            {
              url: "http://www.ifarchive.org/if-archive/games/zcode/zdungeon.z5",
              title: "zdungeon.z5",
              isGame: true,
              format: "zcode",
            },
          ],
        },
      },
    });
    const downloaded: string[] = [];
    const doFetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/viewgame")) return Response.json(game);
      downloaded.push(u);
      return new Response(new Uint8Array(zStoryBytes()));
    });
    const { app, reloadCatalog } = buildApp(doFetch as typeof fetch);
    const u = await adminWithSession(repos, "zcode-http");
    const res = await post(app, "/ifdb/download", u, { tuid: "abc123", link: 0 });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ gameId: "ifdb-abc123", title: "Mi juego" });
    // El fichero se pidió por https y sin www.: el enlace http original se upgradeó (design D2).
    expect(downloaded).toEqual(["https://ifarchive.org/if-archive/games/zcode/zdungeon.z5"]);
    expect(readdirSync(storiesDir).sort()).toEqual(["catalog.json", "ifdb-abc123.z5"]);
    expect(reloadCatalog).toHaveBeenCalledTimes(1);
  });
});
