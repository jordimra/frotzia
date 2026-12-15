import type { Db } from "mongodb";

/**
 * Índices de D4. Cada creación usa un nombre fijo: createIndex es idempotente cuando la
 * especificación coincide, así que arrancar varias veces no falla.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  await db
    .collection("users")
    .createIndex({ provider: 1, externalId: 1 }, { unique: true, name: "users_identity_unique" });

  await db
    .collection("playSessions")
    .createIndex({ userId: 1, lastActivityAt: 1 }, { name: "playSessions_user_activity" });

  await db
    .collection("turns")
    .createIndex(
      { playSessionId: 1, number: 1 },
      { unique: true, name: "turns_session_number_unique" },
    );

  await db
    .collection("saves")
    .createIndex(
      { playSessionId: 1, turnNumber: 1 },
      { unique: true, name: "saves_session_turn_unique" },
    );

  await db
    .collection("glossary")
    .createIndex(
      { playSessionId: 1, uiLanguage: 1, source: 1 },
      { unique: true, name: "glossary_session_source_unique" },
    );

  await db
    .collection("authSessions")
    .createIndex({ tokenHash: 1 }, { unique: true, name: "authSessions_token_unique" });
  await db
    .collection("authSessions")
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "authSessions_expiry_ttl" });

  await db
    .collection("oauthStates")
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "oauthStates_expiry_ttl" });

  await db
    .collection("llmUsage")
    .createIndex({ userId: 1, day: 1 }, { unique: true, name: "llmUsage_user_day_unique" });
}
