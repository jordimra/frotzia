# Tasks

## 1. Paquete compartido

- [x] 1.1 Crear el workspace `shared/` (`@frotzia/shared`): `package.json`, `tsconfig.json` composite y esquemas Zod con tipos derivados (`z.infer`) para las formas principales (MeView, GameItem, SessionSummary, SessionDetail, TurnView, SettingsView, IfdbGame, admin y cuerpos de error), con `index.ts` que reexporte. Verificación: `npm install` en la raíz resuelve el workspace y `npm run build --workspace shared` (tsc) genera `shared/dist`.
- [x] 1.2 Añadir tests de paridad de esquemas en `shared/test/` (muestra válida y muestra inválida por esquema). Verificación: los tests del paquete pasan (`npx vitest run --root shared` o incluido en la raíz según configuración de Vitest).

## 2. Consumo en servidor y cliente

- [x] 2.1 Servidor: los literales de respuesta de `server/src/web/*.ts` se tipan con `satisfies` usando `@frotzia/shared`; añadir la dependencia, las project references y el orden de build (shared antes que server); alias a fuente en `server/vitest.config.ts`. Verificación: `npm run build` en la raíz en verde y los tests de integración del servidor pasan.
- [x] 2.2 Cliente: sustituir las interfaces espejo de `client/src/api.ts` por los tipos importados del paquete (alias de Vite/Vitest a fuente según design.md). Verificación: `npm run build --workspace client` y `api.test.ts` + tests de componentes pasan.

## 3. Build y despliegue

- [x] 3.1 Ajustar el `Dockerfile` (copiar `shared/` y compilarlo antes que servidor y cliente) y comprobar que el tar de `scripts/deploy.mjs` incluye `shared/` (fuente y exclusiones habituales de `dist`). Verificación: `docker build .` termina sin errores y la pila E2E (`docker compose -f docker-compose.e2e.yml up`) arranca.
- [x] 3.2 Ejecutar `npm run lint`, `npm run format:check`, `npm test` y `openspec validate add-shared-api-contracts --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archivar el cambio cuando el usuario lo confirme.
