/**
 * Rutas IFDB (add-ifdb-download): búsqueda, ficha con opciones de descarga y descarga segura.
 * Todas exigen sesión autenticada; la descarga además exige permisos de administración
 * (admin-only-ifdb-download), pues importa al catálogo global. La descarga se referencia por el
 * índice de la opción dentro de la ficha de IFDB: el servidor nunca acepta URLs de ficheros del
 * cliente (D2).
 */
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type {
  ErrorBody,
  IfdbDownloadResult,
  IfdbGame,
  IfdbSearchResultsView,
} from "@frotzia/shared";
import type { AuthDeps } from "../auth/login.js";
import { authenticate, requireAdmin } from "./auth-routes.js";
import { IfdbError, getIfdbGame, searchIfdbGames, type IfdbClientOptions } from "../ifdb/client.js";
import { DownloadError, downloadRejection, type DownloadPolicy } from "../ifdb/download.js";
import { ImportRejection, createSerialQueue, importGameFromIfdb } from "../ifdb/importer.js";
import type { ManifestQueue } from "../game/manifest.js";
import { parseOrReply } from "./reply-helpers.js";

export interface IfdbRouteDeps {
  /** Cliente de IFDB: timeout y fetch inyectable (producción usa fetch global). */
  readonly client: IfdbClientOptions;
  readonly policy: DownloadPolicy;
  readonly storiesDir: string;
  /** Recarga el catálogo vivo tras una importación exitosa (D5). */
  readonly reloadCatalog: () => Promise<void>;
  /** Cola de escritura del manifiesto compartida con la curaduría de descripciones; sin ella, privada. */
  readonly queue?: ManifestQueue;
  readonly auth: AuthDeps & { publicOrigin: string };
}

const tuidSchema = z
  .string()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9]+$/, "TUID no válido");
const searchSchema = z.object({ q: z.string().trim().min(1).max(200) });
const downloadSchema = z.object({
  tuid: tuidSchema,
  link: z.number().int().min(0),
});

/** Traduce los errores del módulo IFDB a respuestas HTTP explícitas. */
function ifdbErrorReply(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof IfdbError) {
    const error =
      err.code === "upstream_unavailable" ? "ifdb_unavailable" : "ifdb_invalid_response";
    return reply.code(502).send({ error, message: err.message } satisfies ErrorBody);
  }
  if (err instanceof ImportRejection) {
    return reply
      .code(400)
      .send({ error: "not_downloadable", message: err.message } satisfies ErrorBody);
  }
  if (err instanceof DownloadError) {
    return reply
      .code(422)
      .send({ error: "download_failed", message: err.message } satisfies ErrorBody);
  }
  throw err;
}

export function registerIfdbRoutes(app: FastifyInstance, deps: IfdbRouteDeps): void {
  const auth = authenticate(deps.auth);
  // Las importaciones se serializan: una descarga a la vez (D5). La cola se comparte con la
  // curaduría de descripciones cuando index.ts inyecta una instancia común.
  const queue = deps.queue ?? createSerialQueue();

  app.get<{ Querystring: { q?: string } }>(
    "/ifdb/search",
    { preHandler: auth },
    async (req, reply) => {
      const parsed = parseOrReply(searchSchema, req.query, reply, {
        code: "invalid_request",
        message: "término de búsqueda no válido",
      });
      if (!parsed.ok) return reply;
      try {
        const results = await searchIfdbGames(parsed.data.q, deps.client);
        return reply.send({ results } satisfies IfdbSearchResultsView);
      } catch (err) {
        return ifdbErrorReply(err, reply);
      }
    },
  );

  app.get<{ Params: { tuid: string } }>(
    "/ifdb/games/:tuid",
    { preHandler: auth },
    async (req, reply) => {
      const params = parseOrReply(tuidSchema, req.params.tuid, reply, {
        code: "invalid_request",
        message: "TUID no válido",
      });
      if (!params.ok) return reply;
      try {
        const game = await getIfdbGame(params.data, deps.client);
        // La ficha expone cada opción con su URL (para las referencias externas) y si el servidor
        // puede descargarla según la política (isGame, formato Z-code y allowlist).
        return reply.send({
          tuid: game.tuid,
          title: game.title,
          author: game.author,
          format: game.format,
          // La descripción bibliográfica solo viaja cuando IFDB la declara (admin-game-curation).
          ...(game.description !== undefined ? { description: game.description } : {}),
          // Metadatos enriquecidos (enrich-ifdb-data): null explícito cuando IFDB no los declara.
          series: game.series,
          firstPublished: game.firstPublished,
          genre: game.genre,
          language: game.language,
          tags: game.tags,
          coverArtUrl: game.coverArtUrl,
          rating: game.rating,
          ratingCount: game.ratingCount,
          downloads: game.downloads.map((d) => ({
            title: d.title,
            format: d.format,
            url: d.url,
            downloadable: downloadRejection(d, deps.policy) === null,
          })),
        } satisfies IfdbGame);
      } catch (err) {
        return ifdbErrorReply(err, reply);
      }
    },
  );

  app.post<{ Body: unknown }>(
    "/ifdb/download",
    { preHandler: [auth, requireAdmin] },
    async (req, reply) => {
      const body = parseOrReply(downloadSchema, req.body, reply, {
        code: "invalid_request",
        message: "petición no válida",
      });
      if (!body.ok) return reply;
      try {
        const imported = await queue.run(() =>
          importGameFromIfdb(body.data.tuid, body.data.link, {
            client: deps.client,
            policy: deps.policy,
            storiesDir: deps.storiesDir,
            reload: deps.reloadCatalog,
            fetch: deps.client.fetch,
          }),
        );
        return reply.code(200).send(imported satisfies IfdbDownloadResult);
      } catch (err) {
        return ifdbErrorReply(err, reply);
      }
    },
  );
}
