# Tasks

## 1. Servidor: endpoint de curaduría y exposición en el listado

- [x] 1.1 Ampliar `MAX_INTRO_INPUTS` de 10 a 16 en `server/src/game/discovery.ts` (ampliación aprobada durante la curaduría: secuencias validadas de 13 pulsaciones como `Musha hierba.z5` y `hierba.z8` la necesitaban) y exportar `introInputSchema` para reutilizarlo en la ruta de administración. Verificación: tests de `discovery.test.ts` con `MAX_INTRO_INPUTS + 1` (rechazo) y con el tope exacto (aceptado).
- [x] 1.2 Crear `PATCH /admin/games/:gameId/intro-inputs` en `server/src/web/game-routes.ts` (`auth` + `requireAdmin`): valida la lista con `MAX_INTRO_INPUTS`/`MAX_INTRO_INPUT_CHARS` y el refinamiento sin saltos de línea de `discovery.ts` (400 si excede), **sin recortar** entradas; 404 si el gameId no está en el catálogo vivo; fusiona/borra `introInputs` en la entrada del manifiesto con los helpers de `manifest.ts` bajo `manifestQueue` y escritura atómica; lista vacía borra la declaración; recarga el catálogo vivo; responde `{ gameId, introInputs }` (null al quitar); `ManifestError` responde 500 `manifest_error` sin tocar el fichero. Verificación: tests de integración que cubran fijar (con y sin entrada previa en el manifiesto), quitar (lista vacía), entradas con espacios/cadenas vacías persistidas tal cual, >16 entradas, entrada >200 caracteres, entrada con salto de línea, 404, 403 y manifiesto no escribible.
- [x] 1.3 `GET /games` expone `introInputs` solo cuando la lista es no vacía (mismo patrón condicional que `description`). Verificación: tests de listado con juego declarado y sin declarado (el juego sin entradas no incluye la clave) y que el cambio del endpoint se refleje sin reinicio.

## 2. Cliente: API e i18n

- [x] 2.1 `client/src/api.ts`: campo opcional `introInputs?: readonly string[]` en `GameItem` y nueva llamada `updateGameIntroInputs(gameId, introInputs)` (PATCH). Verificación: `npm run build` (tsc) tipa los nuevos tipos.
- [x] 2.2 Claves nuevas en los 6 locales de `client/src/i18n.ts`: `adminGameIntroInputs`, `adminGameIntroInputsHint`, `adminGameIntroInputAdd`, `adminGameIntroInputRemove`, `adminGameIntroInputEnter`; se reutilizan `cancel`, `settingsSave`, `adminGameEdit`, `adminGameFetch`, `adminGameFetchNone`, `adminGameSaved`, `adminGameNotSet`, `libraryDescription`, `gameLanguage`, `adminSaveVerb`. Verificación: pasa el test de paridad de claves i18n.

## 3. Cliente: panel de detalle y editor en AdminDialog

- [x] 3.1 En `AdminDialog.tsx`: filas de la pestaña «Juegos» en solo visualización (mismas columnas de `GAME_ROW_COLS_ADMIN_CLASS`); estado `selectedGameId` con toggle al pulsar fila o icono de lápiz; panel de detalle fijo abajo del modal (clases del panel de la Biblioteca) con los campos editables del juego seleccionado (descripción, idioma, verbo de guardar) y las acciones cancelar, guardar y obtener; cancelar restaura el borrador a los valores vigentes y cierra; guardar cierra y confirma en el pie (`gamesSaved`). Verificación: tests de `AdminDialog.test.tsx` con la API mockeada cubren abrir el panel por fila y por lápiz, deseleccionar, cancelar y guardar idioma/verbo/descripción.
- [x] 3.2 Editor de entradas de introducción en el panel de detalle: una fila por entrada (`input` de una línea con `maxLength` = `MAX_INTRO_INPUT_CHARS`), botón quitar por entrada, botón añadir (deshabilitado al llegar a 16), placeholder de Enter (`adminGameIntroInputEnter`) en las entradas vacías y línea de ayuda (`adminGameIntroInputsHint`); validación en cliente (≤16 entradas, ≤200 caracteres) sin recorte al enviar. Verificación: tests cubren añadir/quitar/editar entradas, límite de 16, entrada vacía visible como Enter y envío sin recorte (espacios conservados).
- [x] 3.3 Guardar encadena `updateGameAdmin` (idioma/verbo cambiados) → `updateGameDescription` (descripción cambiada) → `updateGameIntroInputs` (lista cambiada, comparada por contenido); sincroniza el borrador con lo persistido; los errores se muestran en el pie sin cerrar el panel. Verificación: tests cubren el encadenado (solo endpoints con cambios), la sincronización del borrador y el error de un endpoint intermedio.

## 4. Verificación integral

- [x] 4.1 Ejecutar las suites completas y las comprobaciones del repo: `npx vitest run --root server`, `npx vitest run --root client`, `npm run format`, `npm run lint`, `npm run build` y `openspec validate admin-game-intro-inputs --strict`. Verificación: todo en verde.

## Workflow follow-up

- Commit, push a `origin/master` y despliegue con `node scripts/deploy.mjs --skip-checks`; verificar `curl.exe http://servidor:1111/health`.
- Archiviar el cambio cuando el usuario lo confirme.
