# Proposal

## Why

frotzia se instala en la máquina de cada usuario (docker compose), pero la carpeta de juegos está fija en `STORIES_DIR` y todos los usuarios ven el mismo catálogo. El proyecto crecerá como instalación local con bibliotecas personales: cada usuario necesita señalar la subcarpeta de sus juegos dentro de la carpeta montada, y la interfaz debe seguir usable cuando una biblioteca crece mucho (más de una decena de juegos) o cuando el fichero de una partida en curso desaparece.

## What Changes

- `STORIES_DIR` pasa a ser la **raíz del árbol de juegos** montada en el contenedor (el montaje docker no cambia). Cada usuario elige desde sus ajustes una **subcarpeta relativa** de esa raíz como su carpeta de juegos; sin override, la raíz entera (comportamiento actual). Al cambiar la subcarpeta, la lista de juegos se recarga de inmediato, sin redesplegar.
- El catálogo de juegos se resuelve **por usuario**: descubrimiento y validación de cabeceras en la subcarpeta efectiva, con caché en memoria. Los documentos de juego en MongoDB se namespacean por subcarpeta (`<subcarpeta>/<gameId>`; la raíz conserva el `gameId` pelado, sin migración).
- Selector de juego: si hay más de 10 juegos, el `<select>` muestra los primeros 10 y una opción «Más juegos...» que abre un **diálogo con la lista completa, ordenable por título y con filtro de texto**.
- Partidas cuya carpeta o fichero de juego **ya no existe**: se pueden abrir y ver todo el progreso, y borrar; MUST NO permitirse turnos nuevos, `/deshacer`, edición de mensajes (rollback), `/reiniciar` ni guardado. La UI marca la partida («juego no disponible») y deshabilita la entrada.
- Nuevo ajuste de usuario `gamesDir` (subcarpeta relativa, validada contra la raíz; `null` vuelve a la raíz), con su campo en el diálogo de ajustes e i18n en los 6 idiomas.
- Documentación: README y `.env.example` explican la semántica de raíz + subcarpetas. Sin cambios en `docker-compose` ni en `deploy.mjs`.

Sin BREAKING: el default (raíz, sin override) reproduce el comportamiento actual; sesiones y documentos existentes siguen resolviéndose igual.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `game-catalog`: la historia se resuelve dentro de la subcarpeta efectiva del usuario bajo la raíz configurada (validada con `realpath`); el listado del catálogo es por usuario según su carpeta efectiva; los juegos de subcarpetas se registran en MongoDB con id namespaceado y se sincronizan al cargarse su catálogo.
- `user-runtime-settings`: parámetro configurable nuevo `gamesDir` (subcarpeta relativa de la raíz de juegos), con validación (ruta relativa, sin `..`, dentro de la raíz), resolución sobre el default (raíz) y campo en el diálogo de ajustes.
- `game-runtime`: una partida cuyo juego ya no está en su namespace queda en modo solo lectura: turnos, rollback, reinicio y guardado se rechazan con un error identificable (`game_unavailable`); ver el historial y borrar la partida siguen permitidos; el listado y el detalle informan disponibilidad del juego.
- `chat-interface`: selector de juego colapsado a 10 entradas con «Más juegos...» y diálogo de lista completa (orden por título, filtro de texto); indicador de «juego no disponible» en la conversación con entrada deshabilitada; campo de carpeta de juegos en el diálogo de ajustes; textos i18n nuevos en los 6 idiomas.

## Impact

- **Servidor**: `game/discovery.ts` y `game/catalog.ts` (descubrimiento por subcarpeta, ids namespaceados), `game/catalog-sync.ts` (sync lazy por namespace), `store/repositories.ts` (`GameDoc.saves`, id namespaceado, `PlaySessionDoc.gamesDir`), `settings/resolve.ts` y `settings/patch.ts` (override `gamesDir`), `web/settings-routes.ts` (validación y vista), `web/game-routes.ts` (catálogo por usuario, gating de partidas sin juego, listado con disponibilidad), caché de catálogos nueva.
- **Cliente**: `GameList.tsx` (colapso + diálogo), nuevo `MoreGamesDialog`, `SettingsDialog.tsx` (campo `gamesDir`), `Conversation.tsx` (modo solo lectura), `api.ts` y `i18n.ts` (tipos y textos en 6 idiomas).
- **Documentación/despliegue**: `README.md`, `.env.example`. `docker-compose*.yml` sin cambios (el montaje `${STORIES_DIR}:/srv/stories:ro` ya existe).
- **Sin dependencias nuevas.** Ruta de administración `/admin/games/:gameId/language`: los ids con subcarpeta viajan percent-encoded (riesgo de enrutado registrado en design).
