# Tasks — redesign-main-layout

## 1. Servidor: fijados y título personalizado

- [x] 1.1 Añadir `pinned?: boolean` y `customTitle?: string` a `PlaySessionDoc` (`server/src/store/repositories.ts`) con los helpers de lectura por defecto (`pinned` falso, `customTitle` ausente) y el método `playSessions.setPinned(id, pinned)`. Verificación: `repositories.integration.test.ts` — fijar/desfijar persiste y se lee por defecto en documentos heredados.
- [x] 1.2 Ampliar `settingsBody` de `PATCH /sessions/:id/settings` con `pinned?: boolean` y reflejarlo en la respuesta; añadir `pinned` al mapeo de `GET /sessions`. Verificación: `game-routes.integration.test.ts` — alternar `pinned` vía settings y verlo en el listado.
- [x] 1.3 Crear `PATCH /sessions/:id/title` (cuerpo `{ "title": string }`; tras `trim`, 1–80 caracteres o 400 `invalid_request`; 404 con `ownedSession`) que guarda `customTitle`; `GET /sessions` devuelve el título efectivo `customTitle ?? título del juego ?? gameId`. Verificación: `game-routes.integration.test.ts` — renombrar, rechazar vacío/largo, 404 de partida ajena y título efectivo en el listado.
- [x] 1.4 Documentar en `docs/api.md` el endpoint `PATCH /sessions/:id/title` y los campos nuevos (`pinned`, `title` efectivo) del listado. Verificación: `api-docs.test.ts` pasa.

## 2. Cliente: API, preferencias e i18n

- [x] 2.1 `client/src/api.ts`: `SessionSummary.pinned`; método `renameSession(id, title)` (`PATCH /sessions/:id/title`); `updateSettings` acepta `pinned`. Verificación: typecheck del cliente; `api.test.ts` si aplica.
- [x] 2.2 `client/src/session-prefs.ts`: `getSessionLastSeen`/`setSessionLastSeen` (epoch ms por partida, mismo envoltorio try/catch). Verificación: `session-prefs.test.ts` — guardar/leer y tolerancia a almacenamiento no disponible.
- [x] 2.3 `client/src/i18n.ts`: claves nuevas ×6 idiomas (`search`, `library`, `sidebarPinned`, `sidebarGames`, `pin`, `unpin`, `renameTitle`, `gameMenu`). Verificación: `i18n.test.ts` — paridad con inglés y texto no vacío en los seis idiomas.

## 3. Sidebar: secciones, filas e indicadores

- [x] 3.1 `App.tsx`: título del sidebar a `text-lg`; botones de acceso rápido «Buscar» (lupa) y «Biblioteca» deshabilitados con tooltip, a la izquierda del toggle del panel. Verificación: `App.test.tsx` — presentes y deshabilitados.
- [x] 3.2 `GameList.tsx`: subsecciones plegables «Fijados» y «Partidas» (cabecera con chevron y `aria-expanded`, estado en el componente, «Fijados» solo con ≥1 fijada, «Partidas» solo con ≥1 partida, orden por última actividad). Verificación: `GameList.test.tsx` — visibilidad condicional, plegado/desplegado y orden.
- [x] 3.3 `GameList.tsx`: fila con icono de mando (`GamepadIcon`), título, «Última actividad» y candado conservado; ranura derecha común para indicador y acciones. Verificación: `GameList.test.tsx` — icono presente y datos de fila intactos.
- [x] 3.4 `GameList.tsx`: botones de acción on hover/foco sobre la ranura del indicador — fijar/desfijar (`aria-pressed`, `pin`/`unpin`) y menú «...» con «Cambiar título» (edición en línea: Enter/blur guarda, Escape cancela, error revierte) y «Eliminar» (mantiene `ConfirmDialog`). Verificación: `GameList.test.tsx` — fijar, renombrar en línea (éxito y error) y borrar con confirmación.
- [x] 3.5 Indicadores de actividad: spinner para la partida ocupada (`onBusyChange` de `Conversation` → `busyId` en `App` → fila) y punto azul de no leído (`lastActivityAt > lastSeen`, `lastSeen` marcado al abrir; refresco del listado al cambiar de partida, crear/borrar, transición ocupado→libre y `focus` de ventana). Verificación: `GameList.test.tsx` — spinner, punto, desaparición al visitar y ausencia de indicador sin actividad.

## 4. Cabecera única y toggles icono

- [x] 4.1 `Conversation.tsx`: cabecera fusionada con props `title`, `showNavToggle` y `onShowNav` — título a la izquierda (tras el toggle condicional) y bloque `settings` a la derecha; `App.tsx` deja de renderizar su cabecera en conversación y en lista solo la renderiza con `!navOpen`. Verificación: `Conversation.test.tsx` y `App.test.tsx` — cabecera única con título, sin cabecera en lista con panel abierto.
- [x] 4.2 `Conversation.tsx`: sustituir los checkboxes de estilización y streaming por botones-icono (`StylingIcon`/`StreamingIcon`) con `aria-pressed`, `title` y `aria-label` con el texto vigente; mismo comportamiento on hover que el toggle del panel. Verificación: `Conversation.test.tsx` — toggles con nombre accesible, tooltip y estado; la lógica de cambio no se rompe.

## 5. Sección de usuario y menú

- [x] 5.1 `App.tsx`: sustituir los botones fijos del pie por la sección de usuario (avatar `UserIcon` 24 px, nombre, «Administrador» solo si `me.isAdmin`) que abre un menú portal (`role="menu"`, cierre por click fuera y Escape) con «Administración» (solo admins), «Ajustes» y «Cerrar sesión», reutilizando los handlers existentes. Verificación: `App.test.tsx` — sección con datos del usuario, menú con las acciones correctas según rol y acciones que abren diálogo/cierre de sesión.

## 6. Verificación global

- [x] 6.1 `npm run lint` y `npm run format:check` pasan sin cambios pendientes.
- [x] 6.2 Suite completa de servidor y cliente (`npm test`) pasa.
- [x] 6.3 `openspec validate redesign-main-layout --strict` pasa sin warnings.
