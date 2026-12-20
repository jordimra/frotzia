# Tasks

## 1. i18n

- [x] 1.1 Añadir las claves `searchTabAll`, `searchTabGames`, `searchTabSessions`, `searchPlaceholder` y `searchNoResults` a la interfaz y a los 6 idiomas (en, es, de, fr, it, pt) en `client/src/i18n.ts`. Verificación: los tests de i18n (paridad de claves entre idiomas) pasan.

## 2. Búsqueda de partidas en servidor

- [x] 2.1 `server/src/store/repositories.ts`: consulta de búsqueda acotada al usuario (título efectivo o `input`/`rawOutput` de `turns`, case-insensitive con metacarácteres escapados, limitado a 20) que devuelve partidas con extracto del primer turno coincidente. Verificación: tests de repositories (coincidencia por título, por entrada, por salida cruda, acotación por usuario, límite de resultados).
- [x] 2.2 Ruta `GET /sessions/search` en `server/src/web/game-routes.ts`: `q` de 1–80 tras trim (400 si vacía o larga), responde resultados serializados. Verificación: tests de integración en `server/test/game-routes.integration.test.ts` (200 con coincidencias, 400 por consulta inválida, 401 sin sesión, aislamiento entre usuarios).

## 3. Búsqueda global en cliente

- [x] 3.1 `client/src/api.ts`: cliente de `searchSessions(q)`. Verificación: typecheck del cliente (`tsc`) y tests existentes en verde.
- [x] 3.2 `App.tsx`: «Buscar» activo con `aria-expanded`; campo con `autoFocus` y `aria-label`; con consulta activa, vista de resultados con filtros [Todo, Juegos, Partidas] (`aria-pressed`), juegos filtrados en cliente y partidas del endpoint con debounce de 300 ms y `role="status"` mientras carga; Escape/re-clic cierra y limpia. Verificación: casos en `App.test.tsx` (abrir/cerrar, filtros, mezcla de resultados, apertura de resultado de partida y de juego).
- [x] 3.3 Sin resultados: aviso `searchNoResults` por filtro activo. Verificación: caso en `App.test.tsx`.

## 4. Verificación global

- [x] 4.1 `npm run lint` y `npm run format:check` en verde.
- [x] 4.2 `npm test` completo (servidor y cliente) en verde.
- [x] 4.3 `openspec validate add-global-search --strict` en verde.
