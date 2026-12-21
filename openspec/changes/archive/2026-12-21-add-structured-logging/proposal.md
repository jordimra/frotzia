# Proposal

## Why

El servidor no tiene observabilidad: `Fastify({ logger: false })` (`server/src/web/app.ts:84`) y todo el logging es `console.warn`/`console.log` suelto (`index.ts`: avisos de catálogo, migración, barridos, apagado), sin estructura, niveles ni identificación de peticiones. En producción (docker) no hay forma de correlacionar errores de turno o del LLM por partida, usuario o petición, y el diagnóstico depende de leer líneas sueltas de `docker logs`.

## What Changes

- Logger estructurado mediante Fastify (pino integrado, sin dependencia nueva): nivel configurable con `LOG_LEVEL` (default `info`), salida JSON con mensajes legibles en todos los entornos.
- Request id por petición (el que genera pino/Fastify), presente en todas las líneas de log de esa petición y devuelto en la cabecera de respuesta `X-Request-Id`.
- Logs con contexto de partida: las operaciones de turno, edición e introducción registran con `gameId`/`sessionId`/`userId` (nunca payloads ni secretos).
- Protección de datos sensibles: los logs no incluyen claves API del LLM, tokens o cookies de sesión ni bytes de saves Quetzal.
- Sustituir los `console.warn`/`console.log` de `index.ts` por llamadas al logger, manteniendo la legibilidad del arranque.
- Tests: las suites que construyen la app mantienen el logger desactivado/silencioso; se añade cobertura del header `X-Request-Id` y de la redacción de secretos.

## Capabilities

### New Capabilities

- `observability`: logging estructurado del servidor con trazado de peticiones y protección de información sensible en los logs.

### Modified Capabilities

(ninguna)

## Impact

- **Servidor**: `server/src/web/app.ts` (logger + hooks), `server/src/index.ts` (console → logger), `server/src/config.ts` (`LOG_LEVEL`), rutas de turno/edición/intro y errores LLM (contexto).
- **Configuración**: `.env.example`, `docker-compose.prod.yml` (vía `env_file`), `docs/api.md` (header `X-Request-Id`).
- **Tests**: `app.test.ts` y suites de integración (logger silencioso). Sin cambios en el esquema de MongoDB ni en las formas de la API.
