# Spec Delta

## ADDED Requirements

### Requirement: Exportación del save de una partida

El sistema SHALL permitir al dueño de una partida descargar los bytes de su último save Quetzal válido como fichero, con un nombre derivado de la sesión y el número de turno. Las partidas sin save persistido, incluidos los juegos sin soporte de guardado, MUST responder 404, y las partidas ajenas al usuario MUST tratarse como inexistentes.

#### Scenario: Descargar el último save

- **WHEN** el dueño de una partida solicita la exportación de su save
- **THEN** recibe los bytes del save de mayor número de turno como descarga con nombre de fichero derivado de la sesión y el turno

#### Scenario: Partida sin save

- **WHEN** se exporta el save de una partida que no tiene ningún save persistido
- **THEN** el sistema responde 404

#### Scenario: Partida ajena

- **WHEN** un usuario solicita la exportación del save de una partida de otro usuario
- **THEN** el sistema responde 404

### Requirement: Importación de un save externo

El sistema SHALL aceptar la subida de bytes Quetzal para una partida y MUST validarlos antes de entregarlos a dfrotz: han de formar un `FORM IFZS` con `IFhd` cuyo release, serial y checksum coincidan con la cabecera de la historia. Los que excedan el tamaño máximo MUST rechazarse. En éxito, la partida MUST continuar desde el estado importado, reemplazando su historial anterior de turnos y saves, pues la correspondencia con los turnos de la aplicación no se conoce.

#### Scenario: Importación válida

- **WHEN** se sube un save válido de la misma historia de la partida
- **THEN** la partida pasa a continuar desde el estado del save importado y sus turnos y saves anteriores son reemplazados

#### Scenario: Save de otra historia

- **WHEN** el `IFhd` del fichero subido no coincide con la cabecera de la historia
- **THEN** el sistema responde 400 y la partida no se modifica

#### Scenario: Fichero corrupto

- **WHEN** los bytes subidos no forman un `FORM IFZS` válido o carecen de chunk `IFhd`
- **THEN** el sistema responde 400 y la partida no se modifica

#### Scenario: Tamaño excedido

- **WHEN** el fichero subido excede el tamaño máximo configurado
- **THEN** el sistema lo rechaza y la partida no se modifica
