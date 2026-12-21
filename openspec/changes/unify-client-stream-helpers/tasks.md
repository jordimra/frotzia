# Tasks

## 1. Núcleo común en api.ts

- [x] 1.1 Crear `readApiError(res): Promise<ApiError>` y usarla en `request()`, `exportSessionSave` e `importSessionSave`, eliminando las copias del patrón `res.json().catch(() => ({}))` + `data.error ?? "http_error"`. Verificación: `api.test.ts` pasa sin cambiar aserciones.
- [x] 1.2 Crear `streamRequest(path, { body, handlers, parseFallback })` que consolide fetch con cabeceras SSE, rama `!res.ok`, fallback a JSON y `pumpSse`; `streamTurn`, `streamEdit` y `streamIntro` delegan en él conservando sus firmas exportadas. Verificación: `api.test.ts` y los tests de componentes que mockean streams (Conversation, App) pasan; el contrato SSE con el servidor no cambia.

## 2. Verificación integral

- [x] 2.1 Ejecutar `npx vitest run --root client`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate unify-client-stream-helpers --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
