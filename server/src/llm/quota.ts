import type { LlmProvider, TranslateContext, TranslationResult } from "./provider.js";

export type LlmLimitReason = "rate_limited" | "budget_exhausted";

/** Se lanza antes de llamar al proveedor: nada sale hacia el LLM cuando se excede un límite. */
export class LlmLimitError extends Error {
  readonly reason: LlmLimitReason;

  constructor(reason: LlmLimitReason) {
    super(`límite de LLM alcanzado: ${reason}`);
    this.name = "LlmLimitError";
    this.reason = reason;
  }
}

/** Almacén de `llmUsage` (un contador por usuario y día). Lo cumple el repositorio. */
export interface UsageStore {
  get(userId: string, day: string): Promise<{ requests: number; tokens: number } | null>;
  add(userId: string, day: string, requests: number, tokens: number): Promise<void>;
}

/**
 * Límites de uso del LLM (add-runtime-settings-dialog): los fija la configuración efectiva de
 * cada petición (override del usuario o defaults del despliegue), no el constructor del cupo.
 */
export interface LlmLimits {
  readonly requestsPerMinute: number;
  readonly dailyTokenBudget: number;
}

export interface LlmQuotaOptions {
  readonly usage: UsageStore;
  readonly now?: () => Date;
}

const MINUTE_MS = 60_000;

/**
 * Límites de uso del LLM (8.5): token bucket por usuario en memoria (capacidad = peticiones por
 * minuto) y presupuesto diario de tokens en `llmUsage`. El bucket es por proceso; el presupuesto
 * diario es persistente. Los límites se pasan en cada llamada porque pueden variar por usuario.
 */
export class LlmQuota {
  private readonly buckets = new Map<string, { tokens: number; updatedAt: number }>();

  constructor(private readonly opts: LlmQuotaOptions) {}

  /** Comprueba ambos límites y devuelve el día contable; lanza LlmLimitError si alguno se excede. */
  async acquire(userId: string, limits: LlmLimits): Promise<{ day: string }> {
    const now = this.opts.now?.() ?? new Date();
    if (!this.takeToken(userId, now.getTime(), limits.requestsPerMinute))
      throw new LlmLimitError("rate_limited");
    const day = now.toISOString().slice(0, 10);
    const used = await this.opts.usage.get(userId, day);
    if ((used?.tokens ?? 0) >= limits.dailyTokenBudget) {
      throw new LlmLimitError("budget_exhausted");
    }
    return { day };
  }

  /** Registra tokens consumidos por una llamada correcta (llega desde `onUsage` del adaptador). */
  async recordTokens(
    userId: string,
    tokens: number,
    now: Date = this.opts.now?.() ?? new Date(),
  ): Promise<void> {
    await this.opts.usage.add(userId, now.toISOString().slice(0, 10), 0, tokens);
  }

  /** Registra una petición consumida. */
  async record(userId: string, day: string, tokens: number): Promise<void> {
    await this.opts.usage.add(userId, day, 1, tokens);
  }

  /**
   * Envuelve un traductor: aplica los límites antes de llamarlo y registra la petición después.
   * Un fallo del proveedor también cuenta como petición consumida.
   */
  guard(
    userId: string,
    translator: Pick<LlmProvider, "translate">,
    limits: LlmLimits,
  ): Pick<LlmProvider, "translate"> {
    return {
      translate: async (input: string, ctx: TranslateContext): Promise<TranslationResult> => {
        const { day } = await this.acquire(userId, limits);
        try {
          return await translator.translate(input, ctx);
        } finally {
          await this.record(userId, day, 0);
        }
      },
    };
  }

  /** Como guard, para la estilización: mismos límites y registro de la petición. Reenvía el
   * callback de streaming al proveedor envuelto (fix-styling-stream-and-validator, D1). */
  guardStyle(
    userId: string,
    styler: Pick<LlmProvider, "styleTurn">,
    limits: LlmLimits,
  ): Pick<LlmProvider, "styleTurn"> {
    return {
      styleTurn: async (raw, ctx, onToken) => {
        const { day } = await this.acquire(userId, limits);
        try {
          return await styler.styleTurn(raw, ctx, onToken);
        } finally {
          await this.opts.usage.add(userId, day, 1, 0);
        }
      },
    };
  }

  private takeToken(userId: string, nowMs: number, capacity: number): boolean {
    const refillPerMs = capacity / MINUTE_MS;
    const bucket = this.buckets.get(userId) ?? { tokens: capacity, updatedAt: nowMs };
    const refilled = Math.min(capacity, bucket.tokens + (nowMs - bucket.updatedAt) * refillPerMs);
    if (refilled < 1) {
      this.buckets.set(userId, { tokens: refilled, updatedAt: nowMs });
      return false;
    }
    this.buckets.set(userId, { tokens: refilled - 1, updatedAt: nowMs });
    return true;
  }
}
