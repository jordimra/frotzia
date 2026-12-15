/**
 * Wrapper de un intérprete Z-machine por stdin/stdout (dfrotz en modo dumb).
 * Sin shell: el proceso se lanza con spawn y argumentos explícitos.
 *
 * Protocolo:
 * - El intérprete escribe texto y termina cada turno con el prompt ">" al principio de línea.
 * - Un turno termina en: prompt (normal), quiescencia (sin datos durante un tiempo, para
 *   juegos sin prompt) o timeout duro (se mata el proceso).
 * - La salida se consume completa aunque supere el máximo: así el protocolo no se desincroniza.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { StringDecoder } from "node:string_decoder";

export interface InterpreterSpec {
  readonly command: string;
  readonly args: readonly string[];
  /** Directorio de trabajo del proceso (los saves usan "-R ." desde su propio directorio). */
  readonly cwd?: string;
}

export interface InterpreterLimits {
  readonly turnTimeoutMs: number;
  readonly turnQuiescenceMs: number;
  readonly maxOutputChars: number;
}

export type TurnEndReason = "prompt" | "quiescence";

export interface TurnResult {
  readonly output: string;
  readonly endReason: TurnEndReason;
  readonly truncated: boolean;
}

export type InterpreterErrorCode =
  "spawn_failed" | "timeout" | "exited" | "busy" | "closed" | "invalid_input";

export class InterpreterError extends Error {
  readonly code: InterpreterErrorCode;
  readonly partialOutput: string;

  constructor(code: InterpreterErrorCode, message: string, partialOutput = "") {
    super(message);
    this.name = "InterpreterError";
    this.code = code;
    this.partialOutput = partialOutput;
  }
}

/** Prompt de dfrotz: ">" al inicio del flujo o tras un salto de línea. Se mira sobre las dos últimas letras. */
const PROMPT_TAIL = /(^|\n)>$/;
const MAX_STDERR_CHARS = 4096;

interface PendingTurn {
  readonly resolve: (r: TurnResult) => void;
  readonly reject: (e: InterpreterError) => void;
  readonly hardTimer: NodeJS.Timeout;
  quiescenceTimer: NodeJS.Timeout | undefined;
  readonly chunks: string[];
  /** Últimos dos caracteres de todo el flujo del turno, para detectar el prompt aunque se trunque. */
  tail: string;
  kept: number;
  truncated: boolean;
}

export class Interpreter {
  private readonly proc: ChildProcessWithoutNullStreams;
  private readonly decoder = new StringDecoder("utf8");
  private readonly limits: InterpreterLimits;
  private pending: PendingTurn | undefined;
  private closed = false;
  /** True si el último turno terminó por quiescencia: el prompt aún puede llegar tarde. */
  private unsynced = false;
  private stderrTail = "";
  private readonly exitPromise: Promise<void>;

  private constructor(proc: ChildProcessWithoutNullStreams, limits: InterpreterLimits) {
    this.proc = proc;
    this.limits = limits;
    this.exitPromise = new Promise<void>((resolve) => {
      proc.once("exit", () => {
        this.closed = true;
        this.fail(
          new InterpreterError(
            "exited",
            "el intérprete terminó durante un turno",
            this.partialText(),
          ),
        );
        resolve();
      });
    });
    proc.stdout.on("data", (chunk: Buffer) => this.onData(this.decoder.write(chunk)));
    proc.stderr.on("data", (chunk: Buffer) => {
      this.stderrTail = (this.stderrTail + chunk.toString("utf8")).slice(-MAX_STDERR_CHARS);
    });
  }

  /** Lanza el intérprete y consume la introducción hasta el primer prompt. */
  static async start(
    spec: InterpreterSpec,
    limits: InterpreterLimits,
  ): Promise<{ interpreter: Interpreter; intro: TurnResult }> {
    const proc = await new Promise<ChildProcessWithoutNullStreams>((resolve, reject) => {
      const child = spawn(spec.command, [...spec.args], {
        shell: false,
        stdio: ["pipe", "pipe", "pipe"],
        ...(spec.cwd === undefined ? {} : { cwd: spec.cwd }),
      });
      child.once("spawn", () => resolve(child));
      child.once("error", (err) =>
        reject(
          new InterpreterError("spawn_failed", `no se pudo lanzar el intérprete: ${err.message}`),
        ),
      );
    });
    const interpreter = new Interpreter(proc, limits);
    const intro = await interpreter.awaitTurn(null);
    return { interpreter, intro };
  }

  get isClosed(): boolean {
    return this.closed;
  }

  get stderr(): string {
    return this.stderrTail;
  }

  /** Envía una línea y devuelve la salida del turno. Un turno cada vez. */
  async send(line: string): Promise<TurnResult> {
    if (this.closed) throw new InterpreterError("closed", "el intérprete ya está cerrado");
    if (this.pending) throw new InterpreterError("busy", "ya hay un turno en curso");
    if (/[\r\n]/.test(line))
      throw new InterpreterError("invalid_input", "la entrada debe ser una única línea");
    if (this.unsynced) {
      // Vacía la salida tardía del turno anterior (descartada) hasta su prompt antes de escribir.
      const drained = await this.awaitTurn(null, true);
      this.unsynced = drained.endReason === "quiescence";
    }
    return this.awaitTurn(line);
  }

  /** Termina el proceso (SIGKILL) y espera a su cierre. */
  async kill(): Promise<void> {
    if (!this.closed) this.proc.kill("SIGKILL");
    await this.exitPromise;
  }

  /**
   * Un turno. armAtStart arma la quiescencia desde el principio: se usa al vaciar salida tardía,
   * porque si no llega nada el turno debe terminar y no esperar al timeout duro.
   */
  private awaitTurn(line: string | null, armAtStart = false): Promise<TurnResult> {
    return new Promise<TurnResult>((resolve, reject) => {
      const hardTimer = setTimeout(() => {
        const partial = this.partialText();
        this.clearPending();
        this.proc.kill("SIGKILL");
        reject(
          new InterpreterError(
            "timeout",
            `el turno superó ${this.limits.turnTimeoutMs} ms`,
            partial,
          ),
        );
      }, this.limits.turnTimeoutMs);
      this.pending = {
        resolve,
        reject,
        hardTimer,
        quiescenceTimer: undefined,
        chunks: [],
        tail: "",
        kept: 0,
        truncated: false,
      };
      if (armAtStart) this.armQuiescence(this.pending);
      if (line !== null) this.proc.stdin.write(`${line}\n`);
    });
  }

  private onData(text: string): void {
    const turn = this.pending;
    if (!turn || text.length === 0) return;

    const room = this.limits.maxOutputChars - turn.kept;
    if (text.length > room) turn.truncated = true;
    if (room > 0) {
      const kept = text.slice(0, room);
      turn.chunks.push(kept);
      turn.kept += kept.length;
    }

    turn.tail = (turn.tail + text).slice(-2);
    this.armQuiescence(turn);
    if (PROMPT_TAIL.test(turn.tail)) this.finish("prompt");
  }

  private armQuiescence(turn: PendingTurn): void {
    if (turn.quiescenceTimer) clearTimeout(turn.quiescenceTimer);
    turn.quiescenceTimer = setTimeout(
      () => this.finish("quiescence"),
      this.limits.turnQuiescenceMs,
    );
  }

  private clearPending(): PendingTurn | undefined {
    const turn = this.pending;
    this.pending = undefined;
    if (turn) {
      clearTimeout(turn.hardTimer);
      if (turn.quiescenceTimer) clearTimeout(turn.quiescenceTimer);
    }
    return turn;
  }

  private finish(reason: TurnEndReason): void {
    const turn = this.clearPending();
    if (!turn) return;
    const raw = turn.chunks.join("");
    this.unsynced = reason === "quiescence";
    turn.resolve({
      output: normalizeOutput(raw, reason, turn.truncated),
      endReason: reason,
      truncated: turn.truncated,
    });
  }

  private fail(err: InterpreterError): void {
    const turn = this.clearPending();
    turn?.reject(err);
  }

  private partialText(): string {
    return this.pending ? this.pending.chunks.join("") : "";
  }
}

/**
 * Quita el prompt final (solo si la salida no está truncada, porque entonces el prompt
 * no se guardó) y los espacios sobrantes al final.
 */
export function normalizeOutput(text: string, reason: TurnEndReason, truncated: boolean): string {
  const withoutPrompt = reason === "prompt" && !truncated ? text.replace(/\n?>$/, "") : text;
  return withoutPrompt.replace(/\s+$/, "");
}

/**
 * Argumentos de dfrotz para una historia. -R (acceso a ficheros) se añade en la tarea 2.3.
 * seed fija la semilla aleatoria del juego (-s). Sin ella dfrotz usa la hora, y algunas historias
 * (Advent) eligen salas distintas en cada partida: los tests de integración deben fijarla.
 */
export function dfrotzArgs(storyPath: string, width = 80, seed?: number): string[] {
  const seedArgs = seed === undefined ? [] : ["-s", String(seed)];
  return ["-m", "-w", String(width), ...seedArgs, storyPath];
}

/**
 * Argumentos para el ciclo de save/restore (6.2). El proceso debe lanzarse con cwd = directorio
 * del save: "-R ." y "-L <nombre>" son relativos a ese directorio. Con -R absoluto y nombres
 * largos dfrotz trunca el nombre del save (verificado en docs/dfrotz-notes.md).
 */
export function dfrotzSaveArgs(storyPath: string, loadName?: string, seed?: number): string[] {
  const loadArgs = loadName === undefined ? [] : ["-L", loadName];
  const seedArgs = seed === undefined ? [] : ["-s", String(seed)];
  return ["-m", "-q", "-R", ".", ...seedArgs, ...loadArgs, storyPath];
}

