# Proposal

## Why

El listado de partidas se carga completo hoy; a medida que el usuario acumula partidas, el panel crece sin límite. El usuario descartó la paginación clásica y pidió carga progresiva: cargar un número fijo y, al hacer scroll cerca del final, pedir más páginas con un indicador asíncrono «Cargando más...».

## What Changes

- Servidor: `GET /sessions` acepta `limit` (por defecto 50, máximo 100) y `offset`; el orden (última actividad descendente) no cambia.
- Cliente: carga la primera página; un centinela al final del listado detecta el scroll cercano (IntersectionObserver) y pide la página siguiente mostrando «Cargando más...» (`role="status"`); los resultados se añacen al acumulado y las subsecciones se reagrupan con lo cargado.
- Las peticiones se detienen cuando ya no quedan partidas; si una página falla, se informa con el error genérico y se reintenta en el siguiente scroll.
- Los refrescos del listado (cambio de partida, creación/borrado, foco de ventana) re-solicitan la primera página y fusionan por id con lo ya cargado, sin reiniciar el scroll.
- Limitación asumida: «Fijados» muestra las fijadas entre las páginas cargadas (las fijadas de páginas posteriores aparecen al cargarlas).
- Nueva clave i18n `loadingMore` en los 6 idiomas.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: se añade un requisito nuevo sobre la carga progresiva del listado de partidas.

## Impact

- Servidor: parámetros `limit`/`offset` en `GET /sessions` (`server/src/web/game-routes.ts`) y paginación en la consulta del listado (`server/src/store/repositories.ts`).
- Cliente: `client/src/api.ts` (parámetros y acumulado), `client/src/App.tsx` (estado del acumulado y refrescos fusionados), `client/src/components/GameList.tsx` (centinela e indicador), `client/src/i18n.ts`.
- Tests: `server/test/game-routes.integration.test.ts`, `server/test/repositories.integration.test.ts`, `client/src/App.test.tsx`, `client/src/components/GameList.test.tsx`.
- Sin impacto en despliegue.
