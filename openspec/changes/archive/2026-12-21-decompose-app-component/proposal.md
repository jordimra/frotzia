# Proposal

## Why

`client/src/App.tsx` (1047 líneas) concentra 24 hooks de estado (`useState`), 11 `useRef` y 8 `useEffect` repartidos en cuatro clusters independientes: listado de partidas con paginación/merge (~120 líneas: `mergeSessionsPage`, `loadList`, `loadMoreSessions` y varias refs de guarda), auth/bootstrap (~100 líneas: `me`, `serverDown`, `loginMethods`, `authError` leído de la URL), exportación/importación de saves (~110 líneas: `exportFilename`, `pendingRestore`, refs de fichero) y handlers de acción que repiten el patrón `try { await api.X(id); await loadList(); } catch { setError(...) }` (cinco o más sitios). Evolucionar o probar cualquier cluster obliga a navegar el componente entero.

## What Changes

- Extraer hooks propios (en `client/src/hooks/` o co-ubicados):
  - `useSessionList`: partidas, paginación (`hasMore`, `loadingMore`, guardas), merge de páginas y `loadList`/`loadMore`.
  - `useSaveTransfer`: exportación, elección de fichero y restauración con confirmación.
  - `useAuthBootstrap`: `me`, `serverDown`, `loginMethods` y limpieza de `authError` desde la URL.
- Unificar el patrón repetido de acción sobre partidas (ejecutar → recargar listado → error genérico) en un pequeño helper.
- `App.tsx` queda como composición de hooks y vistas; el comportamiento observable de la UI no cambia.
- **Fuera de alcance**: extracción de iconos SVG (corresponde a `centralize-client-ui-boilerplate`) y cambios visuales.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: refactor puro; el cambio declara `skip_specs: true`.)

## Impact

- **Cliente**: `client/src/App.tsx`, nuevos módulos de hooks, `App.test.tsx` (ajustes solo de mocks/imports; las aserciones se mantienen).
- **Servidor/API**: sin cambios.
