# Tasks

## 1. Support del servidor

- [ ] 1.1 Crear `server/test/support/test-stack.ts` (`startTestStack`, `cleanCollections`) y `support/constants.ts` (`TEST_SETUP_TIMEOUT_MS`, `ORIGIN`); registrar el baseline de tests (`npx vitest run --root server`). Verificación: una suite migrada como piloto (p. ej. `auth.integration.test.ts`) pasa con el mismo número de tests que el baseline.
- [ ] 1.2 Crear `server/test/support/auth-helpers.ts` (`fakeProvider`, `cookieValue`, `userWithSession`, `authHeaders`) y `server/test/support/usage-store.ts` (UsageStore en memoria). Verificación: `admin-routes.integration.test.ts` las usa y pasa.
- [ ] 1.3 Migrar el resto de suites de integración (~15) a los helpers, eliminando los `SETUP_TIMEOUT_MS`, arranques y copias duplicados. Verificación: `npx vitest run --root server` en verde con el mismo número de tests que el baseline de 1.1.

## 2. Support del cliente

- [ ] 2.1 Ampliar `client/src/test-setup.ts` con `afterEach` global (`cleanup` + `vi.clearAllMocks`) y crear `client/src/test-helpers.ts` con `mockApiMethods`, constructores (`makeGame`, `makeSessionSummary`, detalle de turno) y `MockIntersectionObserver` único. Verificación: los 11 ficheros con `afterEach` duplicado se simplifican y sus tests pasan.
- [ ] 2.2 Migrar las fábricas de mock de API y las fixtures repetidas en los seis `.test.tsx` clonadores (Conversation, SearchDialog, LibraryDialog, AdminDialog, SettingsDialog, App). Verificación: `npx vitest run --root client` en verde con el mismo número de tests que el baseline.

## 3. Verificación integral

- [ ] 3.1 Ejecutar `npm run lint`, `npm run format:check` y `openspec validate centralize-test-infrastructure --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit y push (sin despliegue: solo tests).
- Archivar el cambio cuando el usuario lo confirme.
