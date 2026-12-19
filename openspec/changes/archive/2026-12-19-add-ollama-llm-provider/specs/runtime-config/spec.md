# runtime-config Delta

## MODIFIED Requirements

### Requirement: LLM opcional

El LLM SHALL estar activo solo si están definidos los campos obligatorios de su proveedor: `LLM_BASE_URL`, `LLM_MODEL` y, con `LLM_PROVIDER` ausente o `openai`, `LLM_API_KEY`. Si falta alguno o algún `LLM_*` de conexión está definido sin el resto, la configuración MUST considerarse inválida. Con el LLM inactivo, el sistema MUST NOT hacer llamadas al proveedor: las entradas se envían sin traducir y la salida se entrega en crudo con el aviso de salida RAW.

#### Scenario: Sin LLM configurado

- **WHEN** el servidor arranca sin ninguna variable `LLM_*` de conexión y un usuario juega un turno
- **THEN** la entrada llega al juego sin traducir, la salida se entrega en crudo con el aviso de salida RAW y no se realiza ninguna petición de red al LLM

#### Scenario: Configuración parcial del LLM

- **WHEN** están definidos `LLM_BASE_URL` y `LLM_MODEL` con `LLM_PROVIDER` ausente y sin `LLM_API_KEY`
- **THEN** el servidor no arranca y el diagnóstico nombra `LLM_API_KEY` como la variable que falta

#### Scenario: Configuración parcial de Ollama

- **WHEN** están definidos `LLM_PROVIDER=ollama` y `LLM_BASE_URL` pero falta `LLM_MODEL`
- **THEN** el servidor no arranca y el diagnóstico nombra `LLM_MODEL` como la variable que falta

#### Scenario: Aviso al arrancar

- **WHEN** el servidor arranca con el LLM inactivo
- **THEN** el log indica que la traducción y la estilización están desactivadas

## ADDED Requirements

### Requirement: Clave de API opcional con Ollama

Con `LLM_PROVIDER=ollama`, `LLM_API_KEY` SHALL ser opcional: si está vacía el servidor arranca con el LLM activo y, si está definida, SHALL aceptarse e ignorarse.

#### Scenario: Configuración de Ollama sin clave

- **WHEN** están definidos `LLM_PROVIDER=ollama`, `LLM_BASE_URL` y `LLM_MODEL` y `LLM_API_KEY` está vacía
- **THEN** el servidor arranca con el LLM activo usando el proveedor Ollama

#### Scenario: Configuración de Ollama con clave

- **WHEN** están definidos `LLM_PROVIDER=ollama`, `LLM_BASE_URL`, `LLM_MODEL` y `LLM_API_KEY`
- **THEN** el servidor arranca con el LLM activo usando el proveedor Ollama
