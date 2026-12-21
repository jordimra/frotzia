# Design

## Context

Ver proposal.md — Why. `server/test/support/shared-mongo.ts` solo exporta URIs (`sharedReplSetUri`, `sharedStandaloneUri`). Cada suite de integración arma su propio `beforeAll`/`beforeEach`/`afterAll` sobre `mongodb-memory-server` (global setup con 2 workers según `server/vitest.config.ts`). En el cliente, `test-setup.ts` solo define `MemoryStorage` e instala `localStorage`.

## Goals / Non-Goals

**Goals:**

- Un único helper para: arranque de la pila (mongo + índices + repositorios), limpieza de colecciones, autenticación (sesión + cookie + cabeceras), proveedor LLM falso y store de uso en memoria.
- Cliente: limpieza global, fábrica de mock de API, constructores de fixtures y observer único.

**Non-Goals:**

- No cambiar lo que verifica cada suite ni sus aserciones.
- No tocar la configuración de Vitest (2 workers; el timeout de arranque de `mongod` en memoria se justifica en AGENTS.md).
- No migrar tests unitarios que no duplican arranque (p. ej. `quetzal.test.ts`, `zheader.test.ts`).

## Decisions

1. **`server/test/support/test-stack.ts`**:
   - `startTestStack(options?)`: `connectMongo` + `ensureIndexes` + `createRepositories`; devuelve `{ client, db, repos, close }`. Opción `uri` para las suites standalone (hoy usan `sharedStandaloneUri`).
   - `cleanCollections(db, collections?)`: bucle `deleteMany({})` sobre las colecciones conocidas (users, games, playSessions, turns, saves, glossary, llmUsage, userSettings…); la lista por defecto es todas, pero cada suite pasa la suya para no borrar datos sembrados en `beforeAll`. Recibe `Db` y no `repos` porque `createRepositories` expone métodos, no colecciones crudas (y el cambio no toca código de producción).
   - Constantes `TEST_SETUP_TIMEOUT_MS` (180_000) y `ORIGIN` (`http://localhost:3000`) en `support/constants.ts`.
2. **`server/test/support/auth-helpers.ts`**: `fakeProvider()` (equivalente a las copias actuales de auth/admin), `cookieValue(setCookieHeader)`, `userWithSession(repos, externalId)` → `{ id, cookie, csrf }` (el contrato real que consumen las suites) y `authHeaders(cookie, { origin, csrfToken })` → `{ cookie, origin, "x-csrf-token" }`.
3. **`server/test/support/usage-store.ts`**: fábrica del `UsageStore` en memoria (misma interfaz que consume `LlmQuota`), sustituyendo las cuatro reimplementaciones.
4. **Migración suite por suite**, conservando cada `describe` y sus aserciones; lo específico de cada suite (intérprete falso, catálogos, manifiestos) se sigue armando localmente.
5. **Cliente**: `test-setup.ts` añade `afterEach(() => { cleanup(); vi.clearAllMocks(); })`. Nuevo `client/src/test-helpers.ts` con:
   - `mockApiMethods(apiOverrides, topLevelOverrides?)`: devuelve el objeto `{...actual, ...topLevel, api: {...actual.api, ...apiOverrides}}` para usar DENTRO de la llamada `vi.mock("../api.js", …)` de cada fichero, importándolo dinámicamente con `vi.importActual` (la fábrica no puede registrar el mock por sí sola porque `vi.mock` se hoistea; dos suites además mockean exportaciones de primera clase: `setCsrfToken` en App y `streamTurn`/`streamIntro`/`streamEdit` en Conversation).
   - Constructores `makeGame(partial)`, `makeSessionSummary(partial)`, `makeTurnDetail(partial)` con valores por defecto razonables.
   - `MockIntersectionObserver` único (con su método `intersect()`), exportando también el helper de registro global.

## Risks / Trade-offs

- [La abstracción oculte diferencias legítimas entre suites (replset vs standalone, timeouts)] → Mitigación: `startTestStack` acepta opciones explícitas; las suites standalone conservan su URI.
- [El `clearAllMocks` global cambie la semántica de suites que dependían de mocks persistentes entre tests] → Mitigación: revisar los 11 ficheros durante la migración; si alguno dependía de la persistencia, se excluye de forma explícita y documentada en ese fichero.

## Migration Plan

Sin despliegue: solo tests. Verificación: `npx vitest run --root server` y `npx vitest run --root client` en verde antes y después, con el mismo número de tests (baseline en la tarea 1.1).
