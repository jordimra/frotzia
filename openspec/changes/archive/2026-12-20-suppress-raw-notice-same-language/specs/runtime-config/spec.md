# Spec Delta

## MODIFIED Requirements

### Requirement: LLM opcional

El LLM SHALL estar activo solo si están definidos los campos obligatorios de su proveedor: `LLM_BASE_URL`, `LLM_MODEL` y, con `LLM_PROVIDER` ausente o `openai`, `LLM_API_KEY`. Si falta alguno o algún `LLM_*` de conexión está definido sin el resto, la configuración MUST considerarse inválida. Con el LLM inactivo para un usuario, el sistema MUST NOT hacer llamadas al proveedor: las entradas se envían sin traducir y la salida se entrega en crudo con el aviso de salida RAW si los idiomas difieren.

#### Scenario: Sin LLM configurado

- **WHEN** el servidor arranca sin ninguna variable `LLM_*` de conexión y un usuario sin ajustes guardados juega un turno
- **THEN** la entrada llega al juego sin traducir, la salida se entrega en crudo con el aviso de salida RAW si los idiomas difieren y no se realiza ninguna petición de red al LLM

#### Scenario: Configuración parcial del LLM

- **WHEN** están definidos `LLM_BASE_URL` y `LLM_MODEL` con `LLM_PROVIDER` ausente y sin `LLM_API_KEY`
- **THEN** el servidor no arranca y el diagnóstico nombra `LLM_API_KEY` como la variable que falta

#### Scenario: Configuración parcial de Ollama

- **WHEN** están definidos `LLM_PROVIDER=ollama` y `LLM_BASE_URL` pero falta `LLM_MODEL`
- **THEN** el servidor no arranca y el diagnóstico nombra `LLM_MODEL` como la variable que falta

#### Scenario: Aviso al arrancar

- **WHEN** el servidor arranca con el LLM inactivo
- **THEN** el log indica que la traducción y la estilización están desactivadas

#### Scenario: LLM inactivo con idioma del juego e interfaz coincidentes

- **WHEN** el LLM está inactivo para el usuario y el idioma efectivo del juego coincide con su `uiLanguage`
- **THEN** la salida se entrega en crudo sin aviso de salida RAW y no se realiza ninguna petición de red al LLM
