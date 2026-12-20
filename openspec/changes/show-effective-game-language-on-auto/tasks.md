# Tasks

## 1. Servidor: idioma efectivo en el detalle de la partida

- [x] 1.1 Añadir `effectiveGameLanguage` a la respuesta de `GET /sessions/:id` (reutilizar el `effectiveGameLanguage(session, gameCode)` que la ruta ya calcula para la supresión del aviso RAW; `null` si el idioma del juego todavía no se conoce). Verificación: test de integración en `game-routes.integration.test.ts` — partida en `auto` con juego de idioma conocido devuelve su código; juego sin idioma devuelve `null`; partida con override devuelve el override.

## 2. Cliente: selector con el idioma resuelto

- [x] 2.1 Añadir `effectiveGameLanguage: string | null` a `SessionDetail` (`client/src/api.ts`) y mostrar el idioma resuelto en el selector del idioma del juego (`Conversation.tsx`): cuando la opción configurada es `auto` y el idioma efectivo es conocido, la opción `auto` se muestra «auto (código)» (cualquier código ISO, no restringido a la lista de la interfaz); si no se conoce, se mantiene «auto»; el valor del selector sigue siendo la opción configurada. Verificación: tests de cliente (`Conversation.test.tsx`, y los mocks de `SessionDetail` que apliquen): «auto (es)» con idioma efectivo conocido; «auto» solo cuando es nulo; idioma configurado sin cambios.

## 3. Verificación

- [x] 3.1 `npm run lint` y `npm run format:check` pasan sin cambios pendientes.
- [x] 3.2 Suite completa de servidor y cliente (`npm test`) pasa.
- [x] 3.3 `openspec validate show-effective-game-language-on-auto --strict` pasa sin warnings.

## Workflow follow-up

- Sincronizar el delta spec con la spec principal y archivar el cambio cuando la implementación esté verificada (`openspec-sync-specs` / `openspec-archive-change`).
- Commit, push y despliegue con `node scripts/deploy.mjs` siguiendo el flujo acordado; verificar `curl.exe http://servidor:1111/health` tras el despliegue.
