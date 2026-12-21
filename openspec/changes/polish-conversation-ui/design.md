# Design

## Context

See proposal.md - Why. Estado actual relevante:

- La cabecera de `Conversation.tsx` muestra el título en un `span` (línea ~465) dentro de un `<header>` con `flex flex-wrap`; el componente ya tiene un `PencilIcon` local y recibe `title` de `App.tsx` (~línea 958). `App` ya expone `renameSession(id, title)` (llama a `api.renameSession` → `PATCH /sessions/:id/title`, validado servidor 1–80) y lo pasa a `GameList` como `onRename`.
- El punto azul lo calcula `GameList.isUnread`: `lastActivityAt > getSessionLastSeen(id)` (localStorage vía `session-prefs.ts`). `setSessionLastSeen` solo se llama al abrir una partida (`App` ~644) y al crearla (~508); la actividad recibida estando dentro no se marca.
- Todos los modales comparten `MODAL_PANEL_CLASS` (`h-[75dvh] max-w-4xl`, alto fijo) en `ModalShell.tsx`; `ConfirmDialog` lo hereda entero pese a contener un párrafo y dos botones. El patrón de visibilidad hover de los iconos de fila/turno es `opacity-0 group-hover:opacity-100 no-hover:opacity-100`.

## Goals / Non-Goals

**Goals:**

- Renombrar la partida abierta desde la cabecera sin salir de la conversación, reutilizando el endpoint y la validación existentes.
- Que la actividad recibida con la conversación abierta cuente como vista (sin punto azul al salir).
- Paneles de confirmación compactos sin tocar la geometría del resto de modales.

**Non-Goals:**

- Cambios de servidor (el `PATCH /sessions/:id/title` existente basta).
- Redimensionar modales que no son de confirmación (biblioteca, ajustes, administración, nueva partida, búsqueda).
- Cambiar la validación de títulos ni el comportamiento del renombrado desde el menú de fila.

## Decisions

### D1. Lápiz de título: edición en línea local en `Conversation`, callback a `App`

`Conversation` gana una prop opcional `onRenameTitle?: (title: string) => Promise<void>` y un estado local de edición (mismo patrón que `GameList.startRename/commitRename`: Enter confirma, Escape cancela, blur confirma; texto vacío o igual al vigente no envía nada). El botón lápiz se renderiza junto al `span` del título con las mismas clases de visibilidad hover/foco/sin-hover que el botón de edición de turno, `title={dict.renameTitle}` y tooltip accesible; el `header` lleva `group` para el `group-hover`. `App` conecta `onRenameTitle` con su `renameSession` existente (refresh de listado y cabecera ya inclusos en el flujo).

Alternativa considerada: `prompt()` nativo — descartado por coherencia visual y porque el proyecto ya usa edición en línea para el renombrado de fila.

### D2. Marcar como visitada en la actualización del listado, no en cada evento

En `App`, cuando el modo de vista es conversación y un `loadList` termina con éxito, se llama `setSessionLastSeen(view.id, Date.now())`. Así toda actividad de la que el cliente se entera mientras la conversación está abierta (fin de turno, stream, refrescos tras acciones) cuenta como vista, sin depender de cada evento individual. Las partidas que no están abiertas conservan su comportamiento.

Alternativa considerada: marcar solo al terminar `busy` — descartado porque se pierde actividad que no pasa por el ciclo busy de este cliente (p. ej. refrescos posterior a otras acciones o preparación en segundo plano).

### D3. `compact` en `ModalShell`, no un shell paralelo

`ModalShell` gana una prop opcional `compact?: boolean` que alterna la clase del panel a una variante compacta (ancho moderado tipo `max-w-md`, alto automático con tope de viewport y desplazamiento interno); el resto de modales mantiene `MODAL_PANEL_CLASS` vigente. `ConfirmDialog` pasa `compact`. Se preserva portal, capa de fondo, Escape y foco existentes.

Alternativa considerada: que `ConfirmDialog` construiera su propio panel — descartado por duplicar la lógica de portal/foco/Escape que ya vive en `ModalShell`.

## Risks / Trade-offs

- [Marcar como vista en cada `loadList` con conversación abierta podría ocultar actividad generada desde otro dispositivo] → Aceptable: el usuario está viendo esa conversación en este cliente; el punto azul sigue funcionando para el resto de partidas.
- [El input en línea de la cabecera convive con `flex flex-wrap` y el truncate del título] → El input ocupa la ranura del título con ancho máximo y se oculta el `span` durante la edición; se verifica en pantalla estrecha.
- [Los tests de `ModalShell`/`ConfirmDialog` asumen la geometría actual] → Se actualizan en el mismo cambio; el comportamiento de fondo/Escape/centrado se mantiene.

## Migration Plan

Sin migración de datos ni de API. Despliegue normal (`npm run deploy -- --skip-checks`) y verificación con `curl http://servidor:1111/health`; rollback = despliegue del commit anterior.
