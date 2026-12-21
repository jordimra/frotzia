# Proposal

## Why

`client/src/api.ts` triplica la lógica de streams SSE: `streamTurn` (571-598) y `streamEdit` (605-631) son clones casi exactos —mismas opciones de fetch (`content-type`, `x-csrf-token`, `accept: text/event-stream`), misma rama `!res.ok` con lectura de error, mismo fallback a JSON cuando la respuesta no es SSE y misma llamada a `pumpSse`— y `streamIntro` (638-660) comparte la misma estructura. El patrón de lectura de error `res.json().catch(() => ({}))` + `data.error ?? "http_error"` aparece seis veces en el fichero (también en `request()`, la exportación y la importación de saves).

## What Changes

- Crear `streamRequest(path, { body, handlers, parseFallback })` que consolide los tres streams (parámetros: URL, cuerpo y tipo de resultado del fallback).
- Crear `readApiError(res): Promise<ApiError>` usada por `request()` y por los streams.
- `streamTurn`, `streamEdit` y `streamIntro` conservan sus firmas exportadas actuales (delegan en el núcleo común): los componentes no necesitan cambios.
- Sin cambio de comportamiento: el contrato SSE con el servidor y el manejo de errores se mantienen idénticos.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: refactor puro; el cambio declara `skip_specs: true`.)

## Impact

- **Cliente**: `client/src/api.ts`, `client/src/api.test.ts` (cobertura del núcleo común si procede).
- **Componentes** (`Conversation`, `App`): sin cambios; las firmas públicas no se alteran.
