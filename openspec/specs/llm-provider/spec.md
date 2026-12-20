# llm-provider Specification

## Purpose

Define cómo frotzia selecciona y usa el proveedor LLM configurado (API compatible con OpenAI u Ollama local nativo), garantizando salida estructurada válida, streaming de tokens, contabilidad de uso, errores tipificados y aviso temprano cuando el servidor Ollama o el modelo no están disponibles.

## Requirements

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

### Requirement: Ollama sin clave

Con `LLM_PROVIDER=ollama`, `LLM_API_KEY` SHALL ser opcional y, si está definida, se ignora. El proveedor Ollama MUST hablar con la API nativa `/api/chat` del servidor configurado en `LLM_BASE_URL` y MUST NOT enviar ninguna cabecera de autorización. `LLM_BASE_URL` SHALL aceptar la raíz del servidor (p. ej. `http://127.0.0.1:11434`) o la URL completa del endpoint `/api/chat`.

#### Scenario: Configuración mínima de Ollama

- **WHEN** el servidor arranca con `LLM_PROVIDER=ollama`, `LLM_BASE_URL=http://127.0.0.1:11434`, `LLM_MODEL=gemma4:e2b` y `LLM_API_KEY` vacía
- **THEN** la configuración es válida, el LLM está activo y la petición se envía a `http://127.0.0.1:11434/api/chat`

#### Scenario: URL con endpoint explícito

- **WHEN** `LLM_BASE_URL` es `http://192.168.1.10:11434/api/chat`
- **THEN** el sistema no duplica el sufijo y envía la petición a esa URL

### Requirement: Salida estructurada en Ollama

Cada llamada de traducción o estilización al proveedor Ollama SHALL enviar el esquema JSON correspondiente en el campo `format` de `/api/chat` y MUST tratar como `invalid_response` cualquier respuesta cuyo campo `message.content` no sea JSON o no cumpla `TranslationResultSchema` / `StyleResultSchema`. Un fallo de salida estructurada MUST seguir las reglas ya definidas de traducción fallida y fallback a salida RAW.

#### Scenario: Traducción válida

- **WHEN** el jugador escribe `abre el buzón` en un juego en inglés y Ollama devuelve `{"command":"open mailbox","sourceLanguage":"es","confidence":0.9,"ambiguous":false,"alternatives":[]}`
- **THEN** el sistema envía `open mailbox` a dfrotz

#### Scenario: Contenido fuera de esquema

- **WHEN** Ollama devuelve `message.content` con JSON que no cumple el esquema de estilización
- **THEN** la estilización falla por respuesta inválida y el usuario recibe la salida cruda con aviso RAW solo si el idioma efectivo del juego difiere del `uiLanguage`

### Requirement: Streaming de tokens en Ollama

Cuando la estilización pide streaming, el proveedor Ollama SHALL leer la respuesta NDJSON de `/api/chat` y reenviar al consumidor cada fragmento de `message.content` en cuanto llega, acumulando el texto completo para devolver el resultado estructurado al final. Un flujo interrumpido o truncado MUST tratarse como `invalid_response`.

#### Scenario: Tokens incrementales

- **WHEN** Ollama responde con varios objetos NDJSON con deltas de contenido y un objeto final `done: true`
- **THEN** el consumidor recibe los deltas en orden y el resultado final contiene el texto acumulado parseado como JSON

#### Scenario: Flujo truncado

- **WHEN** la conexión se corta antes de `done: true`
- **THEN** la llamada falla con error de respuesta inválida y se aplica el fallback a salida RAW

### Requirement: Contabilidad de uso en Ollama

Al completar una llamada, el proveedor Ollama SHALL informar de los tokens consumidos sumando `prompt_eval_count` y `eval_count` cuando estén presentes, para que la cuota diaria los registre. Si el proveedor no devuelve esas cifras, MUST informar de cero tokens.

#### Scenario: Respuesta con contadores

- **WHEN** Ollama devuelve `prompt_eval_count: 120` y `eval_count: 45`
- **THEN** se informan 165 tokens a la contabilidad de uso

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

### Requirement: Aviso de disponibilidad del modelo local

Cuando `LLM_PROVIDER=ollama`, el arranque y el comando de comprobación SHALL consultar el servidor Ollama para saber si responde y si `LLM_MODEL` aparece entre sus modelos. Si no responde o el modelo falta, MUST registrar un aviso que nombre el problema y cómo corregirlo, sin impedir el arranque del servidor.

#### Scenario: Ollama disponible con modelo

- **WHEN** el servidor arranca con `LLM_PROVIDER=ollama` y `/api/tags` incluye `gemma4:e2b`
- **THEN** no se registra ningún aviso de disponibilidad del LLM

#### Scenario: Modelo sin descargar

- **WHEN** Ollama responde pero no incluye `LLM_MODEL`
- **THEN** se registra un aviso indicando que el modelo no está descargado y el comando de comprobación lo muestra como aviso sin terminar con error

#### Scenario: Ollama inaccesible al arrancar

- **WHEN** `LLM_BASE_URL` apunta a un puerto sin servicio
- **THEN** el servidor arranca igualmente y registra un aviso de que el proveedor LLM no responde
