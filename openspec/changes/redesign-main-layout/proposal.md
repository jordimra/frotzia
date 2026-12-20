# Proposal

## Why

La pantalla principal ha acumulado fricción de interfaz: con ninguna partida abierta queda una barra de cabecera vacía («línea fea»), con una partida abierta se apilan dos cabeceras (título arriba, ajustes debajo) que separan controles relacionados, el listado del sidebar es plano (sin secciones, sin estado por partida y con un único botón de borrar), y las acciones de cuenta ocupan espacio fijo en la parte baja del panel. Una única revisión coherente del layout principal resuelve todo de una pasada.

## What Changes

- **Cabecera única**: se oculta cuando no hay partida abierta; cuando la hay, titulo a la izquierda y ajustes de la partida alineados a la derecha en una sola cabecera. El texto «Estilización» y «Mostrar salida en streaming» se sustituye por toggles icono SVG representativos (el texto pasa a tooltip).
- **Sidebar**: título algo más grande; botones de acceso rápido «Buscar» (lupa) y «Biblioteca» como _placeholder_ deshabilitado junto al control del panel; subsecciones plegables «Fijados» y «Partidas» (invisibles cuando no hay contenido); listado desplazable; icono de mando por partida; mantenimiento de «Última actividad»; indicadores de actividad por fila (spinner de espera o punto azul de no leído); el botón «Eliminar» se sustituye por un botón de fijado y un menú «...» («Cambiar título», «Eliminar»), visibles solo on hover y sobre el área del indicador.
- **Servidor**: persistencia del estado fijado (`pinned`) en cada partida y título personalizado por partida (nuevo endpoint `PATCH /sessions/:id/title`); el listado expone `pinned` y el título efectivo (personalizado o del juego).
- **Sección de usuario**: los botones fijos «Administración»/«Ajustes»/«Cerrar sesión» de la parte baja del panel se sustituyen por una sección de usuario (avatar, nombre y «Administrador» cuando aplica) que abre un menú con esas acciones.

## Capabilities

### New Capabilities

Ninguna: todo el cambio es comportamiento de la interfaz de chat y de sus endpoints de partida ya cubiertos por capacidades existentes.

### Modified Capabilities

- `chat-interface`: cabecera superior (cabecera única + ajustes icono), barra lateral de partidas (subsecciones, acceso rápido, indicadores, acciones on hover), controles de cuenta del panel (sección de usuario con menú), estilo de los botones de acción del panel, listado de partidas (título efectivo). Requisitos nuevos: acciones por partida en el panel, partidas fijadas en el servidor, indicadores de actividad en el listado y cambio de título de partida.

## Impact

- Cliente: `client/src/App.tsx` (layout, cabecera, sección de usuario, cableado de indicadores), `client/src/components/GameList.tsx` (secciones, filas, acciones), `client/src/components/Conversation.tsx` (cabecera fusionada, toggles icono), `client/src/session-prefs.ts` (última visita por partida), `client/src/api.ts` (tipos y métodos nuevos), `client/src/i18n.ts` (claves nuevas ×6 idiomas) y sus tests (`App.test.tsx`, `GameList.test.tsx`, `Conversation.test.tsx`, `i18n.test.ts`).
- Servidor: `server/src/store/repositories.ts` (`pinned` y `customTitle` en `PlaySessionDoc`), `server/src/web/game-routes.ts` (settings, título, listado), `docs/api.md`.
- Contratos: aditivos (`pinned` y `title` efectivo en el listado; endpoint nuevo de título). No se rompen contratos existentes.
- Sin cambios en despliegue ni en variables de entorno.
