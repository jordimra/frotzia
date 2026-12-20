# Design

## Context

Ver proposal.md (Why). Estado actual relevante (inspección 2026-12-21):

- `LibraryDialog.tsx`: el contenido de las pestañas vive dentro de un único scroller compartido (`flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto`); la ficha del catálogo local es un panel fijo HERMANO del scroller (`relative shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2`) con «x» (`CloseIcon`, nombre `${dict.close}: ${título}`) que deselecciona; las filas del catálogo son `<li tabIndex={0}>` con clic/Enter/Espacio que alternan la selección (`bg-zinc-100` si seleccionada) y una acción de fila revelada al hover (`opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 no-hover:opacity-100`).
- `IfdbPanel` (misma fichero): búsqueda con debounce de 300 ms, resultados como `<li>` con título + `autor · sistema` y botón «Detalle» a la derecha; al pulsarlo (`openTuid`) el panel entero se sustituye por la ficha (título `h3`, autor/sistema, opciones de descarga con botón «Descargar» o enlace externo, aviso de error y botón «Volver»). La ficha se consulta a demanda (`api.getIfdbGame`) y si falla se vuelve a los resultados.
- Iconos SVG definidos al final del fichero (`CloseIcon`, `PlayIcon`); la descarga exitosa avisa a la app (`onImported`) y vuelve a la pestaña del catálogo.
- i18n: claves `ifdb*` en la interfaz `Dict` y en los 6 locales; el test de paridad exige claves idénticas y no vacías.

## Goals / Non-Goals

**Goals:**

- Homogeneidad total con el patrón de ficha del catálogo local (misma geometría, misma interacción de fila, misma «x»).
- Acceso directo a la página del juego en IFDB por fila, usable también en táctil (sin hover).

**Non-Goals:**

- No cambian la búsqueda (debounce, errores), la descarga segura ni el contrato del cliente IFDB.
- No se rediseña la ficha (mismos campos y opciones que hoy).

## Decisions

### D1 — IfdbPanel pasa a gestionar su propio scroll y su ficha inferior

La ficha debe quedar fija abajo del modal (fuera del scroll de resultados), como la del catálogo; hoy `IfdbPanel` vive dentro del scroller compartido. Se saca del ternario: la pestaña IFDB renderiza `IfdbPanel` como hermano del scroller del catálogo (que solo se monta en la pestaña catálogo), y el panel lleva su propia columna `flex min-h-0 flex-1 flex-col gap-3`: búsqueda arriba, `<ul>` de resultados con `min-h-0 flex-1 overflow-y-auto` en medio y la ficha inferior al final. La ficha del catálogo conserva su condición `tab === "catalog"`.

### D2 — Filas de resultado pulsables como las del catálogo

Cada `<li>` gana `tabIndex={0}`, clic y Enter/Espacio que alternan la selección (`selectedTuid`), `cursor-pointer` y fondo `bg-zinc-100` cuando está seleccionada (`hover:bg-zinc-100/60` si no). El estado `openTuid` pasa a `selectedTuid` con la misma semántica de carga a demanda; si la ficha falla, se deselecciona (comportamiento vigente). Al cambiar la consulta se deselecciona (la ficha vieja quedaría huérfana de resultados). Se eliminan la vista sustituta con `h3`, el botón «Volver» y el botón «Detalle».

### D3 — Enlace externo por fila donde estaba «Detalle»

Un `<a>` a `https://ifdb.org/viewgame?id=${tuid}` (página pública para el navegador del usuario; la API JSON sigue siendo solo del servidor), `target="_blank"` + `rel="noopener noreferrer"`, con `onClick` que detiene la propagación para no seleccionar la fila. Vive en la derecha de la fila con el revelado estándar del repo (`opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 no-hover:opacity-100`, coherente con fix-touch-action-visibility) y un `ExternalLinkIcon` nuevo (cuadro con flecha, mismo estilo de trazos que `CloseIcon`/`PlayIcon`). Nombre accesible: `${dict.ifdbViewOnIfdb}: ${título}` con `title` igual al label corto.

### D4 — Clave i18n nueva

`ifdbViewOnIfdb` en la interfaz `Dict` y en los 6 locales (en «View on IFDB», es «Ver en IFDB», de «Auf IFDB ansehen», fr «Voir sur IFDB», it «Vedi su IFDB», pt «Ver no IFDB»). La paridad la exige el test de i18n existente.

### D5 — Tests

Los tres tests de ficha de `LibraryDialog.test.tsx` que pulsaban «Detalle» (`Details: Mi juego`) pasan a pulsar la fila; se añaden tests del enlace externo (href/rel/pestaña nueva, nombre accesible y que pulsarlo no selecciona) y del cierre de la ficha con «x» + desección, homogeneizados con los del catálogo. jsdom no aplica media queries: las aserciones del revelado siguen el patrón de clases.

## Risks / Trade-offs

- [Ficha vacía durante la carga] entre pulsar la fila y recibir la ficha no hay tarjeta (la fila sí queda marcada); la petición es rápida y el fallo deselecciona → aceptado sin spinner adicional.
- [Enlace en pestaña nueva] interrumpe el flujo de búsqueda → es el comportamiento pedido y el estándar para enlaces externos (`target="_blank"`).

## Migration Plan

Sin migración de datos. Despliegue por la vía única (`npm run deploy -- --skip-checks` tras las comprobaciones locales); rollback: redesplegar el commit anterior.
