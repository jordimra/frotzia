# Spec Delta

## MODIFIED Requirements

### Requirement: LLM opcional

El LLM SHALL estar activo solo si están definidos los campos obligatorios de su proveedor: `LLM_BASE_URL`, `LLM_MODEL` y, con `LLM_PROVIDER` ausente o `openai`, `LLM_API_KEY`. Si falta alguno o algún `LLM_*` de conexión está definido sin el resto, la configuración MUST considerarse inválida. Con el LLM inactivo para un usuario, el sistema MUST NOT hacer llamadas al proveedor: las entradas se envían sin traducir y la salida se entrega en crudo con el aviso de salida RAW.

#### Scenario: Sin LLM configurado

- **WHEN** el servidor arranca sin ninguna variable `LLM_*` de conexión y un usuario sin ajustes guardados juega un turno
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

### Requirement: LLM efectivo por usuario

La actividad del LLM para un usuario SHALL determinada por su configuración LLM efectiva (`user-runtime-settings`): un usuario con una configuración efectiva completa tiene el LLM activo aunque el arranque no definiera ninguna `LLM_*`, y un usuario sin configuración efectiva completa recibe el comportamiento de LLM inactivo aunque el arranque tuviera el LLM activo. La validación del arranque con variables de entorno MUST mantenerse como está.

#### Scenario: Usuario con LLM propio en servidor sin LLM

- **WHEN** el servidor arranca sin variables `LLM_*` y un usuario guarda una configuración LLM completa en sus ajustes
- **THEN** ese usuario traduce y estiliza con su proveedor y los demás usuarios conservan el comportamiento de LLM inactivo

#### Scenario: Override que deja al usuario sin LLM

- **WHEN** el arranque define el LLM y un usuario guarda una configuración efectiva incompleta para su proveedor
- **THEN** el guardado se rechaza con 400 y el usuario conserva su configuración anterior
