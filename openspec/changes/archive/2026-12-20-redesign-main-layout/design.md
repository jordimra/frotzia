# Design

## Contexto

Estado actual tras inspeccionar el código:

- `App.tsx` renderiza un `<header>` fijo con el control del panel (solo si `!navOpen`) y el título de la partida (`activeTitle`); con vista de lista y panel abierto queda como barra vacía con borde (`border-b`).
- `Conversation.tsx` renderiza su propia `<header>` con el bloque `settings` (selects de `playerLanguage`/`gameLanguage` y checkboxes de estilización y streaming): dos cabeceras apiladas cuando hay partida abierta.
- `GameList.tsx`: lista plana ordenada por última actividad (`sortSessions`), fila con candado (bloqueadas), título, «Última actividad» y un único botón de borrar on hover. El contenedor del sidebar ya es scrollable (`min-h-0 flex-1 overflow-y-auto` en `App.tsx`).
- Pie del sidebar: botones fijos «Administración» (solo admins), «Ajustes» y «Cerrar sesión».
- Servidor: `PlaySessionDoc` sin campos `pinned` ni `customTitle`; el título del listado se deriva del catálogo (`gameById.get(s.gameId)?.title ?? s.gameId`, `game-routes.ts`); `PATCH /sessions/:id/settings` admite `playerLanguage`, `gameLanguage` y `stylingEnabled`.
- Preferencias por partida en `session-prefs.ts` (localStorage): streaming y últimos opciones de nueva partida; no hay noción de «última visita».

Decisiones acordadas con el usuario: «Buscar» y «Biblioteca» son _placeholder_ (deshabilitados, sin funcionalidad); el estado fijado se persiste en el servidor.

## Decisiones

### D1. Cabecera única

- `App.tsx` deja de renderizar su `<header>` cuando `view.kind === "conversation"`; en vista de lista solo lo renderiza si `!navOpen` (contiene únicamente el control del panel, necesario para reabrirlo en pantallas estrechas).
- `Conversation.tsx` renderiza la cabecera fusionada con props nuevas: `title: string | null` (pasa `activeTitle` desde `App`), `showNavToggle: boolean` y `onShowNav: () => void` (el control del panel cuando el sidebar está oculto). Disposición: toggle condicional + título a la izquierda; bloque `settings` a la derecha (`flex items-center justify-between gap-3`, con `flex-wrap` como hoy para pantallas estrechas).
- El título efectivo (`customTitle ?? título del juego`) llega ya resuelto en `SessionSummary.title` (D4); `App` lo pasa como `title`.

### D2. Toggles icono de estilización y streaming

- Dos iconos SVG nuevos en el estilo de los existentes (24×24, `stroke="currentColor"`, `aria-hidden`): varita mágica para estilización (`StylingIcon`) y pulso/línea de actividad para streaming (`StreamingIcon`).
- Cada control pasa de checkbox+texto a `<button type="button" aria-pressed={activo} title={texto} aria-label={texto}>` con `title` como tooltip. Comportamiento on hover igual al toggle del panel (`hover:bg-zinc-100`); estado activo diferenciado (p. ej. `bg-zinc-200 text-zinc-900` frente a `text-zinc-400`).
- Se conservan las claves i18n `styling` y `streaming` (tooltip y nombre accesible); la lógica de cambio (`changeSetting` y `setSessionStreaming`) no cambia.

### D3. Fijados en servidor

- `PlaySessionDoc.pinned?: boolean` (heredados sin el campo se leen como `false`, patrón `finished`/`status`).
- `settingsBody` de `PATCH /sessions/:id/settings` se amplía con `pinned?: boolean`; nuevo método `repos.playSessions.setPinned(id, pinned)` (hermano de `setStyling`).
- `GET /sessions` añade `pinned: s.pinned === true` a cada partida.
- Cliente: `SessionSummary.pinned: boolean`; se reutiliza `api.updateSettings(id, { pinned })` para alternar (sin método nuevo).

### D4. Título personalizado

- `PlaySessionDoc.customTitle?: string`. Endpoint nuevo `PATCH /sessions/:id/title` con cuerpo `{ "title": string }`: tras `trim`, debe medir entre 1 y 80 caracteres; si no, 400 `invalid_request`. 404 si la partida no existe o no es del usuario (helper `ownedSession`).
- `GET /sessions` devuelve `title: s.customTitle ?? gameById.get(s.gameId)?.title ?? s.gameId` (título efectivo). `GET /sessions/:id` no añade título (el cliente obtiene el título del listado, como hoy con `activeTitle`).
- UI: «Cambiar título» activa la edición en línea de la fila (input que sustituye al título; Enter o blur guarda vía `api.renameSession`, Escape cancela; ante error se revierte y se muestra el error genérico). Tras guardar, `App` refresca el listado (`loadList`).
- `docs/api.md`: documentar el endpoint nuevo y el campo `title` efectivo + `pinned` en el listado.

### D5. Indicadores de actividad (spinner y punto no leído)

- `session-prefs.ts` añade `getSessionLastSeen(sessionId)` / `setSessionLastSeen(sessionId)` (epoch ms en `frotzia:session:<id>:lastSeen`; mismo envoltorio try/catch que el resto). Se marca al abrir una partida (`onOpen` y también tras crear partida).
- Punto azul: `s.id !== activeId && new Date(s.lastActivityAt).getTime() > lastSeen`. Al visitar la partida se marca `lastSeen` y el punto desaparece.
- Spinner: `Conversation` notifica su estado ocupado con la prop nueva `onBusyChange(busy: boolean)`; `App` guarda `busyId` (id de la partida con turno en curso) y `GameList` muestra el spinner en esa fila.
- Refresco del listado (fuente de frescura del punto): al cambiar de partida, al crear/borrar, en la transición ocupado→libre de la conversación y al recuperar el foco de la ventana (`focus`). No hay push global del servidor: la puntualidad del punto depende de esos refrescos; limitación aceptada y documentada.

### D6. Sección de usuario y menú

- Pie del sidebar: sección pulsable con `UserIcon` (avatar SVG 24 px) a la izquierda; a la derecha, nombre (`me.name ?? me.email ?? proveedor`, patrón `userLabel` del panel admin) y bajo el nombre, en `text-zinc-500`, «Administrador» solo si `me.isAdmin` (decisión: no se muestra otro tipo de usuario).
- Menú desplegable vía portal (anclado sobre la sección, abre hacia arriba), `role="menu"` / `role="menuitem"`, cierre por click fuera y por Escape; elementos: «Administración» (solo `me.isAdmin`), «Ajustes» y «Cerrar sesión», reutilizando `setAdminOpen`, `setSettingsOpen` y `logout`. Los botones fijos actuales desaparecen.

### D7. Estructura del sidebar

- Título `frotzia`: `text-base` → `text-lg` (algo más grande).
- Sección superior: botones «Buscar» (`SearchIcon`, lupa) y «Biblioteca» (`LibraryIcon`, libro) sin texto, `disabled` con `title` descriptivo, a la izquierda del toggle del panel. _Placeholder_ acordado: sin acción.
- `GameList`: dos subsecciones plegables, «Fijados» (arriba) y «Partidas»; cada una con botón cabecera (chevron + texto, `aria-expanded`) cuyo estado plegado vive en el componente (por defecto desplegadas; no se persiste). «Fijados» solo con ≥1 fijada; «Partidas» solo con ≥1 partida. Cada sección ordena por última actividad descendente (reutiliza `sortSessions`).
- Fila de partida: `GamepadIcon` (mando SVG) a la izquierda; título + «Última actividad» (se mantiene); candado de bloqueadas se conserva. Ranura derecha absoluta y común: el indicador (spinner o punto) se muestra sin hover (`group-hover:opacity-0`) y los botones de acción (fijar + «...») se muestran on hover o foco (`opacity-0 group-hover:opacity-100 focus-visible:opacity-100`), ocupando la misma ranura (sobre el indicador).
- Botón de fijado: `aria-pressed` según estado, nombre accesible `dict.pin`/`dict.unpin`. Botón «...»: nombre accesible `dict.gameMenu`; menú con «Cambiar título» y «Eliminar» (este último abre el `ConfirmDialog` existente).

### D8. i18n

Claves nuevas ×6 idiomas (en/es/de/fr/it/pt), con paridad garantizada por `i18n.test.ts`: `search` (Buscar), `library` (Biblioteca), `sidebarPinned` (Fijados), `sidebarGames` (Partidas), `pin` (Fijar), `unpin` (Desfijar), `renameTitle` (Cambiar título), `gameMenu` (Menú de la partida).

### D9. Pruebas

- Servidor: `game-routes.integration.test.ts` (alternar `pinned` vía settings y su reflejo en el listado; `PATCH /sessions/:id/title` válido, vacío/largo rechazado, 404 ajeno; título efectivo del listado), `repositories.integration.test.ts` (`setPinned` y `customTitle`), `api-docs.test.ts` (endpoint documentado y registrado).
- Cliente: `GameList.test.tsx` (subsecciones condicionales y plegables, icono de fila, indicadores spinner/punto, acciones on hover, fijar, renombrar en línea, menú eliminar con confirmación), `App.test.tsx` (cabecera oculta sin partida, sección de usuario y su menú con «Administración» solo para admins, acceso rápido deshabilitado), `Conversation.test.tsx` (cabecera fusionada con título, toggles icono con `aria-pressed` y tooltip), `session-prefs.test.ts` (last seen).

## Riesgos y limitaciones

- La frescura del punto «no leído» depende de los refrescos del listado (D5); sin push global. Aceptado para este cambio.
- El estado plegado de las subsecciones no se persiste entre recargas (estado del componente).
- «Buscar» y «Biblioteca» quedan deshabilitados: un cambio posterior definirá su funcionalidad.
- `GET /sessions/:id` no expone título: el cliente continúa usando el listado para el título activo (sin cambios de contrato en detalle).
