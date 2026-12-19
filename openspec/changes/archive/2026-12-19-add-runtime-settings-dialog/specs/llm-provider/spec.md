# Spec Delta

## MODIFIED Requirements

### Requirement: Selección de proveedor

La configuración SHALL admitir `LLM_PROVIDER` con los valores `openai` (por defecto cuando está ausente) u `ollama`. Cualquier otro valor MUST considerarse configuración inválida y el servidor MUST NOT arrancar. El proveedor usado en cada petición SHALL construirse con la configuración LLM efectiva del usuario solicitante: los valores guardados por el usuario en sus ajustes runtime sobrescriben los de entorno. El proveedor OpenAI-compatible MUST mantener el comportamiento actual.

#### Scenario: Proveedor por defecto

- **WHEN** se configuran `LLM_BASE_URL`, `LLM_MODEL` y `LLM_API_KEY` sin `LLM_PROVIDER`
- **THEN** el sistema usa el proveedor OpenAI-compatible

#### Scenario: Proveedor desconocido

- **WHEN** `LLM_PROVIDER` vale `localai`
- **THEN** el servidor no arranca y el diagnóstico nombra `LLM_PROVIDER` y los valores admitidos

#### Scenario: Proveedor efectivo por usuario

- **WHEN** el despliegue usa `openai` y un usuario guarda `ollama` como proveedor con su URL y modelo
- **THEN** las peticiones de ese usuario se envían a la API nativa del servidor configurado y las de los demás usuarios siguen usando `openai`

### Requirement: Errores tipificados y límite de tiempo

El proveedor SHALL aplicar por petición el timeout efectivo del usuario —`LLM_TIMEOUT_MS` por defecto o el guardado en sus ajustes runtime— mediante cancelación de la petición, y clasificar los fallos en `timeout`, `http_error` (respuesta HTTP no 2xx), `network` (fallo de conexión) o `invalid_response`. Ningún mensaje de error MUST incluir la clave del proveedor ni el contenido completo de la respuesta.

#### Scenario: Ollama detenido

- **WHEN** no hay nada escuchando en `LLM_BASE_URL`
- **THEN** la llamada falla con error de red y el turno continúa con salida cruda y aviso RAW

#### Scenario: Modelo no encontrado

- **WHEN** Ollama responde HTTP 404 porque `LLM_MODEL` no está descargado
- **THEN** la llamada falla con error HTTP y el sistema no envía nada a dfrotz en la traducción

#### Scenario: Timeout reducido por el usuario

- **WHEN** un usuario guarda un timeout menor que el tiempo que tarda el proveedor en responder
- **THEN** la llamada falla con error `timeout` y se aplica el fallback correspondiente
