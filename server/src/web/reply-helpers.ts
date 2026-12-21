/**
 * Ayudas de respuesta HTTP compartidas por los ficheros de rutas: validación de esquema → 400,
 * 404 de juego desconocido, secuencia SSE de turno/edición, curaduría de campos del manifiesto y
 * resolución común de entrada. Las respuestas son idénticas a las históricas: mismos códigos,
 * cuerpos y mensajes.
 */
import type { FastifyReply } from "fastify";
import { z } from "zod";
import type { ErrorBody, GameDescriptionResult, GameIntroInputsResult } from "@frotzia/shared";
import {
  ManifestError,
  findManifestEntryIndex,
  readManifestStories,
  writeManifestStories,
  type ManifestQueue,
} from "../game/manifest.js";
import { chunkText, sleep, STREAM_REPLAY_DELAY_MS } from "./intro-stream.js";
import { resolveInput, type ResolveInputResult } from "../lang/resolve-input.js";
import { sessionNormalizationEnabled, type PlaySessionDoc } from "../store/repositories.js";
import type { LlmProvider } from "../llm/provider.js";
import type { EffectiveSettings } from "../settings/index.js";

/** Respuesta de una operación de partida: estado HTTP y cuerpo. */
export type Reply = { status: number; body: Record<string, unknown> };

/** Resultado discriminado de `parseOrReply`: éxito con datos, o 400 ya enviado. */
export type ParseResult<T> = { readonly ok: true; readonly data: T } | { readonly ok: false };

/**
 * Valida `value` con `schema`; si es correcto devuelve los datos y si no envía el 400 con el
 * código y mensaje indicados. El llamador detiene el handler cuando `ok` es falso
 * (`if (!parsed.ok) return reply;`).
 */
export function parseOrReply<T>(
  schema: z.ZodType<T>,
  value: unknown,
  reply: FastifyReply,
  error: { readonly code: string; readonly message: string },
): ParseResult<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    reply.code(400).send({ error: error.code, message: error.message } satisfies ErrorBody);
    return { ok: false };
  }
  return { ok: true, data: parsed.data };
}

/** 404 compartido de los juegos que no están en el catálogo. */
export function unknownGameReply(reply: FastifyReply): FastifyReply {
  return reply
    .code(404)
    .send({ error: "unknown_game", message: "juego no encontrado" } satisfies ErrorBody);
}

/** Abre una respuesta text/event-stream y devuelve el emisor de eventos. */
export function startSse(reply: FastifyReply) {
  reply.hijack();
  reply.raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  return {
    send(event: string, data: unknown) {
      reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    end() {
      reply.raw.end();
    },
  };
}

export type SseEmitter = ReturnType<typeof startSse>;

/** Reproduce la salida final en trozos como eventos `token` (streaming visible sin LLM). */
export async function replayChunks(sse: SseEmitter, text: string): Promise<void> {
  for (const chunk of chunkText(text)) {
    sse.send("token", { text: chunk });
    await sleep(STREAM_REPLAY_DELAY_MS);
  }
}

/**
 * Secuencia SSE compartida por turno y edición (10.2, fix-edit-turn-parity D2): token mientras
 * se estiliza; al terminar, `turn` + `final` (validado o RAW) o `error` con el estado HTTP que
 * se habría respondido (D4). Sin LLM no hay deltas: `replayOf` declara el texto a reproducir en
 * trozos cuando no hubo tokens (el evento final sustituye el provisional).
 */
export async function streamTurnReply(
  reply: FastifyReply,
  run: (onToken: (text: string) => void) => Promise<Reply>,
  replayOf: (body: Record<string, unknown>) => string | undefined,
): Promise<FastifyReply> {
  const sse = startSse(reply);
  let sentTokens = false;
  try {
    const result = await run((text) => {
      sentTokens = true;
      sse.send("token", { text });
    });
    if (result.status === 200) {
      const replay = replayOf(result.body);
      if (!sentTokens && replay !== undefined) await replayChunks(sse, replay);
      sse.send("turn", result.body);
      sse.send("final", result.body);
    } else {
      // El evento error lleva el estado HTTP que se habría respondido: el cliente distingue
      // ocupación real de cualquier otro fallo.
      sse.send("error", { ...result.body, status: result.status });
    }
  } catch {
    sse.send("error", { error: "internal", message: "error interno", status: 500 });
  }
  sse.end();
  return reply;
}

/** Parámetros de la curaduría de un campo del manifiesto. `field` discrimina el tipo de `value`. */
export type CurationParams = {
  readonly queue: ManifestQueue;
  readonly storiesDir: string;
  readonly reloadCatalog: () => Promise<void>;
  readonly gameId: string;
  /** Nombre del fichero de la historia (basename de su ruta absoluta del catálogo). */
  readonly fileName: string;
  /** Etiqueta del registro de fallo (difiere del nombre del campo en la descripción). */
  readonly logLabel: string;
} & (
  | { readonly field: "description"; readonly value: string }
  | { readonly field: "introInputs"; readonly value: readonly string[] }
);

/**
 * Curaduría genérica de un campo del manifiesto (admin-game-curation / admin-game-intro-inputs):
 * cola de escritura serializada, lectura, fusión de la entrada conservando el resto de sus
 * campos, escritura atómica y recarga del catálogo vivo. Un valor vacío borra la declaración.
 * Ante un fallo de manifiesto responde 500 `manifest_error` (el log es la única constancia sin
 * logger de Fastify); en éxito responde `{ gameId, [campo]: valor | null }`.
 */
export async function curateManifestField(
  reply: FastifyReply,
  p: CurationParams,
): Promise<FastifyReply> {
  const empty = p.field === "description" ? p.value === "" : p.value.length === 0;
  try {
    await p.queue.run(async () => {
      const stories = await readManifestStories(p.storiesDir);
      const index = findManifestEntryIndex(stories, p.fileName, p.gameId);
      if (index === -1) {
        // Sin entrada previa sólo hace falta escribirla si hay algo que declarar.
        if (!empty)
          await writeManifestStories(p.storiesDir, [
            ...stories,
            { file: p.fileName, [p.field]: p.value },
          ]);
      } else {
        const entry = stories[index];
        const next: Record<string, unknown> =
          typeof entry === "object" && entry !== null
            ? { ...(entry as Record<string, unknown>), file: p.fileName }
            : { file: p.fileName };
        if (empty) delete next[p.field];
        else next[p.field] = p.value;
        await writeManifestStories(
          p.storiesDir,
          stories.map((s, i) => (i === index ? next : s)),
        );
      }
      await p.reloadCatalog();
    });
  } catch (err) {
    // Sin logger de Fastify, este log es la única constancia de un fallo de manifiesto.
    console.error(`[catálogo] curaduría de ${p.logLabel} fallida (${p.gameId}):`, err);
    if (err instanceof ManifestError)
      return reply
        .code(500)
        .send({ error: "manifest_error", message: err.message } satisfies ErrorBody);
    throw err;
  }
  // Ramas explícitas por campo: cada respuesta se tipa con su contrato (el valor vacío borra la
  // declaración y viaja como null).
  return p.field === "description"
    ? reply.send({
        gameId: p.gameId,
        description: p.value === "" ? null : p.value,
      } satisfies GameDescriptionResult)
    : reply.send({
        gameId: p.gameId,
        introInputs: p.value.length === 0 ? null : p.value,
      } satisfies GameIntroInputsResult);
}

/**
 * Resolución común de entrada de turno y edición (fix-edit-input-translation D1): los mismos
 * ocho argumentos en ambos flujos; lo reejecutado es el comando resuelto.
 */
export function resolveInputCommon(
  deps: {
    readonly maxInputChars: number;
    readonly translatorFor: (
      userId: string,
      settings: EffectiveSettings,
    ) => Pick<LlmProvider, "translate">;
  },
  session: PlaySessionDoc,
  gameLanguage: string | null,
  input: string,
  settings: EffectiveSettings,
): Promise<ResolveInputResult> {
  return resolveInput({
    rawInput: input,
    playerLanguage: session.playerLanguage,
    gameLanguage: { code: gameLanguage },
    recentOutput: "",
    maxInputChars: deps.maxInputChars,
    confidenceThreshold: settings.thresholds.inputTranslationConfidence,
    translator: deps.translatorFor(session.userId, settings),
    normalizationEnabled: sessionNormalizationEnabled(session),
  });
}
