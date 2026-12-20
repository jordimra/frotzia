# Design

## Context

Ver `proposal.md` — Why. Estado actual: `GET /sessions` devuelve el listado completo ordenado por última actividad descendente (con título efectivo, `pinned` y, tras `add-session-archive`, `archived`); `App.tsx` lo mantiene en estado (`loadList` en arranque, cambio de partida, creación/borrado y foco de ventana) y `GameList.tsx` agrupa en subsecciones. El panel lateral tiene contenedor desplazable propio (`overflow-y-auto`).

**Nota de orden**: se recomienda aplicarlo después de `add-session-archive` (las subsecciones del listado cambian allí), pero su delta es solo ADDED: no hay conflicto duro de specs.

## Goals / Non-Goals

- **Goal**: carga del listado por páginas con indicador «Cargando más...» al acercarse el scroll al final, acumulado en cliente y reagrupado por subsecciones.
- **Non-Goal**: paginación clásica con controles de página; cursor de paginación estable ante inserciones concurrentes; virtualización de listas; consultar fijadas por separado de las páginas cargadas.

## Decisions

- **D1 — Paginación por `limit`/`offset`** en `GET /sessions`: `limit` por defecto 50, máximo 100 (valores fuera de rango → 400 o clamp; decisión: clamp a los límites, sin error), `offset` múltiplo de página. El orden existente (última actividad descendente) no cambia. Alternativa descartada: cursor por marca de tiempo (más robusta ante inserciones, pero innecesaria para este volumen y complica el fusionado de refrescos).
- **D2 — Acumulado y centinela en cliente**: `App` mantiene el acumulado (`sessions` + `offset` cargado + `hasMore`); `GameList` renderiza un centinela tras la última fila dentro del contenedor desplazable; un `IntersectionObserver` (root: el contenedor del listado) dispara la petición de la página siguiente con guarda de petición en curso. Indicador `loadingMore` con `role="status"` mientras carga.
- **D3 — Fin y error**: si la página devuelta tiene menos elementos que `limit`, `hasMore` pasa a false y el centinela deja de observar. Si la petición falla: error genérico y el centinela reintenta en la próxima intersección (la guarda se libera en el fallo).
- **D4 — Refrescos fusionados**: los refrescos existentes (cambio de partida, creación/borrado, foco) re-piden la primera página y fusionan por `id` con el acumulado (actualizan existentes, añaden nuevos, eliminan los borrados), conservando las páginas ya cargadas y el scroll. Trade-off asumido: una partida puede desplazarse entre páginas durante la sesión de visualización; se corrige en el siguiente refresco.
- **D5 — Subsecciones**: el reagrupado (Fijados/en curso/archivadas) opera sobre el acumulado completo; sin cambios en la lógica de grupos. Limitación documentada: las fijadas de páginas no cargadas no aparecen en «Fijados» hasta cargarlas (alternativa descartada: consulta dedicada de fijadas — sobre-ingeniería para este volumen).
- **D6 — i18n**: clave nueva `loadingMore` en los 6 idiomas.
- **D7 — Tests**: servidor (primera página con `limit` por defecto, `offset` devuelve la segunda página, clamp de `limit`, orden estable), cliente (acumulado tras scroll simulado, indicador visible durante la carga, fin del listado sin más peticiones, reintento tras fallo, fusión de refresco sin perder páginas).

## Risks / Trade-offs

- [Inserciones entre páginas pueden duplicar u omitir elementos] → el fusionado por id elimina duplicados; las omisiones se corrigen en el siguiente refresco (D4).
- [IntersectionObserver no disponible en entornos de test (jsdom)] → los tests ejercitan la carga directamente sobre la función de «cargar más» expuesta por el componente, sin depender del observador.
- [Fijadas profundas no visibles al inicio] → limitación asumida y documentada (D5); el usuario puede fijar o buscar la partida.

## Migration Plan

Sin datos que migrar (parámetros nuevos opcionales; el cliente antiguo sigue recibiendo el listado completo si no envía `limit`... decisión: el servidor aplica el `limit` por defecto también a clientes antiguos — cambio de comportamiento visible pero acotado al listado). Rollback: revert del commit.

## Open Questions

(ninguna)
