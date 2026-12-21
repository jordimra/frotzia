/**
 * Orquestador de turno hasta la transacción turno + save (6.3, D5) y estilización (9.3, 9.4).
 *
 * Un turno: enviar la entrada a dfrotz, obtener el save (nombre único en -R), validarlo, estilizar
 * la salida si la partida lo tiene activo y persistir turno + save + glosario + avance de versión
 * en una sola transacción. Si el save falla, el turno no se persiste. Si la estilización falla, el
 * turno se persiste igualmente con la salida cruda y el motivo del fallback. El llamador debe tener
 * el lock de la sesión (D5) mientras dura runTurn.
 *
 * En un juego sin guardado (savesSupported = false) no se escribe ningún save: el turno se
 * persiste con su salida y su entrada, y la partida no se puede rehidratar ni deshacer.
 */
import type { MongoClient } from "mongodb";
import { InterpreterError, type Interpreter } from "./interpreter.js";
import { notice, type Notice } from "./notices.js";
import type { ZHeader } from "./zheader.js";
import { saveGame, uniqueSaveName, type SaveFailure } from "../save/save-cycle.js";
import { VersionConflictError, type Repositories } from "../store/repositories.js";
import { runInTransaction } from "../store/transaction.js";
import { resolveNow } from "./now.js";
import type { GlossaryMapping } from "../llm/provider.js";
import { styleRawOutput, type FallbackReason, type StylerOptions } from "../style/styler.js";

/** Proceso vivo de una partida: intérprete y datos del save. */
export interface LiveGame {
  readonly interpreter: Interpreter;
  readonly story: ZHeader;
  readonly saveVerb: string;
  readonly saveDir: string;
  /** false en los juegos que no admiten guardado: no se escriben saves. Por defecto, sí. */
  readonly savesSupported?: boolean;
}

/**
 * Construcción única de `LiveGame` a partir de un proceso arrancado y los datos del juego
 * (restore, reinicio y preparación de la creación). `savesSupported` ausente equivale a true.
 */
export function makeLiveGame(
  started: { readonly interpreter: Interpreter },
  p: {
    readonly story: ZHeader;
    readonly saveVerb: string;
    readonly saveDir: string;
    readonly savesSupported?: boolean | undefined;
  },
): LiveGame {
  return {
    interpreter: started.interpreter,
    story: p.story,
    saveVerb: p.saveVerb,
    saveDir: p.saveDir,
    savesSupported: p.savesSupported !== false,
  };
}

/** Estilización de la partida: proveedor, caché y los idiomas del turno. */
export interface TurnStyling extends StylerOptions {
  readonly uiLanguage: string;
  readonly gameLanguage: string;
}

export interface TurnDeps {
  readonly client: MongoClient;
  readonly repos: Repositories;
  readonly now?: () => Date;
  /** Sin estilización configurada, todos los turnos se entregan en crudo. */
  readonly styling?: TurnStyling;
}

export type TurnOutcome =
  | {
      readonly ok: true;
      readonly turnNumber: number;
      readonly rawOutput: string;
      readonly styledOutput: string | null;
      readonly fallbackReason: FallbackReason | null;
      /** Id del save del turno; null en los juegos sin guardado. */
      readonly saveId: string | null;
      readonly notices: readonly Notice[];
    }
  | {
      readonly ok: false;
      readonly reason: "save_failed";
      readonly detail: SaveFailure;
      readonly rawOutput: string;
      readonly notices: readonly Notice[];
    }
  | {
      readonly ok: false;
      readonly reason: "persist_failed";
      readonly detail: string;
      readonly rawOutput: string;
      readonly notices: readonly Notice[];
    }
  | {
      readonly ok: false;
      readonly reason: "interpreter_failed";
      readonly detail: string;
      readonly notices: readonly Notice[];
    };

/**
 * Turno del usuario: envía la entrada, guarda y persiste si todo va bien. Si el intérprete falla,
 * no hay salida que persistir y el llamador debe reconstruir la partida desde el último save.
 *
 * `input` es el comando enviado a dfrotz; `originalInput` es la entrada del jugador tal como la
 * escribió (saneada), que se registra como entrada del turno aunque el comando difiera
 * (normalización, traducción). Si se omite, la entrada registrada es el propio comando.
 */
export async function runTurn(
  deps: TurnDeps,
  sessionId: string,
  input: string,
  live: LiveGame,
  originalInput?: string,
): Promise<TurnOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) {
    return {
      ok: false,
      reason: "interpreter_failed",
      detail: "partida no encontrada",
      notices: [],
    };
  }

  let played;
  try {
    played = await live.interpreter.send(input);
  } catch (err) {
    const code = err instanceof InterpreterError ? err.code : "";
    const noticeCode =
      code === "timeout" ? "turn_timeout" : code === "exited" ? "process_exited" : "turn_failed";
    return {
      ok: false,
      reason: "interpreter_failed",
      detail: messageOf(err),
      notices: [notice(noticeCode, "error", session.activeTurn)],
    };
  }
  return persistTurn(deps, {
    sessionId,
    expectedVersion: session.version,
    turnNumber: session.activeTurn + 1,
    input,
    ...(originalInput !== undefined ? { originalInput } : {}),
    rawOutput: played.output,
    stylingEnabled: session.stylingEnabled,
    live,
  });
}

/**
 * Turno 0: la intro de la partida (al crearla). Persiste el turno 0 con su save, sin entrada.
 * En los juegos sin guardado persiste el turno 0 sin save.
 */
export async function startGame(
  deps: TurnDeps,
  sessionId: string,
  live: LiveGame,
  intro: string,
): Promise<TurnOutcome> {
  const session = await deps.repos.playSessions.findById(sessionId);
  if (!session) {
    return {
      ok: false,
      reason: "interpreter_failed",
      detail: "partida no encontrada",
      notices: [],
    };
  }
  return persistTurn(deps, {
    sessionId,
    expectedVersion: session.version,
    turnNumber: 0,
    input: "",
    rawOutput: intro,
    stylingEnabled: session.stylingEnabled,
    live,
  });
}

interface PersistArgs {
  readonly sessionId: string;
  readonly expectedVersion: number;
  readonly turnNumber: number;
  /** Comando enviado a dfrotz: se registra como `command` del turno. */
  readonly input: string;
  /** Entrada del jugador registrada como `input`; por defecto, el comando. */
  readonly originalInput?: string;
  readonly rawOutput: string;
  readonly stylingEnabled: boolean;
  readonly live: LiveGame;
}

async function persistTurn(deps: TurnDeps, args: PersistArgs): Promise<TurnOutcome> {
  const now = resolveNow(deps);

  // En un juego sin guardado no hay save: el turno se persiste solo con su salida.
  let bytes: Uint8Array | null = null;
  if (args.live.savesSupported !== false) {
    const save = await saveGame({
      port: args.live.interpreter,
      saveVerb: args.live.saveVerb,
      saveDir: args.live.saveDir,
      fileName: uniqueSaveName(args.sessionId, args.turnNumber),
      story: args.live.story,
    });
    if (!save.ok) {
      return {
        ok: false,
        reason: "save_failed",
        detail: save.reason,
        rawOutput: args.rawOutput,
        notices: [notice("save_failed", "error", args.turnNumber - 1)],
      };
    }
    bytes = save.bytes;
  }

  // Estilización (9.3/9.4): sin partida activa o sin configuración no se llama al proveedor.
  let styledOutput: string | null = null;
  let fallbackReason: FallbackReason | null = null;
  let admitted: GlossaryMapping[] = [];
  if (args.stylingEnabled && deps.styling) {
    const styling = deps.styling;
    const glossary = (await deps.repos.glossary.list(args.sessionId, styling.uiLanguage)).map(
      toMapping,
    );
    const outcome = await styleRawOutput(
      {
        raw: args.rawOutput,
        glossary,
        gameLanguage: styling.gameLanguage,
        uiLanguage: styling.uiLanguage,
      },
      styling,
    );
    styledOutput = outcome.styled;
    fallbackReason = outcome.fallbackReason;
    admitted = [...outcome.admitted];
  }

  try {
    const saveId = await runInTransaction(deps.client, async (session) => {
      let saveId: string | null = null;
      if (bytes !== null) {
        saveId = await deps.repos.saves.insert(
          {
            playSessionId: args.sessionId,
            turnNumber: args.turnNumber,
            data: bytes,
            createdAt: now(),
          },
          session,
        );
      }
      await deps.repos.turns.insert(
        {
          playSessionId: args.sessionId,
          number: args.turnNumber,
          input: args.originalInput ?? args.input,
          command: args.input,
          rawOutput: args.rawOutput,
          ...(styledOutput !== null ? { styledOutput } : {}),
          ...(fallbackReason !== null ? { fallbackReason } : {}),
          ...(saveId !== null ? { saveId } : {}),
          createdAt: now(),
        },
        session,
      );
      for (const m of admitted) {
        await deps.repos.glossary.insertIfAbsent(
          {
            playSessionId: args.sessionId,
            uiLanguage: deps.styling?.uiLanguage ?? "",
            source: m.source,
            target: m.target,
            category: m.category,
            forms: m.forms,
          },
          session,
        );
      }
      await deps.repos.playSessions.advanceVersion(
        args.sessionId,
        args.expectedVersion,
        { activeTurn: args.turnNumber, lastActivityAt: now() },
        session,
      );
      return saveId;
    });
    return {
      ok: true,
      turnNumber: args.turnNumber,
      rawOutput: args.rawOutput,
      styledOutput,
      fallbackReason,
      saveId,
      notices: fallbackReason !== null ? [notice("raw_output", "warning", args.turnNumber)] : [],
    };
  } catch (err) {
    // Persistir falló: el proceso ya avanzó, pero la partida persistida sigue en el turno anterior.
    const detail = err instanceof VersionConflictError ? "version_conflict" : messageOf(err);
    return {
      ok: false,
      reason: "persist_failed",
      detail,
      rawOutput: args.rawOutput,
      notices: [notice("persist_failed", "error", args.turnNumber - 1)],
    };
  }
}

function toMapping(doc: {
  source: string;
  target: string;
  category: string;
  forms: string[];
}): GlossaryMapping {
  return {
    source: doc.source,
    target: doc.target,
    category: doc.category as GlossaryMapping["category"],
    forms: doc.forms,
  };
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
