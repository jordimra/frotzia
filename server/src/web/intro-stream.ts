/**
 * Registro en memoria de los streams de introducción por partida
 * (fix-new-game-startup-and-header-title, D2).
 *
 * La tarea de preparación publica `token` (estilización del turno 0) y el terminal
 * (`final` o `error`). Cada suscriptor recibe el buffer de eventos ya emitidos y
 * después los eventos en vivo; si la preparación ya terminó, el terminal se lee de
 * la base de datos y el registro se descarta (no acumula entradas por partida).
 */

export interface IntroEvent {
  readonly event: "token" | "final" | "error";
  readonly data: Record<string, unknown>;
}

/** Suscriptor de un stream: el emisor le escribe eventos SSE y cierra con `end`. */
export interface IntroSubscriber {
  /** true si el cliente pidió streaming (`stream=1`): recibe la salida en trozos sin tokens. */
  readonly stream: boolean;
  send(event: string, data: unknown): void;
  end(): void;
}

export interface IntroSubscription {
  /** Eventos ya emitidos para la partida, en orden (se reenvían al suscriptor). */
  readonly events: readonly IntroEvent[];
  /** true si ya se emitió el terminal (`final`/`error`): no hay que seguir escuchando. */
  readonly terminalSeen: boolean;
  /** Retira el suscriptor del registro; útil si el llamador decide no mantenerlo. */
  detach(): void;
}

interface IntroRecord {
  readonly events: IntroEvent[];
  readonly subscribers: Set<IntroSubscriber>;
  terminal: IntroEvent | null;
  tokensSent: boolean;
}

export class IntroStreamRegistry {
  private readonly records = new Map<string, IntroRecord>();

  /**
   * Adjunta `sub` a la partida de forma atómica: devuelve el snapshot del buffer y si ya hay
   * terminal. Con `terminalSeen === false` el suscriptor queda enlazado para los eventos
   * en vivo; con `true`, el terminal viaja dentro de `events`.
   */
  subscribe(sid: string, sub: IntroSubscriber): IntroSubscription {
    let record = this.records.get(sid);
    if (!record) {
      record = { events: [], subscribers: new Set(), terminal: null, tokensSent: false };
      this.records.set(sid, record);
    }
    const events = [...record.events];
    const terminalSeen = record.terminal !== null;
    if (!terminalSeen) record.subscribers.add(sub);
    return {
      events,
      terminalSeen,
      detach: () => {
        record.subscribers.delete(sub);
        if (record.subscribers.size === 0 && record.events.length === 0) {
          this.records.delete(sid);
        }
      },
    };
  }

  /**
   * Publica un evento. El terminal entrega la salida en trozos a los suscriptores con
   * streaming activo cuando la estilización no produjo tokens, y descarta el registro:
   * los suscriptores tardíos leerán el terminal de la base de datos.
   */
  async publish(sid: string, ev: IntroEvent): Promise<void> {
    const record = this.records.get(sid);
    if (!record) return;
    record.events.push(ev);
    if (ev.event === "token") {
      record.tokensSent = true;
      for (const sub of [...record.subscribers]) sub.send("token", ev.data);
      return;
    }
    record.terminal = ev;
    this.records.delete(sid);
    const replayText =
      ev.event === "final" && !record.tokensSent
        ? String(ev.data["styledOutput"] ?? ev.data["rawOutput"] ?? "")
        : "";
    for (const sub of [...record.subscribers]) {
      record.subscribers.delete(sub);
      if (sub.stream && replayText !== "") {
        for (const chunk of chunkText(replayText)) {
          sub.send("token", { text: chunk });
          await sleep(STREAM_REPLAY_DELAY_MS);
        }
      }
      sub.send(ev.event, ev.data);
      sub.end();
    }
    record.subscribers.clear();
  }
}

export const STREAM_REPLAY_DELAY_MS = 25;

/** Trozos de texto para reproducir la salida final en streaming (sin LLM). */
export function chunkText(text: string): string[] {
  return text.match(/[\s\S]{1,16}/g) ?? [];
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
