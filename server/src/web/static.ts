import { existsSync } from "node:fs";
import { join } from "node:path";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import type { ErrorBody } from "@frotzia/shared";

/** Prefijos que pertenecen a la API: nunca reciben el index.html del cliente. */
const API_PREFIXES = ["/auth", "/me", "/games", "/sessions", "/admin", "/health", "/dev", "/e2e"];

function isApiPath(url: string): boolean {
  const path = url.split("?")[0] ?? "";
  return API_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * Sirve el cliente compilado (client/dist) desde el mismo origen que la API.
 * Las rutas que no son de la API y no son ficheros estáticos devuelven index.html (SPA).
 */
export async function registerClient(app: FastifyInstance, distDir: string): Promise<void> {
  if (!existsSync(join(distDir, "index.html"))) {
    throw new Error(`CLIENT_DIST no contiene index.html: ${distDir}`);
  }
  await app.register(fastifyStatic, { root: distDir, prefix: "/", wildcard: false });
  app.setNotFoundHandler(async (req, reply) => {
    if (req.method === "GET" && !isApiPath(req.url)) {
      return reply.type("text/html; charset=utf-8").sendFile("index.html");
    }
    return reply
      .code(404)
      .send({ error: "not_found", message: "ruta no encontrada" } satisfies ErrorBody);
  });
}
