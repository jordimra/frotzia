# Tasks

## 1. Servidor: supresión del aviso RAW con mismo idioma

- [x] 1.1 Añadir en `server/src/web/game-routes.ts` el criterio de supresión (idioma efectivo de la partida vs `ctx.user.uiLanguage`, design D2) y aplicarlo a `turnView` en GET `/sessions/:id` y en `sendIntroTerminalFromDb`: con mismo idioma, `fallbackReason: null`. Verificación: test de integración que siembra un turno con fallback y idioma efectivo igual al `uiLanguage` y recibe `fallbackReason: null` en el detalle.
- [x] 1.2 Aplicar la misma regla a `turnResult` y a los avisos entregados (respuesta de turno, respuesta de edición, `final` SSE e `introTurnView` en `prepareSession`): `fallbackReason: null` y sin aviso `raw_output` cuando se suprime. Verificación: test de integración de respuesta de turno con mismo idioma (motivo nulo y avisos sin `raw_output`).
- [x] 1.3 Cubrir el comportamiento vigente con idiomas distintos: motivo y aviso `raw_output` se entregan igual. Verificación: test de integración con idioma efectivo distinto del `uiLanguage`.

## 2. Verificación

- [x] 2.1 `npm run lint` y `npm run format:check` pasan sin cambios pendientes.
- [x] 2.2 Suite completa del servidor (`npm test` en `server/`) pasa; los tests de cliente no cambian (sin cambios de cliente) y su suite también pasa.
- [x] 2.3 `openspec validate suppress-raw-notice-same-language --strict` pasa sin warnings.

## Workflow follow-up

- Sincronizar los delta specs con las specs principales y archivar el cambio cuando la implementación esté verificada (`openspec-sync-specs` / `openspec-archive-change`).
- Commit, push y despliegue con `node scripts/deploy.mjs` siguiendo el flujo acordado; verificar `curl.exe http://servidor:1111/health` tras el despliegue.
