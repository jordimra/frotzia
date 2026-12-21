# Spec Delta: game-catalog

## ADDED Requirements

### Requirement: Deshabilitación de juegos

El sistema SHALL permitir a los administradores deshabilitar y habilitar juegos del catálogo. Un juego deshabilitado MUST ocultarse del catálogo general, MUST rechazar partidas nuevas y MUST dejar sus partidas existentes en solo lectura: el servidor rechaza comandos, ediciones de turno, reinicios y restauraciones de guardado; solo admite lectura y exportación de saves. El estado MUST persistir entre arranques y la habilitación MUST restaurar el funcionamiento normal.

#### Scenario: Deshabilitar oculta el juego del catálogo

- **WHEN** un administrador deshabilita un juego
- **THEN** el juego deja de aparecer en el catálogo general que consultan los usuarios
- **AND** el fichero de la historia permanece en el servidor

#### Scenario: Partidas nuevas rechazadas

- **WHEN** un usuario intenta crear una partida de un juego deshabilitado
- **THEN** el servidor la rechaza con un error explícito de juego deshabilitado

#### Scenario: Partidas existentes en solo lectura

- **WHEN** un usuario tiene una partida de un juego deshabilitado
- **THEN** puede leer su conversación y exportar sus saves
- **AND** el servidor rechaza el envío de comandos, la edición de turnos, el reinicio y la restauración de guardado con un error explícito de juego deshabilitado

#### Scenario: Habilitar restaura el funcionamiento

- **WHEN** un administrador vuelve a habilitar un juego deshabilitado
- **THEN** el juego reaparece en el catálogo general, se pueden crear partidas nuevas y las partidas existentes vuelven a aceptar comandos

#### Scenario: El estado persiste entre arranques

- **WHEN** el servidor se reinicia con un juego deshabilitado
- **THEN** el juego sigue deshabilitado tras el reinicio
