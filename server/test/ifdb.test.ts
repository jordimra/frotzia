/**
 * Tests del módulo IFDB (add-ifdb-download): cliente de la API, política de descarga segura e
 * importación idempotente. Las peticiones HTTP se simulan con un `fetch` inyectado.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  IfdbError,
  getIfdbGame,
  searchIfdbGames,
  type IfdbClientOptions,
} from "../src/ifdb/client.js";
import {
  DownloadError,
  downloadRejection,
  fetchStoryFile,
  isAllowedUrl,
  resolveDownloadUrl,
  writeStoryFileAtomically,
  type DownloadPolicy,
} from "../src/ifdb/download.js";
import {
  ImportRejection,
  createSerialQueue,
  gameIdForTuid,
  importGameFromIfdb,
  type ImportDeps,
} from "../src/ifdb/importer.js";

const policy: DownloadPolicy = {
  downloadHosts: ["ifarchive.org"],
  maxBytes: 4096,
  timeoutMs: 1000,
};

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "frotzia-ifdb-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Cabecera Z-machine mínima válida (64 bytes, versión y release dados). */
function zStoryBytes(version = 5): Buffer {
  const buf = Buffer.alloc(64);
  buf[0x00] = version;
  buf[0x02] = 0;
  buf[0x03] = 1;
  Buffer.from("123456").copy(buf, 0x12);
  buf[0x1c] = 0;
  buf[0x1d] = 7;
  return buf;
}

function jsonResponse(body: unknown): Response {
  return Response.json(body);
}

/** Ficha de IFDB con una opción descargable en la allowlist. */
function gameJson(overrides: Record<string, unknown> = {}) {
  return {
    identification: { format: "z-code" },
    bibliographic: { title: "  Mi juego  ", author: "Ana" },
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
        ],
      },
    },
    ...overrides,
  };
}

describe("cliente IFDB", () => {
  const opts: IfdbClientOptions = { timeoutMs: 1000 };

  it("searchIfdbGames normaliza autor y sistema ausentes", async () => {
    const doFetch = vi.fn(async () =>
      jsonResponse({ games: [{ tuid: "t1", title: "Juego", author: "Ana" }] }),
    );
    const res = await searchIfdbGames("juego", { ...opts, fetch: doFetch as typeof fetch });
    expect(res).toEqual([
      { tuid: "t1", title: "Juego", author: "Ana", devsys: "", year: null, rating: null },
    ]);
    const url = String(doFetch.mock.calls[0]?.[0]);
    expect(url).toContain("https://ifdb.org/search?json&game&searchfor=juego");
  });

  it("searchIfdbGames tolera los null del contrato real de IFDB", async () => {
    // IFDB declara «sin datos» como null (p. ej. devsys de «Zork 1»): un solo null en
    // los resultados no debe invalidar toda la búsqueda (fix verificado contra la API real).
    const doFetch = vi.fn(async () =>
      jsonResponse({
        games: [
          { tuid: "t1", title: "Juego", author: null, devsys: null },
          { tuid: "t2", title: "Otro", author: "Ana", devsys: "C" },
        ],
      }),
    );
    const res = await searchIfdbGames("juego", { ...opts, fetch: doFetch as typeof fetch });
    expect(res).toEqual([
      { tuid: "t1", title: "Juego", author: "", devsys: "", year: null, rating: null },
      { tuid: "t2", title: "Otro", author: "Ana", devsys: "C", year: null, rating: null },
    ]);
  });

  it("searchIfdbGames deriva el año y la valoración cuando IFDB los declara", async () => {
    // Forma real de la API (2026-12-21): published.machine admite fecha ISO o año suelto;
    // starRating es entero o medio y falta por completo en juegos sin valoraciones.
    const doFetch = vi.fn(async () =>
      jsonResponse({
        games: [
          { tuid: "t1", title: "Fecha", published: { machine: "2022-05-11" }, starRating: 2.5 },
          { tuid: "t2", title: "Año suelto", published: { machine: "2001" }, starRating: 4 },
          { tuid: "t3", title: "Sin valorar", published: { machine: null }, starRating: null },
        ],
      }),
    );
    const res = await searchIfdbGames("juego", { ...opts, fetch: doFetch as typeof fetch });
    expect(res).toEqual([
      { tuid: "t1", title: "Fecha", author: "", devsys: "", year: "2022", rating: 2.5 },
      { tuid: "t2", title: "Año suelto", author: "", devsys: "", year: "2001", rating: 4 },
      { tuid: "t3", title: "Sin valorar", author: "", devsys: "", year: null, rating: null },
    ]);
  });

  it("una búsqueda sin coincidencias devuelve lista vacía", async () => {
    const doFetch = vi.fn(async () => jsonResponse({ games: [] }));
    await expect(
      searchIfdbGames("nada", { ...opts, fetch: doFetch as typeof fetch }),
    ).resolves.toEqual([]);
  });

  it("una respuesta no-2xx es upstream_unavailable", async () => {
    const doFetch = vi.fn(async () => new Response("", { status: 403 }));
    await expect(
      searchIfdbGames("juego", { ...opts, fetch: doFetch as typeof fetch }),
    ).rejects.toMatchObject({ code: "upstream_unavailable" });
  });

  it("un JSON que incumple el contrato es invalid_response", async () => {
    const doFetch = vi.fn(async () => jsonResponse({ games: "no" }));
    await expect(
      searchIfdbGames("juego", { ...opts, fetch: doFetch as typeof fetch }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("un fallo de red es upstream_unavailable", async () => {
    const doFetch = vi.fn(async () => {
      throw new Error("ECONNRESET");
    });
    await expect(
      searchIfdbGames("juego", { ...opts, fetch: doFetch as typeof fetch }),
    ).rejects.toBeInstanceOf(IfdbError);
  });

  it("un fallo de red refleja su causa en el mensaje (diagnóstico sin acceso al servidor)", async () => {
    const doFetch = vi.fn(async () => {
      throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
    });
    await expect(
      searchIfdbGames("juego", { ...opts, fetch: doFetch as typeof fetch }),
    ).rejects.toMatchObject({
      code: "upstream_unavailable",
      message: expect.stringContaining("ENOTFOUND"),
    });
  });

  it("getIfdbGame normaliza las opciones de descarga", async () => {
    const doFetch = vi.fn(async () =>
      jsonResponse(
        gameJson({
          ifdb: {
            tuid: "abc123",
            downloads: { links: [{ url: "https://ifarchive.org/x", title: "x" }] },
          },
        }),
      ),
    );
    const game = await getIfdbGame("abc123", { ...opts, fetch: doFetch as typeof fetch });
    expect(game.format).toBe("z-code");
    expect(game.title).toBe("  Mi juego  ");
    expect(game.downloads).toEqual([
      { title: "x", format: null, isGame: false, url: "https://ifarchive.org/x" },
    ]);
  });

  it("getIfdbGame expone la descripción bibliográfica cuando se declara", async () => {
    const doFetch = vi.fn(async () =>
      jsonResponse(
        gameJson({
          bibliographic: { title: "Mi juego", author: "Ana", description: "Una sinopsis." },
        }),
      ),
    );
    const game = await getIfdbGame("abc123", { ...opts, fetch: doFetch as typeof fetch });
    expect(game.description).toBe("Una sinopsis.");
  });

  it("getIfdbGame deja la descripción ausente si IFDB no la declara", async () => {
    const doFetch = vi.fn(async () => jsonResponse(gameJson()));
    const game = await getIfdbGame("abc123", { ...opts, fetch: doFetch as typeof fetch });
    expect(game.description).toBeUndefined();
  });

  it("getIfdbGame tolera los null del contrato real de IFDB", async () => {
    const doFetch = vi.fn(async () =>
      jsonResponse({
        identification: { format: null },
        bibliographic: { title: "Mi juego", author: null, description: null },
        ifdb: {
          tuid: "abc123",
          downloads: {
            links: [{ url: "https://ifarchive.org/x", title: null, isGame: null, format: null }],
          },
        },
      }),
    );
    const game = await getIfdbGame("abc123", { ...opts, fetch: doFetch as typeof fetch });
    expect(game.format).toBeNull();
    expect(game.author).toBe("");
    expect(game.description).toBeUndefined();
    expect(game.downloads).toEqual([
      { title: null, format: null, isGame: false, url: "https://ifarchive.org/x" },
    ]);
    // Metadatos enriquecidos ausentes: null/0 por defecto (contrato real, 2026-12-21).
    expect(game.series).toBeNull();
    expect(game.firstPublished).toBeNull();
    expect(game.genre).toBeNull();
    expect(game.language).toBeNull();
    expect(game.tags).toEqual([]);
    expect(game.coverArtUrl).toBeNull();
    expect(game.rating).toBeNull();
    expect(game.ratingCount).toBe(0);
  });

  it("getIfdbGame mapea los metadatos enriquecidos de la ficha", async () => {
    // Forma real de viewgame?json para «Freeway Fighter» (TUID kx7ml554rmxm60pz).
    const doFetch = vi.fn(async () =>
      jsonResponse({
        bibliographic: {
          title: "Freeway Fighter",
          author: "Ian Livingstone",
          description: "Una sinopsis.<br><br>Otro párrafo.",
          series: "Fighting Fantasy series",
          firstpublished: "2022-05-11",
          genre: "Science Fiction",
          language: "en",
        },
        ifdb: {
          tuid: "kx7ml554rmxm60pz",
          coverart: { url: "https://ifdb.org/coverart?id=kx7ml554rmxm60pz&version=1" },
          starRating: 3,
          ratingCountTot: 1,
          tags: [
            { name: "adaptation", tagcnt: 1, gamecnt: 167 },
            { name: "gamebook", tagcnt: 1, gamecnt: 98 },
          ],
        },
      }),
    );
    const game = await getIfdbGame("kx7ml554rmxm60pz", { ...opts, fetch: doFetch as typeof fetch });
    expect(game.series).toBe("Fighting Fantasy series");
    expect(game.firstPublished).toBe("2022-05-11");
    expect(game.genre).toBe("Science Fiction");
    expect(game.language).toBe("en");
    expect(game.tags).toEqual(["adaptation", "gamebook"]);
    expect(game.coverArtUrl).toBe("https://ifdb.org/coverart?id=kx7ml554rmxm60pz&version=1");
    expect(game.rating).toBe(3);
    expect(game.ratingCount).toBe(1);
  });
});

describe("política de descarga", () => {
  it("isAllowedUrl acepta la allowlist ignorando www. y upgradea http a https", () => {
    expect(isAllowedUrl("https://ifarchive.org/a", policy)).toBe(true);
    // relax-ifdb-download-policy (D2): el http de un host allowlistado se upgradea a https.
    expect(isAllowedUrl("http://ifarchive.org/a", policy)).toBe(true);
    // (D1): el prefijo www. inicial se ignora al comparar con la allowlist.
    expect(isAllowedUrl("https://www.ifarchive.org/a", policy)).toBe(true);
    expect(isAllowedUrl("http://www.ifarchive.org/a", policy)).toBe(true);
    // Sin comodines: los subdominios y esquemas ajenos siguen fuera.
    expect(isAllowedUrl("https://sub.ifarchive.org/a", policy)).toBe(false);
    expect(isAllowedUrl("https://evil.example/a", policy)).toBe(false);
    expect(isAllowedUrl("no-es-url", policy)).toBe(false);
    expect(isAllowedUrl("file:///etc/passwd", policy)).toBe(false);
  });

  it("resolveDownloadUrl resuelve la URL final de descarga (D2)", () => {
    expect(
      resolveDownloadUrl("http://www.ifarchive.org/if-archive/games/zcode/zdungeon.z5", policy),
    ).toBe("https://ifarchive.org/if-archive/games/zcode/zdungeon.z5");
    expect(resolveDownloadUrl("https://ifarchive.org/x", policy)).toBe("https://ifarchive.org/x");
    expect(resolveDownloadUrl("http://sub.ifarchive.org/x", policy)).toBeNull();
    expect(resolveDownloadUrl("http://evil.example/x", policy)).toBeNull();
    expect(resolveDownloadUrl("file:///etc/passwd", policy)).toBeNull();
  });

  it("downloadRejection clasifica las opciones no descargables", () => {
    const base = { title: null, format: "z-code", isGame: true, url: "https://ifarchive.org/x" };
    expect(downloadRejection(base, policy)).toBeNull();
    expect(downloadRejection({ ...base, isGame: false }, policy)).toBe("not_playable");
    expect(downloadRejection({ ...base, format: "glulx" }, policy)).toBe("not_z_code");
    expect(downloadRejection({ ...base, format: null }, policy)).toBe("not_z_code");
    expect(downloadRejection({ ...base, url: "https://evil.example/x" }, policy)).toBe(
      "host_not_allowed",
    );
    // Variantes del formato declaradas por IFDB se aceptan.
    expect(downloadRejection({ ...base, format: "Z-Machine" }, policy)).toBeNull();
    expect(downloadRejection({ ...base, format: "z_code" }, policy)).toBeNull();
    // Variantes reales de IFDB con host www./http (relax-ifdb-download-policy, D3 y D5).
    expect(downloadRejection({ ...base, format: "zcode" }, policy)).toBeNull();
    expect(
      downloadRejection(
        {
          ...base,
          format: "zcode",
          url: "http://www.ifarchive.org/if-archive/games/zcode/zdungeon.z5",
        },
        policy,
      ),
    ).toBeNull();
  });

  it("fetchStoryFile devuelve el fichero dentro del tope", async () => {
    const bytes = zStoryBytes();
    const doFetch = vi.fn(async () => new Response(new Uint8Array(bytes)));
    const res = await fetchStoryFile("https://ifarchive.org/x", policy, doFetch as typeof fetch);
    expect(res.equals(bytes)).toBe(true);
  });

  it("fetchStoryFile aborta si el content-length declarado supera el tope", async () => {
    const doFetch = vi.fn(
      async () =>
        new Response(new Uint8Array(zStoryBytes()), { headers: { "content-length": "999999" } }),
    );
    await expect(
      fetchStoryFile("https://ifarchive.org/x", policy, doFetch as typeof fetch),
    ).rejects.toThrow(/tamaño máximo/);
  });

  it("fetchStoryFile aborta al superar el tope recibiendo el cuerpo", async () => {
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(3000));
        c.enqueue(new Uint8Array(3000));
      },
    });
    const doFetch = vi.fn(async () => new Response(stream));
    await expect(
      fetchStoryFile("https://ifarchive.org/x", policy, doFetch as typeof fetch),
    ).rejects.toThrow(/tamaño máximo/);
  });

  it("fetchStoryFile sigue redirecciones dentro de la allowlist", async () => {
    const bytes = zStoryBytes();
    const doFetch = vi.fn(async (url: string | URL | Request) => {
      if (String(url) === "https://ifarchive.org/x") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://ifarchive.org/y" },
        });
      }
      return new Response(new Uint8Array(bytes));
    });
    const res = await fetchStoryFile("https://ifarchive.org/x", policy, doFetch as typeof fetch);
    expect(res.equals(bytes)).toBe(true);
    expect(doFetch).toHaveBeenCalledTimes(2);
  });

  it("fetchStoryFile aborta si la redirección sale de la allowlist", async () => {
    const doFetch = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { location: "https://evil.example/y" } }),
    );
    await expect(
      fetchStoryFile("https://ifarchive.org/x", policy, doFetch as typeof fetch),
    ).rejects.toThrow(/fuera de la allowlist/);
  });

  it("fetchStoryFile descarga por https la URL resuelta (upgrade http/www)", async () => {
    const bytes = zStoryBytes();
    const doFetch = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe("https://ifarchive.org/if-archive/games/zcode/x.z5");
      return new Response(new Uint8Array(bytes));
    });
    const res = await fetchStoryFile(
      "http://www.ifarchive.org/if-archive/games/zcode/x.z5",
      policy,
      doFetch as typeof fetch,
    );
    expect(res.equals(bytes)).toBe(true);
  });

  it("fetchStoryFile upgradea una redirección http dentro de la allowlist", async () => {
    const bytes = zStoryBytes();
    const doFetch = vi.fn(async (url: string | URL | Request) => {
      if (String(url) === "https://ifarchive.org/x") {
        return new Response(null, {
          status: 302,
          headers: { location: "http://www.ifarchive.org/y" },
        });
      }
      return new Response(new Uint8Array(bytes));
    });
    const res = await fetchStoryFile("https://ifarchive.org/x", policy, doFetch as typeof fetch);
    expect(res.equals(bytes)).toBe(true);
    expect(doFetch).toHaveBeenCalledTimes(2);
  });

  it("fetchStoryFile rechaza un estado no-2xx", async () => {
    const doFetch = vi.fn(async () => new Response("", { status: 404 }));
    await expect(
      fetchStoryFile("https://ifarchive.org/x", policy, doFetch as typeof fetch),
    ).rejects.toThrow(/404/);
  });

  it("writeStoryFileAtomically escribe con la extensión de la versión", async () => {
    const res = await writeStoryFileAtomically(dir, "juego", zStoryBytes(6));
    expect(res).toEqual({ fileName: "juego.z6", version: 6 });
    expect(readFileSync(join(dir, "juego.z6")).length).toBe(64);
  });

  it("writeStoryFileAtomically no deja residuo con cabecera inválida", async () => {
    await expect(
      writeStoryFileAtomically(dir, "juego", Buffer.from("esto no es una historia z")),
    ).rejects.toBeInstanceOf(DownloadError);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("importación desde IFDB", () => {
  /** fetch que sirve la ficha y el fichero, registrando las URLs llamadas. */
  function mockFetch(fileBytes: Buffer = zStoryBytes()) {
    const calls: string[] = [];
    const doFetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      calls.push(u);
      if (u.includes("/viewgame")) return jsonResponse(gameJson());
      return new Response(new Uint8Array(fileBytes));
    });
    return { doFetch: doFetch as typeof fetch, calls };
  }

  function depsFor(doFetch: typeof fetch, reload = vi.fn(async () => undefined)): ImportDeps {
    return {
      client: { timeoutMs: 1000, fetch: doFetch },
      policy,
      storiesDir: dir,
      reload,
      fetch: doFetch,
    };
  }

  it("gameIdForTuid deriva un identificador estable en minúsculas", () => {
    expect(gameIdForTuid("ABC123")).toBe("ifdb-abc123");
  });

  it("importa la opción descargable, fija el manifiesto y recarga el catálogo", async () => {
    const { doFetch, calls } = mockFetch();
    const reload = vi.fn(async () => undefined);
    const res = await importGameFromIfdb("abc123", 0, depsFor(doFetch, reload));
    expect(res).toEqual({ gameId: "ifdb-abc123", title: "Mi juego" });
    expect(readdirSync(dir).sort()).toEqual(["catalog.json", "ifdb-abc123.z5"]);
    const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
      stories: unknown[];
    };
    expect(manifest.stories).toEqual([
      { file: "ifdb-abc123.z5", gameId: "ifdb-abc123", title: "Mi juego" },
    ]);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(calls.some((u) => u.includes("ifarchive.org"))).toBe(true);
  });

  it("rechaza un índice de enlace inexistente sin descargar", async () => {
    const { doFetch, calls } = mockFetch();
    await expect(importGameFromIfdb("abc123", 5, depsFor(doFetch))).rejects.toMatchObject({
      name: "ImportRejection",
      reason: "unknown_link",
    });
    expect(calls.filter((u) => u.includes("ifarchive.org"))).toEqual([]);
  });

  it("rechaza una opción no jugable", async () => {
    const game = {
      ...gameJson(),
      ifdb: {
        tuid: "abc123",
        downloads: { links: [{ url: "https://ifarchive.org/x", isGame: false, format: "z-code" }] },
      },
    };
    const fetchGame = vi.fn(async () => jsonResponse(game));
    const err = await importGameFromIfdb("abc123", 0, depsFor(fetchGame as typeof fetch)).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ImportRejection);
    expect((err as ImportRejection).reason).toBe("not_playable");
  });

  it("una segunda importación del mismo juego no duplica ni recarga", async () => {
    const { doFetch } = mockFetch();
    writeFileSync(join(dir, "ifdb-abc123.z5"), zStoryBytes());
    writeFileSync(join(dir, "catalog.json"), JSON.stringify({ stories: [] }));
    const reload = vi.fn(async () => undefined);
    const res = await importGameFromIfdb("abc123", 0, depsFor(doFetch, reload));
    expect(res.gameId).toBe("ifdb-abc123");
    expect(reload).not.toHaveBeenCalled();
    expect(readFileSync(join(dir, "catalog.json"), "utf8")).toBe(JSON.stringify({ stories: [] }));
  });

  it("conserva las entradas previas del manifiesto al importar", async () => {
    writeFileSync(
      join(dir, "catalog.json"),
      JSON.stringify({ stories: [{ file: "aisle.z5", gameId: "aisle", title: "Aisle" }] }),
    );
    const { doFetch } = mockFetch();
    await importGameFromIfdb("abc123", 0, depsFor(doFetch));
    const manifest = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) as {
      stories: Array<{ gameId: string }>;
    };
    expect(manifest.stories.map((s) => s.gameId).sort()).toEqual(["aisle", "ifdb-abc123"]);
  });

  it("un manifiesto ilegible aborta la importación sin escribir el fichero", async () => {
    writeFileSync(join(dir, "catalog.json"), "{ roto");
    const { doFetch } = mockFetch();
    await expect(importGameFromIfdb("abc123", 0, depsFor(doFetch))).rejects.toBeInstanceOf(
      DownloadError,
    );
    expect(readdirSync(dir)).toEqual(["catalog.json"]);
  });
});

describe("cola serializada de importaciones", () => {
  it("ejecuta las tareas en orden aunque la primera tarde", async () => {
    const queue = createSerialQueue();
    const order: string[] = [];
    await Promise.all([
      queue.run(async () => {
        await new Promise((r) => setTimeout(r, 20));
        order.push("primera");
      }),
      queue.run(async () => {
        order.push("segunda");
      }),
    ]);
    expect(order).toEqual(["primera", "segunda"]);
  });

  it("un fallo de una tarea no rompe la cola", async () => {
    const queue = createSerialQueue();
    await expect(
      queue.run(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(queue.run(async () => "ok")).resolves.toBe("ok");
  });
});
