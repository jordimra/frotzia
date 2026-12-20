# Proposal

## Why

La lista de «Nueva partida» informa de cada juego con su descripción del manifiesto, pero en el catálogo de producción ninguna entrada la declara: curar ~100 descripciones editando `catalog.json` a mano (y reiniciando el contenedor) es inviable. Además, la pestaña de juegos del panel de administración no se llama «Juegos» en ninguno de los idiomas salvo inglés («Partidas» en es/pt, «Partien» en de, «Parties» en fr, «Partite» en it), vocabulario reservado en la app a las sesiones de juego, por lo que el administrador no la reconoce.

## What Changes

- **Corregir la etiqueta de la pestaña de juegos** en los 5 locales no ingleses: «Juegos» / «Spiele» / «Jeux» / «Giochi» / «Jogos» (la pestaña ya existe; lo que fallaba es su nombre).
- **Curaduría de descripciones en la pestaña «Juegos»** del panel de administración:
  - Icono de editar a la derecha de cada fila que activa los campos de esa fila (se mantiene activar la fila al pulsarla).
  - En edición aparecen los botones **cancelar**, **guardar** y **obtener** (iconos svg), junto a los campos de idioma y verbo de guardar ya existentes.
  - Nueva columna «Descripción» editable (texto de hasta 2000 caracteres; vacío deja el juego sin descripción).
  - **Guardar** persiste la descripción en `catalog.json` del directorio de historias (el manifiesto sigue siendo la fuente única de verdad) y recarga el catálogo vivo: el cambio se ve sin reiniciar el servidor.
  - **Obtener** consulta IFDB: busca por el título del juego, toma la primera coincidencia y vuelca su descripción al campo editable para revisión del administrador antes de guardar. Sin coincidencias o con IFDB no disponible, error explícito.
- **Ficha de IFDB con descripción**: la ficha de juego (`GET /ifdb/games/:tuid`) expone la descripción bibliográfica de IFDB cuando existe (el cliente ya la consulta; hoy no la parsea).
- **Endpoint de administración** `PATCH /admin/games/:gameId/description` (solo administradores): valida, escribe el manifiesto de forma atómica y recarga el catálogo.

**Limitación conocida (decisión vigente, sin bypass):** IFDB está bloqueada judicialmente desde la IP del servidor de producción, por lo que «obtener» fallará allí con error explícito de origen no disponible; funcionará donde IFDB sea alcanzable (desarrollo).

**Fuera de alcance:** edición del título desde la UI (sigue siendo curaduría del manifiesto), campos de autor/año (no existen en el modelo de datos) y selector de coincidencias múltiples de IFDB (se toma la primera).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `admin-panel`: la pestaña de juegos se llama «Juegos» en los 6 idiomas y permite curar la descripción de cada juego con botones cancelar/guardar/obtener, activados por un icono de editar.
- `game-catalog`: la descripción de un juego puede fijarse y quitarse desde la superficie de administración; se persiste en `catalog.json` y surte efecto sin reiniciar el servidor.
- `ifdb-import`: la ficha de juego de IFDB expone además la descripción bibliográfica del juego.

## Impact

- **Servidor**: `server/src/web/game-routes.ts` (nueva ruta de administración), `server/src/game/` (escritura atómica del manifiesto con fusión de entradas, reutilizando el patrón del importador IFDB y la serialización de `createSerialQueue`), `server/src/ifdb/client.ts` (parsear `bibliographic.description`) y `server/src/web/ifdb-routes.ts` (exponerla en la ficha).
- **Cliente**: `client/src/components/AdminDialog.tsx` (columna descripción, iconos de acción editar/cancelar/guardar/obtener), `client/src/api.ts` (nueva llamada + descripción en la ficha IFDB), `client/src/i18n.ts` (claves nuevas en los 6 locales y corrección de `adminTabGames`).
- **Tests**: integración del endpoint de descripción (manifiesto fusionado, recarga, vacío borra, 400/403/404), ficha IFDB con descripción, AdminDialog (flujo de edición y obtener con API mockeada), paridad de claves i18n.
- **Sin cambios de esquema** en MongoDB (la descripción no pasa a la base de datos) ni en la API pública de listado/detalle de juegos.
