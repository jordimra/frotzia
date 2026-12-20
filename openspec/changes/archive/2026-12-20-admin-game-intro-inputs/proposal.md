# Proposal

## Why

La mayoría de los juegos del catálogo de producción no llegan a un prompt jugable en el turno 0: exigen cerrar puertas tras la introducción (espacio, «j», «i», «x», Enter…) antes del primer guardado. Esa configuración ya existe (`introInputs` en `catalog.json`) pero **solo es editable a mano en el servidor**, lo que hace inviable curar ~100 juegos (hoy se hace por SSH con un auto-tuner externo). Además, la pestaña «Juegos» del panel de administración monta la edición en línea en cada fila; añadir allí un editor de entradas de introducción apelotona la interfaz — la Biblioteca ya resolvió este patrón con un panel de detalle fijo abajo del modal.

## What Changes

- **Endpoint de administración** `PATCH /admin/games/:gameId/intro-inputs` (solo administradores): valida la lista (máx. 16 entradas, máx. 200 caracteres cada una, sin saltos de línea; **sin recorte**, porque cada entrada es una pulsación y los espacios son significativos), fusiona la entrada de la historia en `catalog.json` conservando el resto del manifiesto, escribe de forma atómica y recarga el catálogo vivo. Lista vacía → quita la declaración.
- **El listado `GET /games` expone `introInputs`** cuando se declaran (mismo patrón que la descripción), para que el panel inicialice el editor con los valores vigentes.
- **Rediseño de la edición en la pestaña «Juegos»** del modal de administración: las filas pasan a modo visualización; pulsar una fila (o su icono de lápiz) abre un **panel de detalle fijo abajo del modal** (patrón de la Biblioteca) donde se editan descripción, idioma, verbo de guardar y **entradas de introducción**, con las acciones cancelar, guardar y obtener.
- **Editor de entradas de introducción** en el panel de detalle: lista de entradas (cada una una línea), con botones añadir/quitar; las entradas vacías se muestran como pulsación de Enter (⏎); tope de 16 entradas (constante del catálogo replicada en cliente).
- **i18n**: claves nuevas en los 6 idiomas de la interfaz (paridad exigida por el test existente).

**Fuera de alcance:** edición del título, `gameId` y `saves` desde la UI; reordenar entradas (secuencias cortas: se quita y se vuelve a añadir); edición masiva de varios juegos; el auto-tuner de `introInputs` sigue siendo herramienta de desarrollo, no parte del producto.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `admin-panel`: la curaduría de juegos se edita en un panel de detalle fijo abajo del modal (patrón Biblioteca) en vez de en línea en la fila, e incluye el editor de entradas de introducción.
- `game-catalog`: el listado del catálogo expone las entradas de introducción cuando se declaran y un endpoint de administración las cura en `catalog.json` con efecto inmediato.

## Impact

- **Servidor**: `server/src/web/game-routes.ts` (nueva ruta de administración junto a la de descripción + exposición en `GET /games`); reutiliza `server/src/game/manifest.ts` (lectura/fusión/escritura atómica + cola serializada) y las constantes `MAX_INTRO_INPUTS`/`MAX_INTRO_INPUT_CHARS` de `discovery.ts`.
- **Cliente**: `client/src/components/AdminDialog.tsx` (filas en visualización, panel de detalle inferior, editor de entradas), `client/src/api.ts` (nueva llamada + `introInputs` en `GameItem`), `client/src/i18n.ts` (claves nuevas en los 6 locales).
- **Tests**: integración del endpoint (fijar con/sin entrada previa, quitar, validaciones 400, 404/403, manifiesto no escribible, listado sin reinicio), AdminDialog (panel de detalle, editor, guardar/cancelar/obtener), paridad i18n.
- **Sin cambios** en MongoDB ni en el comportamiento del turno 0 (`game-runtime` ya envía `introInputs` del catálogo).
