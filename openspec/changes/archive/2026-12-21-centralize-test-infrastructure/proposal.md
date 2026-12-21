# Proposal

## Why

~400 líneas de código de pruebas se duplican en ~30 suites: `SETUP_TIMEOUT_MS = 180_000` aparece en 17 ficheros; el ciclo de arranque `connectMongo(sharedReplSetUri(db))` + `ensureIndexes` + `createRepositories` + bucle `deleteMany({})` + cierre está clonado en ~13 suites de integración; `fakeProvider` y `cookieValue` son copias exactas entre `auth.integration.test.ts` y `admin-routes.integration.test.ts`; `userWithSession` se repite en 4 ficheros; el `UsageStore` en memoria se reimplementa ×4; las cabeceras autenticadas (`cookie`, `origin`, `x-csrf-token`) se montan a mano en ~38 sitios. En el cliente, el `afterEach` de limpieza se repite en 11 ficheros con `test-setup.ts` limitándose a instalar `MemoryStorage`, la fábrica de mock de la API está clonada en 6 ficheros y `MockIntersectionObserver` se duplica. Cualquier refactor posterior (núcleo LLM, boilerplate UI, rutas) obliga a tocar todas estas copias.

## What Changes

- **Servidor** (`server/test/support/`): helper de pila de pruebas (mongo + índices + repositorios + limpieza de colecciones + cierre), constantes compartidas (`TEST_SETUP_TIMEOUT_MS`, `ORIGIN`), fábricas de autenticación (`fakeProvider`, `cookieValue`, `userWithSession`, `authHeaders`) y fábrica del `UsageStore` en memoria.
- Migrar las 17 suites de integración y el resto que dupliquen el arranque a los helpers, sin cambiar lo que verifican.
- **Cliente**: ampliar `test-setup.ts` con un `afterEach` global (`cleanup` + `vi.clearAllMocks`); añadir fábrica `mockApiMethods`, constructores de fixtures (`makeGame`, `makeSessionSummary`, detalle de turno) y un único `MockIntersectionObserver`.
- Sin cambios en código de producción.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: herramienta de pruebas; el cambio declara `skip_specs: true`.)

## Impact

- **Tests**: `server/test/*.integration.test.ts` (~17 ficheros), `server/test/support/`, `client/src/*.test.tsx`, `client/src/test-setup.ts`.
- **Producción**: sin cambios. La configuración de Vitest (2 workers, timeout de arranque) se mantiene.
