# Design

## Context

Ver proposal.md — Why. Monorepo ESM con workspaces `server/` y `client/`; el servidor usa Zod 4 y TypeScript estricto (`NodeNext`, extensiones `.js` en imports relativos); el cliente usa Vite + React. Las respuestas HTTP se construyen inline en las rutas (`auth-routes.ts` `/me`, `admin-routes.ts` `UserView`, `game-routes.ts` `turnView`/`turnResult`/`introTurnView`) y el cliente las espeja con interfaces a mano en `api.ts:4-343`.

## Goals / Non-Goals

**Goals:**

- Una única fuente de verdad de las formas de la API (request y response), consumible desde ambos workspaces.
- Que un cambio de contrato se detecte en el build: tipos del servidor y cliente derivados de los mismos esquemas.

**Non-Goals:**

- No validación runtime de respuestas en producción (coste); los esquemas se usan como fuente de tipos y en tests.
- No generación de OpenAPI/Swagger ni cambios en las formas HTTP.
- No compartir lógica de dominio: solo contratos de API.

## Decisions

1. **Paquete workspace nuevo `shared/` (`@frotzia/shared`)** con `"type": "module"`, `tsconfig.json` composite (project references) y Zod por dominio (`shared/src/me.ts`, `sessions.ts`, `games.ts`, `admin.ts`, `ifdb.ts`, `settings.ts`, `errors.ts`; `index.ts` reexporta). Tipos derivados: `export type MeView = z.infer<typeof meSchema>`.
   Alternativas consideradas:
   (a) codegen desde el servidor → rechazada: tooling adicional y feedback lento;
   (b) cliente importando tipos de `server/src` → rechazada: acopla el build del cliente al tsconfig del servidor y arrastra dependencias Node-only;
   (c) test anti-divergencia sin paquete compartido → rechazada: no elimina la doble edición.
2. **Consumo en servidor**: los literales de respuesta se tipan con `satisfies <Shape>` desde el paquete. Migración de los schemas Zod de petición existentes a esquemas compartidos solo donde el payload se dupliquen realmente (p. ej. patch de ajustes); los límites específicos de ruta (`maxInputChars` configurable) permanecen como parámetros. Decisión: empezar por las formas de respuesta (el problema del espejo) y no migrar todos los schemas de petición en este cambio.
3. **Consumo en cliente**: `api.ts` elimina las interfaces espejo e importa de `@frotzia/shared`. npm workspaces resuelve el paquete por symlink; Vite y Vitest lo resuelven al código fuente mediante `resolve.alias`/`test.alias` (evita orden de builds en dev y tests).
4. **Build del paquete**: `shared` compila con `tsc -b` a `shared/dist` (`main`/`types` apuntan a `dist`). El servidor (NodeNext, sin bundler) consume el `dist` construido: `npm run build` raíz compila `shared` antes que `server`; `Dockerfile` copia `shared/` y lo compila en la etapa de build antes de servidor/cliente. Para tests del servidor, Vitest usa el mismo alias a fuente que el cliente (configurado en `server/vitest.config.ts`) y se evita así dependencias de orden de compilación.
5. **Tests de paridad**: `shared/test/` con muestras válidas/inválidas por esquema (mínimo un caso de rechazo por campo). Los tests de servidor y cliente existentes no cambian: ya asertan las formas.

## Risks / Trade-offs

- [Cadena de build más compleja (shared → server/client)] → Mitigación: `tsc -b` con referencias, alias a fuente en bundlers y orden explícito en el script de build raíz; documentar en el README.
- [Duplicación temporal entre schemas compartidos y Zod de rutas existentes] → Aceptada: la migración completa de request schemas queda como seguimiento registrado (non-goal).
- [La imagen de producción necesita el fuente de `shared` en build] → Mitigación: `COPY shared/` en la etapa de build; la imagen runtime solo recibe artefactos compilados.

## Migration Plan

Incremental dentro del cambio: (1) paquete + esquemas; (2) servidor usa tipos; (3) cliente sustituye interfaces; (4) Dockerfile/despliegue. Rollback: revert del commit; sin impacto en datos.
