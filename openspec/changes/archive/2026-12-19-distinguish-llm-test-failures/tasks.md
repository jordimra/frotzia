# Tasks

## 1. Llevar el status HTTP en el error del proveedor (servidor)

- [x] 1.1 Añadir un campo opcional `status: number` a `ProviderError` en `server/src/llm/openai-compatible.ts` y pasarlo en los dos lanzamientos `http_error` (`openai-compatible.ts` y `ollama-provider.ts`, donde ya está `res.status` a mano); verificar con tests unitarios de `openai-compatible.test.ts` y `ollama-provider.test.ts` que `err.status` coincide con el código HTTP en un fallo `http_error`.

## 2. Mapear motivos distintos en la prueba de conexión (servidor)

- [x] 2.1 Actualizar el mapeo de `POST /me/settings/llm/test` en `server/src/web/settings-routes.ts`: configuración efectiva `null` → `{ ok: false, reason: "not_configured" }` sin llamada; `ProviderError("http_error")` → `{ ok: false, reason: "http_error", status: err.status ?? 0 }`; resto de `ProviderError` → `invalid_response`; mantener `network`→`unreachable`, `timeout`→`timeout` y `LlmLimitError`→429; verificar con casos de `server/test/settings-routes.integration.test.ts` para configuración incompleta (`not_configured`), proveedor 404 (`http_error` con `status`) y 2xx no JSON (`invalid_response`).

## 3. Tipos y mensajes del resultado de la prueba (cliente)

- [x] 3.1 Actualizar `LlmTestReason` y `LlmTestOutcome` en `client/src/api.ts` a la unión discriminada que añade `not_configured` y `http_error` (con `status: number` obligatorio sólo en este); verificar que `client/src/api.test.ts` pasa y que `tsc` compila la nueva forma.
- [x] 3.2 Añadir en `client/src/i18n.ts` las entradas para `not_configured` y `http_error` (con el `<status>`) en todos los idiomas de la UI y renderizar el motivo correspondiente en `client/src/components/SettingsDialog.tsx`; verificar con `client/src/components/SettingsDialog.test.tsx` que cada nuevo motivo muestra su mensaje.

## 4. Verificación de integración

- [x] 4.1 Ejecutar `npm test`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate distinguish-llm-test-failures --strict`; los cinco en verde y `--strict` sin warnings.

## Workflow follow-up

- Desplegar con `npm run deploy` (servidor y cliente atómicos) y comprobar `curl http://servidor:1111/health`.
- Probar manualmente el diálogo de conexión con una configuración incompleta (p. ej. `openai` sin clave) y con un modelo que devuelva 404.
- Archivar el cambio cuando se satisfagan los requisitos de revisión del proyecto.
