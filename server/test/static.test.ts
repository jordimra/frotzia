import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { registerClient } from "../src/web/static.js";

const apps: Array<{ close: () => Promise<unknown> }> = [];
afterEach(async () => {
  while (apps.length > 0) await apps.pop()?.close();
});

function clientDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "frotzia-client-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>frotzia</title>");
  writeFileSync(join(dir, "assets", "app.js"), "console.log(1)");
  return dir;
}

describe("registerClient (servido del cliente compilado)", () => {
  it("sirve index.html, ficheros estáticos y el fallback SPA, pero no la API", async () => {
    const app = Fastify();
    apps.push(app);
    app.get("/health", async () => ({ ok: true }));
    await registerClient(app, clientDir());

    const root = await app.inject({ method: "GET", url: "/" });
    expect(root.statusCode).toBe(200);
    expect(root.body).toContain("<title>frotzia</title>");

    const asset = await app.inject({ method: "GET", url: "/assets/app.js" });
    expect(asset.statusCode).toBe(200);

    const spa = await app.inject({ method: "GET", url: "/alguna/ruta/del/cliente" });
    expect(spa.statusCode).toBe(200);
    expect(spa.body).toContain("<title>frotzia</title>");

    const api = await app.inject({ method: "GET", url: "/sessions/abc" });
    expect(api.statusCode).toBe(404);
    expect(api.headers["content-type"]).toContain("application/json");

    expect((await app.inject({ method: "GET", url: "/health" })).json()).toEqual({ ok: true });
  });

  it("falla al arrancar si el directorio no contiene index.html", async () => {
    const app = Fastify();
    apps.push(app);
    await expect(
      registerClient(app, mkdtempSync(join(tmpdir(), "frotzia-vacio-"))),
    ).rejects.toThrow("index.html");
  });
});
