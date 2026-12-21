# Design

## Context

Ver proposal.md — Why. `buildApp` (`server/src/web/app.ts:83-88`) crea `Fastify({ logger: false })`; al menos siete definiciones de `buildApp` existen en los tests (signaturas distintas, bloque base común). `index.ts` registra con `console`. Fastify 5 incluye pino como logger por defecto: activarlo no añade dependencia nueva. `docs/api.md` documenta la API y `api-docs.test.ts` valida su tabla de rutas.

## Goals / Non-Goals

**Goals:**

- Logs estructurados con nivel configurable, request id correlacionado y expuesto en `X-Request-Id`, contexto de partida en operaciones de turno/LLM y redacción de secretos.

**Non-Goals:**

- No métricas ni exporters (Prometheus etc.), ni gestión centralizada de logs.
- No loguear contenido de juego (salidas de turno) ni prompts LLM en nivel `info`.
- No cambiar formas de la API más allá de la cabecera de respuesta `X-Request-Id`.

## Decisions

1. **pino a través de Fastify**: `buildApp(opts)` recibe `logger?: FastifyServerOptions["logger"]`; `index.ts` pasa `{ level: config.logLevel }`; los tests siguen pasando `logger: false` (o `"silent"`). Alternativa considerada: logger propio con transport custom → rechazada: pino estándar es gratuito, estructurado y suficiente.
2. **`LOG_LEVEL` en `config.ts`**: `z.enum(["fatal","error","warn","info","debug","trace","silent"]).default("info")`; se documenta en `.env.example` y fluye a producción vía `env_file` de compose.
3. **Request id**: el que genera Fastify/pino (`req.id`) se copia al header de respuesta `X-Request-Id` en un hook `onRequest` con `reply.raw.setHeader` (cubre también los 404 del notFound handler de `static.ts` y las respuestas SSE hijackeadas; `onResponse` llega tarde para fijar cabeceras, verificado en implementación). No se genera id propio.
4. **Redacción y secretos**: `redact` de pino sobre cabeceras (`authorization`, `cookie`) para el serializado automático de Fastify; regla explícita de no loguear `apiKey`, tokens de sesión ni bytes de save. Los errores LLM ya son `ProviderError` con mensajes sin secretos; el logging de cuota/uso solo registra conteos.
5. **Contexto**: en las rutas de turno, edición e introducción, `req.log` con bindings `{ gameId, sessionId, userId }` (child logger por petición). En `index.ts`, los `console.warn`/`console.log` se sustituyen por el logger de la app con prefijos legibles (`catálogo:`, `migración:`, `barrido…`); la legibilidad del arranque son los mensajes en español con prefijos (la salida es JSON también en desarrollo: un pretty-printer exigiría una dependencia nueva, excluida por D1). El `console.error` del catch de primer nivel de `index.ts` se conserva: puede ejecutarse antes de existir la app y el formato legible de `formatConfigIssues` se pierde al serializar JSON.
6. **Tests**: las suites existentes conservan logger desactivado (cero ruido). Cobertura nueva en `app.test.ts`: presencia de `X-Request-Id` en respuestas y redacción de la cookie en una línea de log capturada (pino con `stream` en memoria o `destination` simulada).

## Risks / Trade-offs

- [Volumen de log en producción (una línea por petición)] → Aceptado: nivel `info` sin payloads; `LOG_LEVEL` permite bajar el ruido.
- [Tests que espíen `console` se rompan] → Mitigación: buscar spies de `console` en `server/test` durante la migración y ajustar esos casos al stream del logger.
- [`X-Request-Id` es superficie API nueva] → Mitigación: documentar en `docs/api.md`; `api-docs.test.ts` solo valida rutas, no se rompe.

## Migration Plan

Despliegue único; `LOG_LEVEL` opcional con default `info`. Rollback: revert del commit; sin impacto en datos.
