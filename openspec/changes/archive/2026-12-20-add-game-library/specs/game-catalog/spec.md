# Spec Delta

## ADDED Requirements

### Requirement: Descripción opcional de juegos en el manifiesto

El sistema SHALL aceptar en `catalog.json` la clave opcional `description` por historia, con valor de texto. Una descripción que no sea texto MUST excluir la historia del catálogo y registrar el motivo en el log; sin descripción declarada, el juego no tiene descripción.

#### Scenario: Descripción declarada

- **WHEN** `catalog.json` asigna a una historia una `description` de texto
- **THEN** el juego conserva esa descripción para consultarse en su detalle

#### Scenario: Descripción inválida

- **WHEN** `catalog.json` asigna a una historia una `description` que no es texto
- **THEN** esa historia no entra en el catálogo y el motivo queda registrado en el log

#### Scenario: Sin descripción

- **WHEN** `catalog.json` no declara descripción para una historia
- **THEN** el juego entra en el catálogo sin descripción

### Requirement: Detalle de juego

El sistema SHALL permitir a los usuarios autenticados consultar el detalle de un juego del catálogo: su id, título, versión de máquina Z, release, descripción cuando exista, si admite guardado y su `gameLanguage`. La respuesta MUST NOT exponer rutas del sistema de ficheros ni los identificadores internos de validación (serial y checksum); un `gameId` desconocido MUST responder 404.

#### Scenario: Consultar un juego conocido

- **WHEN** un usuario autenticado consulta el detalle de un `gameId` del catálogo
- **THEN** recibe su id, título, versión, release, descripción cuando existe, `savesSupported` y `gameLanguage`, sin rutas ni serial/checksum

#### Scenario: gameId desconocido

- **WHEN** se consulta el detalle de un `gameId` que no existe en el catálogo
- **THEN** el sistema responde 404
