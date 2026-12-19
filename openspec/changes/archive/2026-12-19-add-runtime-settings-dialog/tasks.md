# Tasks

## 1. Servidor: almacenamiento y resolución de ajustes

- [x] 1.1 Añadir el repositorio `userSettings` (colección con un documento por usuario: subdocumentos `llm`, `thresholds`, `quotas` y `updatedAt`) en `server/src/store/repositories.ts`, con get y set/unset por `_id`. Verificar con tests unitarios del repositorio (guardar, leer, eliminar campo override, aislamiento por usuario).
- [x] 1.2 Crear `server/src/settings/resolve.ts` con la función pura de resolución efectiva (override campo a campo sobre defaults, regla de clave de D5: la clave de entorno solo si no se sobrescribe `provider` ni `baseUrl`; configuración LLM efectiva completa o `null`). Verificar con tests unitarios que cubran: usuario sin overrides, override de modelo manteniendo clave de entorno, override de URL sin clave con `openai` (rechazo), `ollama` sin clave, y grupo LLM incompleto.

## 2. Servidor: API de ajustes

- [x] 2.1 Crear `server/src/web/settings-routes.ts` registrado en `index.ts` con `preHandler: [authenticate]`: `GET /me/settings` (valores efectivos + `hasApiKey`, nunca el valor de la clave) y `PATCH /me/settings` (`uiLanguage`, `llm`, `thresholds`, `quotas`; validación Zod estilo `config.ts`; valor = override, `null` = eliminar override, ausente = sin cambios; 400 `invalid_settings` sin guardado parcial). Verificar con tests de integración: 401 sin sesión, 403 CSRF en PATCH, validación de campos inválidos, aislamiento entre usuarios, eliminación de override con `null` y persistencia tras recrear el app.
- [x] 2.2 Implementar `POST /me/settings/llm/test`: candidatos del cuerpo fusionados sobre la config efectiva; sonda ollama vía `ollama-probe.ts` (`/api/tags`, sin cuota) y llamada mínima real para `openai`-compatible (entrada fija corta, `max_tokens` pequeño, timeout efectivo, con cuota); respuesta `{ ok } | { ok: false, reason: unreachable | timeout | invalid_response }` sin secretos. Verificar con tests de integración usando fetch/proveedor falso: éxito, servidor inaccesible, timeout y modelo ausente en ollama.

## 3. Servidor: cableado de la configuración efectiva

- [x] 3.1 Refactorizar `LlmQuota` para recibir `requestsPerMinute` y `dailyTokenBudget` por llamada (`acquire`/`guard`/`guardStyle`) y construir el proveedor de cada petición con la configuración LLM efectiva del usuario (incluido su timeout y su clave; `DisabledLlmProvider` si no hay efectiva). Verificar: los tests de cuota y traducción/estilización existentes siguen en verde y hay tests nuevos de límites efectivos por usuario y de proveedor elegido por override (usuario con `ollama` propio en servidor `openai`).
- [x] 3.2 Sustituir en `index.ts`/`game-routes.ts` los umbrales estáticos por los efectivos del usuario en el turno: `confidenceThreshold` de `resolveInput`, umbrales de `observeGameOutput` y timeout de estilización. Verificar con tests de integración: umbral de traducción elevado pide desambiguación, texto mínimo de detección elevado no confirma el idioma y un usuario sin overrides usa los defaults de `config.ts`.
- [x] 3.3 Verificar el comportamiento speccado de `runtime-config`: servidor arrancado sin `LLM_*` con un usuario que guarda configuración completa (ese usuario traduce/estiliza, los demás en comportamiento LLM inactivo) y validación de arranque sin cambios. Verificar con tests de integración que cubran ambos casos.

## 4. Cliente: API, traducciones y diálogo

- [x] 4.1 Añadir a `client/src/api.ts` los métodos `getMySettings()`, `updateMySettings(payload)` y `testLlmConnection(candidate?)` con sus tipos (incluido `hasApiKey`). Verificar con la compilación (`npm run build`) y un test unitario de `api.ts` que verifique las rutas y el cuerpo enviado.
- [x] 4.2 Añadir las claves de traducción nuevas del diálogo (secciones, campos LLM, avanzado, prueba de conexión y sus resultados, mensajes de error) a los 6 idiomas de `client/src/i18n.ts`, reutilizando `settings` y `uiLanguage`. Verificar con `client/src/i18n.test.ts` (completeness de diccionarios) y `npm run build`.
- [x] 4.3 Crear `client/src/components/SettingsDialog.tsx` (patrón portal de `ConfirmDialog`/`NewGameDialog`): secciones Interfaz, LLM (proveedor, URL, modelo, clave `type="password"` con placeholder según `hasApiKey`, timeout, botón "Probar conexión" con resultado `role="status"`) y Avanzados plegable oculto de primeras; formulario inicializado desde `GET /me/settings`, guardado solo de campos sucios en un único `PATCH`, cancelar sin cambios y error 400/de red mostrado sin cerrar ni perder valores. Verificar con `SettingsDialog.test.tsx`: apertura, avanzada oculta, guardado solo sucios, cancelación, error manteniendo el diálogo y resultado de prueba de conexión.
- [x] 4.4 Reordenar `client/src/App.tsx`: pie fijo del panel lateral con "Ajustes" encima de "Cerrar sesión" (`GameList` en `flex-1`), retirada del selector de idioma y del logout de la cabecera (queda control de panel + título de partida) y estado de apertura del diálogo. Verificar actualizando `App.test.tsx`: controles en el panel, cabecera sin los controles retirados, logout desde el panel y apertura del diálogo; suite de cliente en verde.

## 5. Verificación integral

- [x] 5.1 Ejecutar `npm test`, `npm run lint`, `npm run format:check` y `npm run build` con todo en verde, y `openspec validate add-runtime-settings-dialog --strict` sin errores ni avisos.

## Workflow follow-up

- Revisar los artefactos del cambio con el usuario antes de aplicar.
- Desplegar con `npm run deploy` y verificar con `curl.exe http://servidor:1111/health` tras el despliegue.
- Archivar el cambio (`openspec archive`) cuando la implementación esté verificada y revisada.
