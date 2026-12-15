/**
 * Pool de procesos de partida: un recurso por sessionId, con límites global y por usuario,
 * desalojo del inactivo más antiguo, barrido por inactividad y lock por partida.
 * Genérico: no conoce dfrotz, solo el contrato dispose().
 */

export interface PooledResource {
  dispose(): Promise<void>;
}

export interface PoolLimits {
  readonly maxGlobal: number;
  readonly maxPerUser: number;
  readonly idleTimeoutMs: number;
}

/** No hay capacidad: nada inactivo que liberar. Corresponde a 503 (global) o 429 (usuario). */
export class PoolBusyError extends Error {
  readonly code: "global_limit" | "user_limit";
  constructor(code: "global_limit" | "user_limit") {
    super(
      code === "global_limit"
        ? "no hay capacidad global de procesos"
        : "el usuario alcanzó su límite de procesos",
    );
    this.name = "PoolBusyError";
    this.code = code;
  }
}

/** La partida ya tiene una operación en curso. Corresponde a 409. */
export class SessionBusyError extends Error {
  constructor() {
    super("la partida tiene una operación en curso");
    this.name = "SessionBusyError";
  }
}

/** La partida no existe en el pool para ese usuario. */
export class SessionNotFoundError extends Error {
  constructor() {
    super("partida no encontrada");
    this.name = "SessionNotFoundError";
  }
}

interface Entry<T> {
  readonly userId: string;
  value: T | undefined;
  creating: boolean;
  busy: boolean;
  lastUsed: number;
}

export class ProcessPool<T extends PooledResource> {
  private readonly entries = new Map<string, Entry<T>>();
  private readonly limits: PoolLimits;
  private readonly now: () => number;

  constructor(limits: PoolLimits, now: () => number = () => Date.now()) {
    this.limits = limits;
    this.now = now;
  }

  get size(): number {
    return this.entries.size;
  }

  countForUser(userId: string): number {
    let n = 0;
    for (const e of this.entries.values()) if (e.userId === userId) n++;
    return n;
  }

  /**
   * Ejecuta fn con el recurso de la partida, creándolo si no existe. Solo una operación
   * por partida: si ya hay una en curso se rechaza con SessionBusyError.
   */
  async run<R>(
    sessionId: string,
    userId: string,
    create: () => Promise<T>,
    fn: (value: T) => Promise<R>,
  ): Promise<R> {
    const entry = await this.ensure(sessionId, userId, create);
    if (entry.busy) throw new SessionBusyError();
    entry.busy = true;
    try {
      return await fn(entry.value as T);
    } finally {
      entry.busy = false;
      entry.lastUsed = this.now();
    }
  }

  /** Termina y elimina la partida (p. ej. al borrarla). */
  async remove(sessionId: string, userId: string): Promise<void> {
    const entry = this.entries.get(sessionId);
    if (!entry || entry.userId !== userId) return;
    if (entry.busy || entry.creating) throw new SessionBusyError();
    this.entries.delete(sessionId);
    await entry.value?.dispose();
  }

  /** Termina los procesos inactivos más tiempo que el límite. Devuelve cuántos terminó. */
  async sweep(): Promise<number> {
    const cutoff = this.now() - this.limits.idleTimeoutMs;
    const expired = [...this.entries.entries()].filter(
      ([, e]) => !e.busy && !e.creating && e.lastUsed <= cutoff,
    );
    for (const [id] of expired) {
      await this.evict(id);
    }
    return expired.length;
  }

  /** Termina todos los procesos que no estén en curso (apagado ordenado). */
  async disposeAll(): Promise<void> {
    for (const [id, e] of [...this.entries.entries()]) {
      if (e.busy || e.creating) continue;
      await this.evict(id);
    }
  }

  private async ensure(
    sessionId: string,
    userId: string,
    create: () => Promise<T>,
  ): Promise<Entry<T>> {
    const existing = this.entries.get(sessionId);
    if (existing) {
      if (existing.userId !== userId) throw new SessionNotFoundError();
      if (existing.creating) throw new SessionBusyError();
      return existing;
    }

    if (this.countForUser(userId) >= this.limits.maxPerUser) {
      const freed = await this.evictOldestIdle((e) => e.userId === userId);
      if (!freed) throw new PoolBusyError("user_limit");
    }
    if (this.entries.size >= this.limits.maxGlobal) {
      const freed = await this.evictOldestIdle(() => true);
      if (!freed) throw new PoolBusyError("global_limit");
    }

    // Se reserva la plaza antes de crear, para que las creaciones concurrentes cuenten.
    const entry: Entry<T> = {
      userId,
      value: undefined,
      creating: true,
      busy: false,
      lastUsed: this.now(),
    };
    this.entries.set(sessionId, entry);
    try {
      entry.value = await create();
    } catch (err) {
      this.entries.delete(sessionId);
      throw err;
    }
    entry.creating = false;
    entry.lastUsed = this.now();
    return entry;
  }

  private async evictOldestIdle(filter: (e: Entry<T>) => boolean): Promise<boolean> {
    let oldestId: string | undefined;
    let oldest = Number.POSITIVE_INFINITY;
    for (const [id, e] of this.entries) {
      if (e.busy || e.creating || !filter(e)) continue;
      if (e.lastUsed < oldest) {
        oldest = e.lastUsed;
        oldestId = id;
      }
    }
    if (oldestId === undefined) return false;
    await this.evict(oldestId);
    return true;
  }

  private async evict(sessionId: string): Promise<void> {
    const entry = this.entries.get(sessionId);
    if (!entry) return;
    this.entries.delete(sessionId);
    await entry.value?.dispose();
  }
}
