# Tasks

## 1. i18n

- [ ] 1.1 Añadir la clave `loadingMore` a la interfaz y a los 6 idiomas (en, es, de, fr, it, pt) en `client/src/i18n.ts`. Verificación: los tests de i18n (paridad de claves entre idiomas) pasan.

## 2. Servidor: paginación del listado

- [ ] 2.1 `GET /sessions` acepta `limit` (defecto 50, clamp 1–100) y `offset` (≥ 0); la consulta pagina sobre el orden existente (última actividad descendente). Verificación: tests en `server/test/game-routes.integration.test.ts` y `server/test/repositories.integration.test.ts` (primera página por defecto, segunda página con `offset`, clamp de `limit`, orden estable entre páginas).

## 3. Cliente: carga progresiva

- [ ] 3.1 `client/src/api.ts` y `App.tsx`: parámetros de paginación, acumulado de páginas (`offset` cargado, `hasMore`) y fusión por id de los refrescos existentes sin reiniciar el scroll. Verificación: casos en `App.test.tsx` (acumulado tras cargar más, refresco fusiona sin perder páginas, borrados se retiran del acumulado).
- [ ] 3.2 `GameList.tsx`: centinela al final del listado con `IntersectionObserver` sobre el contenedor desplazable, indicador `loadingMore` (`role="status"`) durante la carga, fin del listado sin más peticiones y reintento tras fallo con error genérico. Verificación: casos en `GameList.test.tsx` (indicador durante la carga, alta tras cargar, fin sin peticiones, reintento tras fallo, reagrupado de subsecciones con lo cargado).

## 4. Verificación global

- [ ] 4.1 `npm run lint` y `npm run format:check` en verde.
- [ ] 4.2 `npm test` completo (servidor y cliente) en verde.
- [ ] 4.3 `openspec validate add-session-infinite-scroll --strict` en verde.
