# Proposal

## Why

La prueba de conexión LLM (`POST /me/settings/llm/test`) devuelve hoy un único motivo de fallo
genérico —`invalid_response`— para situaciones muy distintas: (a) la configuración efectiva quedó
incompleta (p. ej. `openai` sin clave) y **no se intentó ninguna conexión**, y (b) el proveedor
respondió 2xx pero su contenido no es un JSON estructurado válido. Además los errores HTTP del
proveedor (404 de modelo no encontrado, 401 de clave inválida, 5xx) se funden en el mismo
`invalid_response`. El mensaje que ve el usuario ("Respuesta no válida del modelo") sugiere que el
modelo falló cuando en realidad falta configuración o el proveedor devolvió un error HTTP, lo que
dificulta el diagnóstico. Este caso se observó de forma real al configurar un relay
OpenAI-compatible local.

## What Changes

- Ampliar la taxonomía de fallos tipificados de la prueba de conexión:
  - `not_configured` (nuevo): la configuración LLM efectiva está incompleta; **no se realiza
    ninguna llamada al proveedor**.
  - `http_error` (nuevo): el proveedor respondió con un HTTP no 2xx; el resultado incluye el
    `status` recibido.
  - `invalid_response` (se estrecha): el proveedor respondió 2xx pero el contenido no es JSON
    estructurado válido (no es JSON, o no cumple el esquema).
  - `unreachable` y `timeout`: sin cambios.
- El cliente muestra un mensaje específico para cada motivo y deja de reportar "respuesta no
  válida" cuando el problema es la configuración o un error HTTP del proveedor.
- Cambio de contrato interno cliente↔servidor (coordinado, mismo despliegue): `LlmTestReason`
  añade valores y `LlmTestOutcome` puede llevar `status` para `http_error`. No hay datos
  persistidos ni API pública de terceros afectada.

> Relación con otro cambio: un cambio separado (`allow-keyless-openai-provider`) puede relajar la
> exigencia de clave para `openai`, lo que reducirá la frecuencia de `not_configured` en ese
> proveedor. Este cambio mantiene valor propio: `not_configured` sigue aplicando a datos de
> conexión ausentes y `http_error` es ortogonal a la clave.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `user-runtime-settings`: el requisito "Prueba de conexión del LLM" pasa de tipificar el fallo
  como (inaccesible, timeout o respuesta inválida) a distinguir además configuración incompleta
  (sin llamada) y error HTTP del proveedor.

## Impact

- `server/src/web/settings-routes.ts`: mapeo del endpoint de prueba (config nula →
  `not_configured`; `ProviderError("http_error")` → `http_error` con `status`; resto →
  `invalid_response`).
- `client/src/api.ts`: tipos `LlmTestReason` y `LlmTestOutcome`.
- `client/src/components/SettingsDialog.tsx` y `client/src/i18n.ts`: mensajes por motivo.
- Tests: `server/test/settings-routes.integration.test.ts` y tests de cliente (`api`,
  `SettingsDialog`).
