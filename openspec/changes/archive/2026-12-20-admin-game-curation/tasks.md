# Tasks

## 1. Servidor: manifiesto compartido y descripción en la ficha IFDB

- [x] 1.1 Extraer `server/src/game/manifest.ts` con la lectura tolerante del manifiesto (`readManifestStories`) y una escritura atómica (tmp + rename) que fusione una entrada conservando el resto; el importador IFDB delega en ellos sin cambio de comportamiento. Verificación: pasan los tests de integración de importación IFDB existentes.
- [x] 1.2 `viewgameSchema` de `server/src/ifdb/client.ts` parsea `bibliographic.description` y `IfdbGame` la expone; `GET /ifdb/games/:tuid` la devuelve cuando existe y la omite si no. Verificación: tests de cliente/rutas con ficha con y sin descripción.

## 2. Servidor: endpoint de curaduría de descripciones

- [x] 2.1 Crear `PATCH /admin/games/:gameId/description` en `server/src/web/game-routes.ts` (`auth` + `requireAdmin`): valida contra `MAX_DESCRIPTION_CHARS` (400 si excede), 404 si el gameId no está en el catálogo vivo, fusiona/borra `description` en la entrada del manifiesto vía los helpers de 1.1 con cola serializada y escritura atómica, recarga el catálogo vivo y responde `{ gameId, description }` (null al borrar); manifiesto ilegible/no escribible responde error explícito sin tocar el fichero. Verificación: tests de integración que cubran fijar (con y sin entrada previa en el manifiesto), quitar (valor vacío), descripción demasiado larga, 404, 403 y manifiesto no escribible, y que el listado `GET /games` refleje el cambio sin reinicio.

## 3. Cliente: i18n y API

- [x] 3.1 Corregir `adminTabGames` en es («Juegos»), de («Spiele»), fr («Jeux»), it («Giochi») y pt («Jogos») y añadir las claves nuevas (`adminGamesColDescription`, `adminGameEdit`, `adminGameFetch`, `adminGameFetchNone`) en los 6 locales; el cancelar reutiliza la clave existente `cancel`. Verificación: pasa el test de paridad de claves i18n.
- [x] 3.2 `client/src/api.ts`: nueva llamada `updateGameDescription` (PATCH) y campo `description` opcional en el tipo de la ficha IFDB. Verificación: `npm run build` (tsc) tipa los nuevos tipos.

## 4. Cliente: pestaña «Juegos» del panel de administración

- [x] 4.1 En `AdminDialog.tsx`: columna «Descripción» (truncada en visualización, `input` en edición), icono de editar en Acciones que activa la fila, botones cancelar/guardar/obtener durante la edición, campo `description` en `GameForm`, cancelar restaura valores vigentes, guardar compara/valida longitud y llama a `updateGameDescription`, obtener busca por título en IFDB y vuelca la descripción de la primera coincidencia al campo (sin coincidencias o error: mensaje explícito sin tocar campos). Verificación: tests de `AdminDialog.test.tsx` con la API mockeada cubren etiqueta de la pestaña, activar por icono, cancelar, guardar descripción (incluido vaciarla) y obtener (con coincidencia, sin coincidencias y con error).

## 5. Verificación integral

- [x] 5.1 Ejecutar las suites completas y las comprobaciones del repo: `npx vitest run --root server`, `npx vitest run --root client`, `npm run format`, `npm run lint`, `npm run build` y `openspec validate admin-game-curation --strict` (y `--all --strict`). Verificación: todo en verde.

## Workflow follow-up

- Commit, push a `origin/master` y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archiviar el cambio cuando el usuario lo confirme.
