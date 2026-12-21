# Design

## Context

La fila de partida se dibuja en `renderRow` de `client/src/components/GameList.tsx`: ranura de icono (mando `GamepadIcon`, sustituido por `BanIcon` cuando el juego está deshabilitado), ranura secundaria con `LockIcon` (candado cerrado) cuando `continuable === false` y título atenuado con `text-zinc-400`, más menú de fila e indicadores de actividad a la derecha.

`client/src/icons.tsx` centraliza los SVG (viewBox 24×24, `stroke="currentColor"`, tamaño 16). Iconos relevantes existentes: `ArchiveIcon` (caja con línea; menú de fila), `UnarchiveIcon` (caja con tapa y flecha hacia arriba; menú de fila), `CheckIcon` (palomita sin círculo; selección de juego), `BanIcon` (círculo con raya; juego deshabilitado) y `LockIcon` (candado cerrado; único uso: marca de finalizada).

i18n: interfaz `Dict` más seis locales inline (`en`, `es`, `de`, `fr`, `it`, `pt`). Claves existentes: `lockedGame` («Partida finalizada»), `gameDisabled`, `sidebarArchived`.

El servidor no cambia: `archived`, `continuable` y `readOnly` ya llegan en cada `SessionSummary`. Ver proposal.md para la motivación.

## Goals / Non-Goals

**Goals:**

- Dos iconos nuevos identificables (caja de archivo, check en círculo) con nombre accesible y reglas de prioridad en la fila.
- Clave i18n nueva en los seis idiomas siguiendo las convenciones existentes.
- Pruebas unitarias de `GameList` actualizadas para los iconos de fila.

**Non-Goals:**

- No se tocan servidor, API, datos, menús de fila, subsecciones, la regla de atenuado del título ni los tests E2E.
- No se rediseñan los demás iconos (`BanIcon`, `CheckIcon`, iconos de menú se conservan igual).

## Decisions

**D1 — Iconos nuevos en `icons.tsx`, geometría derivada de los existentes.**

- `ArchivedBoxIcon`: caja con tapa y flecha hacia abajo en su interior. Se deriva de `UnarchiveIcon` (misma caja y tapa: `rect x=3 y=4 width=18 height=4 rx=1` más cuerpo `M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8`) invirtiendo la flecha hacia abajo dentro del cuerpo (cano aprox. `M12 11v6`, punta aprox. `M9 14.5l3 3 3-3`). Así la fila «hace visible» la misma familia gráfica que el menú de archivar.
- `CheckCircleIcon`: círculo `cx=12 cy=12 r=10` —el mismo de `BanIcon`, para consistencia óptica— con palomita interior (estilo lucide `circle-check`, p. ej. `m9 12 2 2 4-4`); el ajuste fino del trazo lo hace quien implemente.
- Alternativa considerada: reutilizar `LockIcon` para archivadas. Descartada: el usuario pidió explícitamente caja de archivo para archivadas y check en círculo para finalizadas; reutilizar candado repetiría la semántica de «no continuable».

**D2 — Prioridad de iconos en `renderRow`.**

- Ranura 1: `archived ? ArchivedBoxIcon : gameDisabled ? BanIcon : GamepadIcon`. El icono de archivada gana porque la regla del usuario es incondicional («archivada → caja de archivo»). Trade-off aceptado: una archivada de juego deshabilitado pierde la pista de «deshabilitado» en el sidebar (sigue visible en el menú de fila y en la conversación).
- Ranura 2 (marca de finalizada): `locked` muestra `CheckCircleIcon` con independencia de estar archivada. Los dos iconos tienen ahora semántica distinta y son combinables; resuelve la ambigüedad de filas archivadas y finalizadas, documentada en el escenario «Archivada y finalizada» del delta.
- Nombres accesibles: la caja usa la clave nueva `archivedGame` («Partida archivada»); el check reutiliza `lockedGame` («Partida finalizada»), porque solo cambia el gráfico, no el significado.
- Estilo de la caja: mismas clases de alineación que el mando (`ml-2 mt-2.5 shrink-0`) y el tono atenuado `text-zinc-400` de los iconos de estado (como el prohibido y el candado anterior); el mando conserva su `text-zinc-800`.
- El atenuado del título no cambia (`locked || gameDisabled`); estar archivada por sí sola no atenúa.

**D3 — Clave i18n nueva `archivedGame`.**

- Se añade a la interfaz `Dict` junto a `lockedGame` y a los seis locales. La nombra siguiendo el patrón `lockedGame`/`gameDisabled` (estado + sustantivo). Alternativa considerada: reutilizar `sidebarArchived` (título plural de subsección); descartada porque no es adecuada como etiqueta de icono.

**D4 — Retirar `LockIcon`.**

- Tras el cambio no queda ningún consumidor (el único era la marca de finalizada). Se elimina del catálogo para no dejar código muerto. `EnableIcon` (cerradura abierta) se conserva: lo usa `AdminDialog`. Si algún cambio futuro necesita candado, se reintroduce entonces.

## Risks / Trade-offs

- [Archivada + juego deshabilitado pierde la pista de «deshabilitado» en el sidebar] → el menú de fila (sin «Restaurar save») y la conversación siguen reflejándolo; la subsección «Partidas archivadas» ya indica el estado.
- [Fila archivada y finalizada muestra dos iconos] → semánticas distintas y combinables, aceptado en el spec; riesgo solo estético.
- [`CheckCircleIcon` confundible con `CheckIcon` (selección de juego)] → contextos y gráficos distintos (fila del panel vs. lista de elección, con círculo).
- [Pruebas que dependen de nombres accesibles] → se actualizan en este mismo cambio; los E2E no referencian estos iconos.

## Migration Plan

No aplica: cambio puramente presentacional del cliente, sin datos ni API. Rollback: revert del commit.

## Open Questions

(Ninguna: la regla de coexistencia «archivada + finalizada» queda decidida en D2 y reflejada en el delta.)
