import { randomUUID } from "node:crypto";
import { Binary, type ClientSession, type Collection, type Db, type Filter } from "mongodb";
import { insertBaseTurn, truncateHistory } from "../game/history.js";
import type {
  LlmSettingsOverride,
  QuotasOverride,
  SettingsOverride,
  ThresholdsOverride,
} from "../settings/resolve.js";

/** Repositorios sobre las colecciones de D4. Cada método acepta una sesión opcional para transacciones. */

export interface UserDoc {
  _id: string;
  provider: string;
  externalId: string;
  name?: string;
  email?: string;
  /** Avatar (URL http(s)) que aporta el perfil del proveedor; se refresca en el login (add-user-avatar). */
  avatarUrl?: string;
  uiLanguage: string;
  isAdmin: boolean;
}

export interface GameDoc {
  _id: string;
  storyPath: string;
  title: string;
  header: { version: number; release: number; serial: string; checksum: number };
  /** code null = idioma aún no determinado (juego pendiente). */
  gameLanguage: { code: string | null; confidence: number; source: string };
  status: string;
  saveVerb: string;
  /** Salida cruda acumulada para detectar el idioma mientras esté pendiente (tope en game-language). */
  detectionText?: string;
  /**
   * Juego deshabilitado (disable-games-from-admin): oculto del catálogo general y sus partidas
   * existen en solo lectura. Ausente o `false` = habilitado.
   */
  disabled?: boolean;
}

/** Estado de preparación de una partida (fix-new-game-startup-and-header-title, D1). */
export type PlaySessionStatus = "creating" | "ready" | "failed";

export interface PlaySessionDoc {
  _id: string;
  userId: string;
  gameId: string;
  playerLanguage: string;
  /**
   * Idioma del juego de la partida (add-session-game-language): `auto` (confía en el idioma del
   * juego) o un código ISO 639-1 elegido por el usuario. Los documentos heredados sin el campo
   * se leen como `auto` (helper `sessionGameLanguage`).
   */
  gameLanguage?: string;
  stylingEnabled: boolean;
  /**
   * Normalización conversacional de la entrada (add-input-normalization, D2). Los documentos
   * heredados sin el campo se leen como `true` (helper `sessionNormalizationEnabled`).
   */
  normalizationEnabled?: boolean;
  activeTurn: number;
  version: number;
  createdAt: Date;
  lastActivityAt: Date;
  /**
   * La partida terminó y no puede continuarse. Solo tiene sentido en los juegos sin guardado:
   * los que tienen save se rehidratan y siguen siendo continuables.
   */
  finished?: boolean;
  /**
   * Preparación de la partida: `creating` mientras se genera la introducción en segundo plano,
   * `ready` cuando el turno 0 está persistido, `failed` si la preparación falló. Los documentos
   * heredados sin este campo se leen como `ready` (helper `sessionStatus`).
   */
  status?: PlaySessionStatus;
  /** Código identificable del error de una preparación fallida (estado `failed`). */
  statusError?: string;
  /**
   * Estado fijado de la partida (redesign-main-layout, D3): las partidas fijadas se agrupan en la
   * subsección «Fijados» del panel lateral. Los documentos heredados sin el campo se leen como
   * `false`.
   */
  pinned?: boolean;
  /**
   * Partida archivada (add-session-archive, D1): las archivadas se agrupan en la subsección
   * «Partidas archivadas» del panel lateral, son de solo lectura y no muestran indicadores de
   * fijado ni de actividad. Los documentos heredados sin el campo se leen como `false`.
   */
  archived?: boolean;
  /**
   * Título personalizado de la partida (redesign-main-layout, D4). Si está ausente, el título
   * efectivo es el del juego del catálogo.
   */
  customTitle?: string;
}

/** Estado de preparación de un documento; los heredados sin el campo son `ready`. */
export function sessionStatus(doc: Pick<PlaySessionDoc, "status">): PlaySessionStatus {
  return doc.status ?? "ready";
}

/** Idioma del juego de la partida; los heredados sin el campo son `auto` (add-session-game-language, D1). */
export function sessionGameLanguage(doc: Pick<PlaySessionDoc, "gameLanguage">): string {
  return doc.gameLanguage ?? "auto";
}

/** Normalización conversacional de la partida; los heredados sin el campo son `true` (add-input-normalization, D2). */
export function sessionNormalizationEnabled(
  doc: Pick<PlaySessionDoc, "normalizationEnabled">,
): boolean {
  return doc.normalizationEnabled !== false;
}

/** Estado fijado de una partida; los documentos heredados sin el campo son `false` (redesign-main-layout, D3). */
export function isSessionPinned(doc: Pick<PlaySessionDoc, "pinned">): boolean {
  return doc.pinned === true;
}

/** Estado archivado de una partida; los documentos heredados sin el campo son `false` (add-session-archive, D1). */
export function isSessionArchived(doc: Pick<PlaySessionDoc, "archived">): boolean {
  return doc.archived === true;
}

/**
 * Título efectivo de una partida (redesign-main-layout, D4): el título personalizado si existe y,
 * si no, el `fallback` indicado (el título del juego del catálogo).
 */
export function sessionTitle(doc: Pick<PlaySessionDoc, "customTitle">, fallback: string): string {
  return doc.customTitle ?? fallback;
}

export interface GlossaryDoc {
  playSessionId: string;
  uiLanguage: string;
  source: string;
  target: string;
  category: string;
  forms: string[];
}

export interface TurnDoc {
  playSessionId: string;
  number: number;
  input: string;
  command: string;
  rawOutput: string;
  styledOutput?: string;
  fallbackReason?: string;
  saveId?: string;
  createdAt: Date;
}

/** Save tal como se almacena: bytes Quetzal opacos en un Binary de BSON. */
export interface SaveDoc {
  _id?: string;
  playSessionId: string;
  turnNumber: number;
  data: Binary;
  createdAt: Date;
}

export interface SaveInput {
  /** Identificador del save; si no se indica, el repositorio genera uno. */
  _id?: string;
  playSessionId: string;
  turnNumber: number;
  data: Uint8Array;
  createdAt: Date;
}

export interface AuthSessionDoc {
  tokenHash: string;
  userId: string;
  csrfToken: string;
  expiresAt: Date;
}

export interface OAuthStateDoc {
  state: string;
  codeVerifier: string;
  provider: string;
  expiresAt: Date;
}

export interface LlmUsageDoc {
  userId: string;
  day: string;
  requests: number;
  tokens: number;
}

/**
 * Ajustes runtime de un usuario (add-runtime-settings-dialog): un documento por usuario
 * (`_id` = userId) con grupos de overrides opcionales. La clave de API es un secreto: nunca se
 * expone en respuestas ni se registra en logs.
 */
export interface UserSettingsDoc {
  _id: string;
  llm?: LlmSettingsOverride;
  thresholds?: ThresholdsOverride;
  quotas?: QuotasOverride;
  updatedAt: Date;
}

/** Otra operación avanzó la partida antes: la versión esperada ya no coincide (guarda optimista, D5). */
export class VersionConflictError extends Error {
  constructor(playSessionId: string, expectedVersion: number) {
    super(`la partida ${playSessionId} no está en la versión ${expectedVersion}`);
    this.name = "VersionConflictError";
  }
}

/** Opciones de sesión sin propiedades undefined (exactOptionalPropertyTypes). */
function sess(session?: ClientSession): { session?: ClientSession } {
  return session ? { session } : {};
}

/**
 * Setter monótono de campo (sin guarda de versión): `updateOne({_id}, {$set: patch})`. El parche
 * se tipa como `Partial<TDoc>`, de modo que nombre de colección y de campo se comprueban en
 * compilación en cada llamada.
 */
async function setField<TDoc extends { _id: string }>(
  collection: Collection<TDoc>,
  id: string,
  patch: Partial<TDoc>,
  session?: ClientSession,
): Promise<void> {
  // La asignación del filtro no se resuelve para TDoc genérico (mapped type diferido del
  // driver): la aserción tipada mantiene la comprobación en cada llamada concreta.
  await collection.updateOne({ _id: id } as Filter<TDoc>, { $set: patch }, sess(session));
}

interface BootstrapDoc {
  _id: string;
  userId?: string;
  claimedAt: Date;
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000;
}

/** Escapa los metacarácteres regex para que la consulta se busque literalmente (add-global-search, D2). */
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Extracto de ~120 caracteres centrado en la primera coincidencia (add-global-search, D2):
 * colapsa saltos de línea y marca con «…» los extremos recortados.
 */
function makeExcerpt(text: string, rx: RegExp, maxLen = 120): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const match = rx.exec(flat);
  if (!match || match.index === undefined) return flat.slice(0, maxLen);
  const end = Math.min(flat.length, match.index + Math.floor(maxLen / 2) + match[0].length);
  const start = Math.max(0, end - maxLen);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}

/**
 * Coincidencia de búsqueda global (add-global-search, D2): partida con su título efectivo y un
 * extracto del primer turno coincidente; el extracto se omite cuando solo coincidió el título.
 */
export interface SessionSearchHit {
  session: PlaySessionDoc;
  /** Título efectivo: el personalizado o el del juego del catálogo. */
  title: string;
  excerpt?: string;
}

export function createRepositories(db: Db) {
  const users = db.collection<UserDoc>("users");
  const games = db.collection<GameDoc>("games");
  const playSessions = db.collection<PlaySessionDoc>("playSessions");
  const turns = db.collection<TurnDoc>("turns");
  const saves = db.collection<SaveDoc>("saves");
  const authSessions = db.collection<AuthSessionDoc>("authSessions");
  const oauthStates = db.collection<OAuthStateDoc>("oauthStates");
  const llmUsage = db.collection<LlmUsageDoc>("llmUsage");
  const settings = db.collection<BootstrapDoc>("settings");
  const userSettings = db.collection<UserSettingsDoc>("userSettings");
  const glossary = db.collection<GlossaryDoc>("glossary");

  /**
   * Avance optimista de la versión de la partida (guarda compartida, D5): aplica `patch` y
   * `version+1` solo si el documento sigue en `expectedVersion`. Si otra operación la avanzó
   * antes, lanza VersionConflictError y no escribe nada.
   */
  async function advanceVersionGuarded(
    id: string,
    expectedVersion: number,
    patch: Partial<Pick<PlaySessionDoc, "activeTurn" | "lastActivityAt">>,
    session?: ClientSession,
  ): Promise<void> {
    const res = await playSessions.updateOne(
      { _id: id, version: expectedVersion },
      { $set: patch, $inc: { version: 1 } },
      sess(session),
    );
    if (res.matchedCount === 0) throw new VersionConflictError(id, expectedVersion);
  }

  // `replaceHistoryWithBase` reutiliza los helpers de historial con este mismo objeto; solo ese
  // método (de firma explícita) lo referencia, así que la inferencia del literal no es circular.
  // history.ts importa aquí solo tipos: no hay ciclo en runtime.
  const repos = {
    users: {
      async findByIdentity(provider: string, externalId: string, session?: ClientSession) {
        return users.findOne({ provider, externalId }, sess(session));
      },
      async findById(id: string, session?: ClientSession) {
        return users.findOne({ _id: id }, sess(session));
      },
      /**
       * Alta o actualización por (proveedor, id externo). Nunca vincula por email. El idioma de
       * interfaz solo se fija en el alta: en logins posteriores lo decide el usuario (7.5).
       */
      async upsertByIdentity(
        provider: string,
        externalId: string,
        fields: { name?: string; email?: string; avatarUrl?: string; uiLanguage: string },
        session?: ClientSession,
      ) {
        const profile: { name?: string; email?: string; avatarUrl?: string } = {};
        if (fields.name !== undefined) profile.name = fields.name;
        if (fields.email !== undefined) profile.email = fields.email;
        if (fields.avatarUrl !== undefined) profile.avatarUrl = fields.avatarUrl;
        const res = await users.findOneAndUpdate(
          { provider, externalId },
          {
            $set: profile,
            $setOnInsert: {
              _id: randomUUID(),
              provider,
              externalId,
              isAdmin: false,
              uiLanguage: fields.uiLanguage,
            },
          },
          { upsert: true, returnDocument: "after", ...sess(session) },
        );
        if (!res) throw new Error("upsert de usuario sin documento");
        return res;
      },
      async setUiLanguage(id: string, uiLanguage: string, session?: ClientSession) {
        await setField(users, id, { uiLanguage }, session);
      },
      async setAdmin(id: string, isAdmin: boolean, session?: ClientSession) {
        await setField(users, id, { isAdmin }, session);
      },
      /** Todos los usuarios (listado de administración), por identificador interno. */
      async list(session?: ClientSession) {
        return users.find({}, sess(session)).sort({ _id: 1 }).toArray();
      },
      async count(session?: ClientSession) {
        return users.countDocuments({}, sess(session));
      },
    },

    games: {
      async upsert(game: GameDoc, session?: ClientSession) {
        await games.replaceOne({ _id: game._id }, game, { upsert: true, ...sess(session) });
      },
      /**
       * Migración única: el arranque anterior fijaba "en" manual en todos los juegos. Devuelve a
       * pendiente los que tienen exactamente esa huella para que se detecte el idioma al jugar.
       */
      async resetFixedEnglish(session?: ClientSession) {
        const res = await games.updateMany(
          {
            "gameLanguage.code": "en",
            "gameLanguage.source": "manual",
            "gameLanguage.confidence": 1,
            status: "confirmed",
          },
          {
            $set: {
              gameLanguage: { code: null, confidence: 0, source: "auto" },
              status: "pending",
            },
          },
          sess(session),
        );
        return res.modifiedCount;
      },
      /**
       * Sincroniza un juego del catálogo al arrancar (add-local-dev-onboarding, 4.3). Solo se
       * actualizan ruta, título y cabecera. gameLanguage, status y saveVerb se fijan al insertar:
       * en arranques posteriores nunca se sobrescriben (detección y correcciones manuales).
       */
      async syncFromCatalog(
        game: Pick<GameDoc, "_id" | "storyPath" | "title" | "header">,
        session?: ClientSession,
      ) {
        await games.updateOne(
          { _id: game._id },
          {
            $set: { storyPath: game.storyPath, title: game.title, header: game.header },
            $setOnInsert: {
              gameLanguage: { code: null, confidence: 0, source: "auto" },
              status: "pending",
              saveVerb: "save",
            },
          },
          { upsert: true, ...sess(session) },
        );
      },
      async findById(id: string, session?: ClientSession) {
        return games.findOne({ _id: id }, sess(session));
      },
      async count(session?: ClientSession) {
        return games.countDocuments({}, sess(session));
      },
      /** Actualiza la detección automática: texto acumulado, gameLanguage y estado. */
      async setDetection(
        id: string,
        fields: { detectionText: string; gameLanguage: GameDoc["gameLanguage"]; status: string },
        session?: ClientSession,
      ) {
        await games.updateOne(
          { _id: id, "gameLanguage.source": "auto" },
          { $set: fields },
          sess(session),
        );
      },
      /**
       * Deshabilita o habilita un juego (disable-games-from-admin, D1). El flag vive en el
       * documento y `syncFromCatalog` no lo toca (solo ruta, título y cabecera), de modo que
       * persiste entre arranques.
       */
      async setDisabled(id: string, disabled: boolean, session?: ClientSession) {
        await setField(games, id, { disabled }, session);
      },
    },

    playSessions: {
      /**
       * Partidas de un usuario, la más reciente primero (listado de la conversación). Paginación
       * opcional (add-session-infinite-scroll, D1): `limit`/`offset` sobre el mismo orden.
       */
      async listByUser(
        userId: string,
        page?: { limit?: number; offset?: number },
        session?: ClientSession,
      ) {
        let query = playSessions.find({ userId }, sess(session)).sort({ lastActivityAt: -1 });
        if (page?.limit !== undefined) query = query.skip(page.offset ?? 0).limit(page.limit);
        return query.toArray();
      },
      /**
       * Búsqueda global del usuario (add-global-search, D2): partidas cuyo título efectivo o cuyos
       * turnos (`input`/`rawOutput`) contienen la consulta, sin distinguir mayúsculas y con los
       * metacarácteres escapados. Orden: actividad más reciente primero, limitado a `limit`.
       */
      async searchByUser(
        userId: string,
        query: string,
        limit = 20,
        session?: ClientSession,
      ): Promise<SessionSearchHit[]> {
        const sessions = await playSessions
          .find({ userId }, sess(session))
          .sort({ lastActivityAt: -1 })
          .toArray();
        if (sessions.length === 0) return [];
        const rx = new RegExp(escapeRegex(query), "i");
        const matching = await turns
          .find(
            {
              playSessionId: { $in: sessions.map((s) => s._id) },
              $or: [{ input: rx }, { rawOutput: rx }],
            },
            sess(session),
          )
          .sort({ playSessionId: 1, number: 1 })
          .toArray();
        // El sort deja los turnos agrupados por partida en orden ascendente de número: el primero
        // de cada grupo es el primer turno coincidente.
        const firstTurn = new Map<string, TurnDoc>();
        for (const t of matching) {
          if (!firstTurn.has(t.playSessionId)) firstTurn.set(t.playSessionId, t);
        }
        const titles = new Map(
          (
            await games
              .find({ _id: { $in: [...new Set(sessions.map((s) => s.gameId))] } }, sess(session))
              .toArray()
          ).map((g) => [g._id, g.title]),
        );
        const hits: SessionSearchHit[] = [];
        for (const s of sessions) {
          const title = sessionTitle(s, titles.get(s.gameId) ?? s.gameId);
          const first = firstTurn.get(s._id);
          if (!first && !rx.test(title)) continue;
          const hit: SessionSearchHit = { session: s, title };
          // El extracto sale siempre de texto estable (nunca styledOutput): la entrada cuando
          // coincide y, si no, la salida cruda (add-global-search, D2).
          if (first)
            hit.excerpt = makeExcerpt(rx.test(first.input) ? first.input : first.rawOutput, rx);
          hits.push(hit);
          if (hits.length >= limit) break;
        }
        return hits;
      },
      async setPlayerLanguage(id: string, playerLanguage: string, session?: ClientSession) {
        await setField(playSessions, id, { playerLanguage }, session);
      },
      /** Idioma del juego de la partida (add-session-game-language, D1). */
      async setGameLanguage(id: string, gameLanguage: string, session?: ClientSession) {
        await setField(playSessions, id, { gameLanguage }, session);
      },
      /** Activa o desactiva la estilización de la partida (9.4). */
      async setStyling(id: string, stylingEnabled: boolean, session?: ClientSession) {
        await setField(playSessions, id, { stylingEnabled }, session);
      },
      /** Activa o desactiva la normalización conversacional de la partida (add-input-normalization, D2). */
      async setNormalization(id: string, normalizationEnabled: boolean, session?: ClientSession) {
        await setField(playSessions, id, { normalizationEnabled }, session);
      },
      /** Fija o desfija la partida (redesign-main-layout, D3). */
      async setPinned(id: string, pinned: boolean, session?: ClientSession) {
        await setField(playSessions, id, { pinned }, session);
      },
      /** Archiva o desarchiva la partida (add-session-archive, D1). */
      async setArchived(id: string, archived: boolean, session?: ClientSession) {
        await setField(playSessions, id, { archived }, session);
      },
      /** Cambia el título personalizado de la partida (redesign-main-layout, D4). */
      async setCustomTitle(id: string, customTitle: string, session?: ClientSession) {
        await setField(playSessions, id, { customTitle }, session);
      },
      async create(doc: PlaySessionDoc, session?: ClientSession) {
        await playSessions.insertOne(doc, sess(session));
      },
      async findById(id: string, session?: ClientSession) {
        return playSessions.findOne({ _id: id }, sess(session));
      },
      /**
       * Avanza la partida solo si su versión sigue siendo la esperada. Si otra operación la
       * modificó antes, lanza VersionConflictError y no escribe nada.
       */
      async advanceVersion(
        id: string,
        expectedVersion: number,
        patch: Partial<Pick<PlaySessionDoc, "activeTurn" | "lastActivityAt">>,
        session?: ClientSession,
      ) {
        await advanceVersionGuarded(id, expectedVersion, patch, session);
      },
      async touch(id: string, at: Date, session?: ClientSession) {
        await setField(playSessions, id, { lastActivityAt: at }, session);
      },
      /** Marca la partida como terminada (juego sin guardado: proceso perdido o juego acabado). */
      async setFinished(id: string, finished: boolean, session?: ClientSession) {
        await setField(playSessions, id, { finished }, session);
      },
      /**
       * Fija el estado de preparación (fix-new-game-startup-and-header-title, D1): la tarea de
       * preparación lo mueve `creating` → `ready`/`failed`; sin guardado de versión porque la
       * tarea es la única dueña del estado durante la preparación.
       */
      async setStatus(
        id: string,
        status: PlaySessionStatus,
        statusError?: string,
        session?: ClientSession,
      ) {
        const set: { status: PlaySessionStatus; statusError?: string } = { status };
        if (statusError !== undefined) set.statusError = statusError;
        await setField(playSessions, id, set, session);
      },
      /**
       * Barrido de arranque: las partidas atrapadas en `creating` no tienen tarea viva que las
       * complete, así que pasan a `failed` con `creation_lost`. Devuelve cuántas marcó.
       */
      async failStuckCreating(session?: ClientSession) {
        const res = await playSessions.updateMany(
          { status: "creating" },
          { $set: { status: "failed", statusError: "creation_lost" } },
          sess(session),
        );
        return res.modifiedCount;
      },
      /** Borra el documento de la partida (parte del borrado atómico, D14). */
      async delete(id: string, session?: ClientSession) {
        await playSessions.deleteOne({ _id: id }, sess(session));
      },
      async count(session?: ClientSession) {
        return playSessions.countDocuments({}, sess(session));
      },
    },

    glossary: {
      async list(playSessionId: string, uiLanguage: string, session?: ClientSession) {
        return glossary.find({ playSessionId, uiLanguage }, sess(session)).toArray();
      },
      /** Alta sin sobrescritura: si el término origen ya existe, la entrada previa se conserva. */
      async insertIfAbsent(doc: GlossaryDoc, session?: ClientSession) {
        await glossary.updateOne(
          { playSessionId: doc.playSessionId, uiLanguage: doc.uiLanguage, source: doc.source },
          { $setOnInsert: doc },
          { upsert: true, ...sess(session) },
        );
      },
      /** Borra el glosario de la partida (parte del borrado atómico, D14). */
      async deleteBySession(playSessionId: string, session?: ClientSession) {
        const res = await glossary.deleteMany({ playSessionId }, sess(session));
        return res.deletedCount;
      },
    },

    turns: {
      async insert(doc: TurnDoc, session?: ClientSession) {
        await turns.insertOne(doc, sess(session));
      },
      async listBySession(playSessionId: string, session?: ClientSession) {
        return turns.find({ playSessionId }, sess(session)).sort({ number: 1 }).toArray();
      },
      /** Borra los turnos de la partida con número mayor que `afterNumber`. */
      async deleteAfter(playSessionId: string, afterNumber: number, session?: ClientSession) {
        const res = await turns.deleteMany(
          { playSessionId, number: { $gt: afterNumber } },
          sess(session),
        );
        return res.deletedCount;
      },
      async count(session?: ClientSession) {
        return turns.countDocuments({}, sess(session));
      },
    },

    saves: {
      /** Inserta el save y devuelve su identificador (referenciado por el turno). */
      async insert(doc: SaveInput, session?: ClientSession): Promise<string> {
        const _id = doc._id ?? randomUUID();
        await saves.insertOne({ ...doc, _id, data: new Binary(doc.data) }, sess(session));
        return _id;
      },
      async findByTurn(playSessionId: string, turnNumber: number, session?: ClientSession) {
        return saves.findOne({ playSessionId, turnNumber }, sess(session));
      },
      /** Save de mayor número de turno (exportación, add-save-export-import, D1). */
      async findLatest(playSessionId: string, session?: ClientSession) {
        return saves
          .find({ playSessionId }, sess(session))
          .sort({ turnNumber: -1 })
          .limit(1)
          .toArray()
          .then((rows) => rows[0] ?? null);
      },
      /**
       * Reemplazo atómico del historial por el save base importado (add-save-export-import,
       * D3/D6): borra todos los turnos y saves de la partida, inserta el save importado como
       * turno 0 con su turno (sin entrada) y avanza `activeTurn` a 0. Debe ejecutarse dentro de
       * una transacción (`session` obligatoria): si algo falla, la partida queda sin cambios.
       */
      async replaceHistoryWithBase(
        playSessionId: string,
        data: Uint8Array,
        expectedVersion: number,
        session: ClientSession,
      ): Promise<string> {
        // Reset completo: `truncateHistory(-1)` equivale al deleteMany anterior (los números de
        // turno y de save son siempre ≥ 0).
        await truncateHistory(repos, playSessionId, -1, session);
        // Este flujo siempre declara save base: insertBaseTurn devuelve siempre su id.
        const now = new Date();
        const _id = await insertBaseTurn(
          repos,
          playSessionId,
          { rawOutput: "", saveBytes: data, now: () => now },
          session,
        );
        await advanceVersionGuarded(
          playSessionId,
          expectedVersion,
          { activeTurn: 0, lastActivityAt: now },
          session,
        );
        return _id!;
      },
      /** Borra los saves de la partida con número de turno mayor que `afterNumber`. */
      async deleteAfter(playSessionId: string, afterNumber: number, session?: ClientSession) {
        const res = await saves.deleteMany(
          { playSessionId, turnNumber: { $gt: afterNumber } },
          sess(session),
        );
        return res.deletedCount;
      },
      async count(session?: ClientSession) {
        return saves.countDocuments({}, sess(session));
      },
    },

    authSessions: {
      async insert(doc: AuthSessionDoc, session?: ClientSession) {
        await authSessions.insertOne(doc, sess(session));
      },
      async findByTokenHash(tokenHash: string, session?: ClientSession) {
        return authSessions.findOne({ tokenHash }, sess(session));
      },
      async deleteByTokenHash(tokenHash: string, session?: ClientSession) {
        await authSessions.deleteOne({ tokenHash }, sess(session));
      },
      /** Sesiones activas: todas o las de un usuario, por caducidad creciente (panel admin). */
      async list(userId?: string, session?: ClientSession) {
        const filter = userId ? { userId } : {};
        return authSessions.find(filter, sess(session)).sort({ expiresAt: 1 }).toArray();
      },
      /** Borra todas las sesiones de un usuario; devuelve cuántas eliminó. */
      async deleteByUser(userId: string, session?: ClientSession) {
        const res = await authSessions.deleteMany({ userId }, sess(session));
        return res.deletedCount;
      },
      /** Renueva la caducidad de una sesión vigente. */
      async renew(tokenHash: string, expiresAt: Date, session?: ClientSession) {
        await authSessions.updateOne({ tokenHash }, { $set: { expiresAt } }, sess(session));
      },
    },

    settings: {
      /**
       * Reclama el primer administrador: inserta el documento `bootstrap` con clave fija. Solo una
       * inserción gana; las demás reciben clave duplicada y devuelven false (7.6).
       */
      async claimBootstrap(userId: string): Promise<boolean> {
        try {
          await settings.insertOne({ _id: "bootstrap", userId, claimedAt: new Date() });
          return true;
        } catch (err) {
          if (isDuplicateKey(err)) return false;
          throw err;
        }
      },
      /** Marca una tarea de migración como hecha. Devuelve true solo la primera vez. */
      async claimMigration(key: string): Promise<boolean> {
        try {
          await settings.insertOne({ _id: `migration:${key}`, claimedAt: new Date() });
          return true;
        } catch (err) {
          if (isDuplicateKey(err)) return false;
          throw err;
        }
      },
    },

    userSettings: {
      /** Overrides del usuario o null si no tiene ninguno guardado. */
      async get(userId: string, session?: ClientSession): Promise<UserSettingsDoc | null> {
        const doc = await userSettings.findOne({ _id: userId }, sess(session));
        if (!doc) return null;
        return {
          _id: doc._id,
          ...(doc.llm !== undefined ? { llm: doc.llm } : {}),
          ...(doc.thresholds !== undefined ? { thresholds: doc.thresholds } : {}),
          ...(doc.quotas !== undefined ? { quotas: doc.quotas } : {}),
          updatedAt: doc.updatedAt,
        };
      },
      /**
       * Reemplaza el documento completo (upsert): los campos ausentes en `override` dejan de ser
       * overrides. La ruta borra el documento cuando el patch deja el override vacío.
       */
      async set(
        userId: string,
        override: SettingsOverride,
        session?: ClientSession,
      ): Promise<void> {
        // El _id lo aporta el filtro al hacer upsert: el reemplazo no lo incluye.
        await userSettings.replaceOne(
          { _id: userId },
          { ...override, updatedAt: new Date() },
          { upsert: true, ...sess(session) },
        );
      },
      async delete(userId: string, session?: ClientSession): Promise<void> {
        await userSettings.deleteOne({ _id: userId }, sess(session));
      },
    },

    oauthStates: {
      async insert(doc: OAuthStateDoc, session?: ClientSession) {
        await oauthStates.insertOne(doc, sess(session));
      },
      /** Consume el state: devuelve el documento solo la primera vez (un state no se reutiliza). */
      async consume(state: string, session?: ClientSession) {
        return oauthStates.findOneAndDelete({ state } as Filter<OAuthStateDoc>, sess(session));
      },
    },

    llmUsage: {
      /** Suma requests y tokens del día para el usuario, creando el contador si no existe. */
      async add(
        userId: string,
        day: string,
        requests: number,
        tokens: number,
        session?: ClientSession,
      ) {
        await llmUsage.updateOne(
          { userId, day },
          { $inc: { requests, tokens } },
          { upsert: true, ...sess(session) },
        );
      },
      async get(userId: string, day: string, session?: ClientSession) {
        return llmUsage.findOne({ userId, day }, sess(session));
      },
    },
  };

  return repos;
}

export type Repositories = ReturnType<typeof createRepositories>;
