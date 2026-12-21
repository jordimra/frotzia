/**
 * Ajustes runtime del usuario autenticado (add-runtime-settings-dialog, D4): consulta de valores
 * efectivos, modificación campo a campo y prueba de conexión del LLM. La clave de API nunca se
 * expone: solo se informa si hay clave disponible (`hasApiKey`).
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ErrorBody, LlmTestOutcome, SettingsView } from "@frotzia/shared";
import { isSupportedLanguage } from "../auth/languages.js";
import type { AuthDeps } from "../auth/login.js";
import { createProviderFor } from "../llm/create-provider.js";
import { LlmLimitError, type LlmQuota } from "../llm/quota.js";
import { ProviderError } from "../llm/provider.js";
import { probeOllama } from "../llm/ollama-probe.js";
import {
  applySettingsPatch,
  effectiveApiKey,
  effectiveProvider,
  effectiveSettings,
  resolveLlm,
  DEFAULT_LLM_TIMEOUT_MS,
  type SettingsDefaults,
  type SettingsOverride,
} from "../settings/index.js";
import type { SettingsPatch } from "../settings/patch.js";
import { authenticate, type AuthContext } from "./auth-routes.js";
import { parseOrReply } from "./reply-helpers.js";

export interface SettingsRouteDeps {
  readonly auth: AuthDeps & { publicOrigin: string };
  /** Valores por defecto del despliegue (variables de entorno) para resolver y validar. */
  readonly defaults: SettingsDefaults;
  /** Cupo que consume la prueba de conexión openai-compatible (la sonda ollama no lo consume). */
  readonly quota: LlmQuota;
  /** Fetch inyectable para las pruebas de conexión (tests). */
  readonly fetchImpl?: typeof fetch;
}

/** Entrada fija corta de la llamada mínima de prueba (D7). */
const TEST_INPUT = "ok";
const TEST_CTX = { gameLanguage: "en", playerLanguage: "en", recentOutput: "" };

const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//.test(u), { message: "debe usar http o https" });
const positiveInt = z.number().int().positive();
const unitInterval = z.number().min(0).max(1);

/** Campos del grupo LLM: valor = override, `null` = eliminar el override (D4). */
const llmPatch = z.object({
  provider: z.enum(["openai", "ollama"]).nullable().optional(),
  baseUrl: httpUrl.nullable().optional(),
  model: z.string().min(1).nullable().optional(),
  apiKey: z.string().min(1).nullable().optional(),
  timeoutMs: positiveInt.nullable().optional(),
});
const thresholdsPatch = z.object({
  gameLangMinTextChars: positiveInt.nullable().optional(),
  gameLangConfidence: unitInterval.nullable().optional(),
  inputTranslationConfidence: unitInterval.nullable().optional(),
});
const quotasPatch = z.object({
  requestsPerMinute: positiveInt.nullable().optional(),
  dailyTokenBudget: positiveInt.nullable().optional(),
});

const settingsBody = z.object({
  uiLanguage: z.string().refine(isSupportedLanguage, "idioma no soportado").optional(),
  llm: llmPatch.optional(),
  thresholds: thresholdsPatch.optional(),
  quotas: quotasPatch.optional(),
});

/** Candidatos de la prueba de conexión: valores sin guardar, todos opcionales (D7). */
const testBody = z.object({
  llm: z
    .object({
      provider: z.enum(["openai", "ollama"]).optional(),
      baseUrl: httpUrl.optional(),
      model: z.string().min(1).optional(),
      apiKey: z.string().min(1).optional(),
      timeoutMs: positiveInt.optional(),
    })
    .optional(),
});

/** Vista de ajustes: valores efectivos + `hasApiKey`. Nunca incluye el valor de la clave. */
function settingsView(
  uiLanguage: string,
  defaults: SettingsDefaults,
  override: SettingsOverride | null | undefined,
): SettingsView {
  const o = override?.llm;
  const eff = effectiveSettings(defaults, override);
  return {
    uiLanguage,
    llm: {
      provider: effectiveProvider(defaults.llm, o),
      baseUrl: o?.baseUrl ?? defaults.llm?.baseUrl ?? null,
      model: o?.model ?? defaults.llm?.model ?? null,
      timeoutMs: o?.timeoutMs ?? defaults.llm?.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS,
      hasApiKey: effectiveApiKey(defaults.llm, o) !== undefined,
    },
    thresholds: eff.thresholds,
    quotas: eff.quotas,
  };
}

export function registerSettingsRoutes(app: FastifyInstance, deps: SettingsRouteDeps): void {
  const auth = authenticate(deps.auth);
  const repos = deps.auth.repos;

  app.get("/me/settings", { preHandler: auth }, async (req) => {
    const ctx = req.auth as AuthContext;
    const doc = await repos.userSettings.get(ctx.userId);
    return settingsView(ctx.user.uiLanguage, deps.defaults, doc);
  });

  app.patch("/me/settings", { preHandler: auth }, async (req, reply) => {
    const parsed = parseOrReply(settingsBody, req.body, reply, {
      code: "invalid_settings",
      message: "ajustes no válidos",
    });
    if (!parsed.ok) return reply;
    const body = parsed.data;
    const ctx = req.auth as AuthContext;
    const current = await repos.userSettings.get(ctx.userId);

    // La URL se normaliza igual que la de despliegue: sin barra final. uiLanguage no es un grupo
    // de overrides: se persiste aparte en users.
    const patch: SettingsPatch = {
      ...(body.llm !== undefined
        ? {
            llm:
              body.llm.baseUrl !== undefined && body.llm.baseUrl !== null
                ? { ...body.llm, baseUrl: body.llm.baseUrl.replace(/\/+$/, "") }
                : body.llm,
          }
        : {}),
      ...(body.thresholds !== undefined ? { thresholds: body.thresholds } : {}),
      ...(body.quotas !== undefined ? { quotas: body.quotas } : {}),
    };

    const candidate = applySettingsPatch(current, patch);

    // Grupo LLM: si tras el patch el usuario conserva overrides LLM, la configuración efectiva
    // debe tener datos de conexión (URL y modelo); openai sin clave es válido (relay local sin
    // autenticación). Si falta algo, se rechaza sin guardar nada (400).
    if (body.llm !== undefined) {
      const llm = candidate?.llm;
      if (
        llm !== undefined &&
        Object.keys(llm).length > 0 &&
        resolveLlm(deps.defaults.llm, llm) === null
      ) {
        return reply.code(400).send({
          error: "invalid_settings",
          message:
            "la configuración LLM queda incompleta: faltan los datos de conexión (URL o modelo)",
        } satisfies ErrorBody);
      }
    }

    if (body.uiLanguage !== undefined) {
      await repos.users.setUiLanguage(ctx.userId, body.uiLanguage);
    }
    if (candidate === null) await repos.userSettings.delete(ctx.userId);
    else await repos.userSettings.set(ctx.userId, candidate);

    return settingsView(body.uiLanguage ?? ctx.user.uiLanguage, deps.defaults, candidate);
  });

  app.post("/me/settings/llm/test", { preHandler: auth }, async (req, reply) => {
    const parsed = parseOrReply(testBody, req.body, reply, {
      code: "invalid_settings",
      message: "petición no válida",
    });
    if (!parsed.ok) return reply;
    const ctx = req.auth as AuthContext;
    const doc = await repos.userSettings.get(ctx.userId);
    // Candidatos del cuerpo fusionados sobre la configuración guardada (D7); la clave del cuerpo
    // manda y, si no hay, se aplica la regla D5 sobre la configuración efectiva guardada.
    const o = doc?.llm;
    const c = parsed.data.llm;
    const provider = c?.provider ?? o?.provider;
    const baseUrl = c?.baseUrl ?? o?.baseUrl;
    const model = c?.model ?? o?.model;
    const apiKey = c?.apiKey ?? o?.apiKey;
    const timeoutMs = c?.timeoutMs ?? o?.timeoutMs;
    const candidate = resolveLlm(deps.defaults.llm, {
      ...(provider !== undefined ? { provider } : {}),
      ...(baseUrl !== undefined ? { baseUrl } : {}),
      ...(model !== undefined ? { model } : {}),
      ...(apiKey !== undefined ? { apiKey } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
    if (candidate === null) {
      // Sin configuración completa no se puede realizar la llamada (p. ej. faltan datos de
      // conexión): se informa sin intentar conectar.
      return reply.send({ ok: false, reason: "not_configured" } satisfies LlmTestOutcome);
    }

    if (candidate.provider === "ollama") {
      // Sonda /api/tags: servidor accesible y modelo presente, sin consumir cuota (D7).
      const probe = await probeOllama({
        baseUrl: candidate.baseUrl,
        model: candidate.model,
        timeoutMs: candidate.timeoutMs,
        ...(deps.fetchImpl !== undefined ? { fetchImpl: deps.fetchImpl } : {}),
      });
      if (probe === "ok") return reply.send({ ok: true } satisfies LlmTestOutcome);
      return reply.send({
        ok: false,
        reason: probe === "unreachable" ? "unreachable" : "invalid_response",
      } satisfies LlmTestOutcome);
    }

    // Llamada mínima real por el mecanismo de proveedor: consume cuota como una petición normal.
    // Sin tope de tokens: una llamada real no los limita, y un max_tokens pequeño truncaría la
    // respuesta de los modelos de razonamiento (el "thinking" agota el tope antes del JSON).
    const llmProvider = createProviderFor(candidate, {
      onUsage: (tokens) => {
        if (tokens > 0) void deps.quota.recordTokens(ctx.userId, tokens).catch(() => undefined);
      },
      ...(deps.fetchImpl !== undefined ? { fetchImpl: deps.fetchImpl } : {}),
    });
    const quotas = effectiveSettings(deps.defaults, doc).quotas;
    try {
      await deps.quota.guard(ctx.userId, llmProvider, quotas).translate(TEST_INPUT, TEST_CTX);
      return reply.send({ ok: true } satisfies LlmTestOutcome);
    } catch (err) {
      if (err instanceof LlmLimitError) {
        return reply
          .code(429)
          .send({ error: "llm_limited", limit: err.reason } satisfies ErrorBody);
      }
      if (err instanceof ProviderError) {
        if (err.code === "network")
          return reply.send({ ok: false, reason: "unreachable" } satisfies LlmTestOutcome);
        if (err.code === "timeout")
          return reply.send({ ok: false, reason: "timeout" } satisfies LlmTestOutcome);
        if (err.code === "http_error")
          return reply.send({
            ok: false,
            reason: "http_error",
            status: err.status ?? 0,
          } satisfies LlmTestOutcome);
      }
      return reply.send({ ok: false, reason: "invalid_response" } satisfies LlmTestOutcome);
    }
  });
}
