# Proposal

## Why

El cliente espeja ~340 líneas de interfaces de respuesta escritas a mano (`client/src/api.ts:4-343`: `GameItem`, `SessionSummary`, `SessionDetail`, `MySettings`, `AdminUser`, `IfdbGame`…) mientras el servidor construye esas formas inline sin exportarlas (`/me` en `auth-routes.ts`, `UserView` interno en `admin-routes.ts`, variantes `turnView`/`turnResult`/`introTurnView` en `game-routes.ts`). Todo cambio de contrato exige dos ediciones manuales sincronizadas y no hay ningún mecanismo que detecte divergencia: hoy no se ha observado deriva, pero el riesgo es estructural.

## What Changes

- Crear el paquete workspace `shared/` (`@frotzia/shared`) con esquemas Zod de los cuerpos de petición/respuesta de la API y tipos derivados con `z.infer` (`MeView`, `GameItem`, `SessionSummary`, `SessionDetail`, `TurnView`, `SettingsView`, `IfdbGame`, cuerpos de error, etc.).
- **Servidor**: los tipos de las respuestas de rutas provienen del paquete; los literales se comprueban con `satisfies` (sin validación en runtime en producción, para no añadir coste).
- **Cliente**: las interfaces espejo de `api.ts` se sustituyen por tipos importados del paquete.
- Ajustes de build y despliegue: `package.json` raíz (workspaces), `Dockerfile` (copiar y compilar `shared/` antes de servidor y cliente), tsconfigs con project references.

**Fuera de alcance:** validación runtime de respuestas en el servidor, generación de OpenAPI y cambios en las formas de la API.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: no hay cambio de comportamiento observable; el cambio declara `skip_specs: true`.)

## Impact

- **Nuevo**: paquete `shared/` (esquemas + tipos + tests de paridad de esquemas).
- **Servidor**: `server/src/web/*.ts` (imports de tipos), `server/package.json`, `server/tsconfig.json`.
- **Cliente**: `client/src/api.ts`, `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts` (resolución del paquete).
- **Despliegue**: `Dockerfile`, verificación de que el tar de `scripts/deploy.mjs` incluye `shared/`, `package-lock.json` raíz.
