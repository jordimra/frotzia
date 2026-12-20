# Spec Delta

## MODIFIED Requirements

### Requirement: Salida estructurada en Ollama

Cada llamada de traducción o estilización al proveedor Ollama SHALL enviar el esquema JSON correspondiente en el campo `format` de `/api/chat` y MUST tratar como `invalid_response` cualquier respuesta cuyo campo `message.content` no sea JSON o no cumpla `TranslationResultSchema` / `StyleResultSchema`. Un fallo de salida estructurada MUST seguir las reglas ya definidas de traducción fallida y fallback a salida RAW.

#### Scenario: Traducción válida

- **WHEN** el jugador escribe `abre el buzón` en un juego en inglés y Ollama devuelve `{"command":"open mailbox","sourceLanguage":"es","confidence":0.9,"ambiguous":false,"alternatives":[]}`
- **THEN** el sistema envía `open mailbox` a dfrotz

#### Scenario: Contenido fuera de esquema

- **WHEN** Ollama devuelve `message.content` con JSON que no cumple el esquema de estilización
- **THEN** la estilización falla por respuesta inválida y el usuario recibe la salida cruda con aviso RAW solo si el idioma efectivo del juego difiere del `uiLanguage`

### Requirement: Errores tipificados y límite de tiempo

El proveedor SHALL aplicar por petición el timeout efectivo del usuario —`LLM_TIMEOUT_MS` por defecto o el guardado en sus ajustes runtime— mediante cancelación de la petición, y clasificar los fallos en `timeout`, `http_error` (respuesta HTTP no 2xx), `network` (fallo de conexión) o `invalid_response`. Ningún mensaje de error MUST incluir la clave del proveedor ni el contenido completo de la respuesta.

#### Scenario: Ollama detenido

- **WHEN** no hay nada escuchando en `LLM_BASE_URL`
- **THEN** la llamada falla con error de red y el turno continúa con salida cruda y aviso RAW solo si el idioma efectivo del juego difiere del `uiLanguage`

#### Scenario: Modelo no encontrado

- **WHEN** Ollama responde HTTP 404 porque `LLM_MODEL` no está descargado
- **THEN** la llamada falla con error HTTP y el sistema no envía nada a dfrotz en la traducción

#### Scenario: Timeout reducido por el usuario

- **WHEN** un usuario guarda un timeout menor que el tiempo que tarda el proveedor en responder
- **THEN** la llamada falla con error `timeout` y se aplica el fallback correspondiente
