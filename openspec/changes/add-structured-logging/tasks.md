# Tasks

## 1. Configuración y logger

- [ ] 1.1 Añadir `LOG_LEVEL` a `server/src/config.ts` (enum de niveles pino, default `info`), a `.env.example` y a los tests de config; `buildApp` acepta opción de logger. Verificación: `config.test.ts` pasa y el servidor arranca con `LOG_LEVEL=debug` emitiendo líneas de ese nivel.
- [ ] 1.2 Cablear el logger pino en `buildApp`/`index.ts` (sustituir los `console.warn/log` manteniendo la legibilidad del arranque) y añadir el hook que expone `X-Request-Id` desde `req.id` (también en 404 del notFound handler). Verificación: `app.test.ts` con logger silencioso pasa; en ejecución manual, toda respuesta incluye la cabecera `X-Request-Id`.

## 2. Contexto y protección

- [ ] 2.1 Añadir logs con contexto (`gameId`, `sessionId`, `userId`) en las rutas de turno, edición e introducción mediante `req.log` con bindings, y configurar `redact` de cabeceras (`authorization`, `cookie`); revisar que ninguna ruta loggee payloads LLM, tokens ni bytes de save. Verificación: test que captura el stream del logger en memoria y comprueba que una llamada LLM fallida loggea el error con request id sin la clave API, y que una operación de sesión no loggea el token.
- [ ] 2.2 Documentar `X-Request-Id` y `LOG_LEVEL` en `docs/api.md` y README. Verificación: `api-docs.test.ts` pasa y la documentación coincide con el comportamiento.

## 3. Cobertura de la spec y verificación integral

- [ ] 3.1 Añadir los tests de la spec `observability` que faltan (nivel configurable con `LOG_LEVEL`, correlación petición-log, cabecera `X-Request-Id`). Verificación: los nuevos tests pasan en verde.
- [ ] 3.2 Ejecutar `npx vitest run --root server`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate add-structured-logging --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
