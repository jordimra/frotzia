# game-runtime Spec Delta

## ADDED Requirements

### Requirement: El juego de una partida se resuelve en su carpeta de origen

El sistema SHALL registrar en cada partida la carpeta de juegos en que se creó y resolver el fichero de sus operaciones (turnos, rollback, reinicio y rehidratación) en esa carpeta, con independencia de la carpeta efectiva vigente del usuario. MUST NOT afectar a las partidas existentes el cambio posterior de la carpeta efectiva mientras el fichero siga disponible.

#### Scenario: Partida sobrevive al cambio de carpeta

- **WHEN** un usuario con una partida creada en `clasics` cambia su carpeta efectiva a `otras` y envía un turno
- **THEN** el turno se ejecuta sobre la partida, resuelta en `clasics`, mientras el fichero exista

#### Scenario: Creación restringida a la carpeta efectiva

- **WHEN** un usuario intenta crear una partida de un juego que no está en su carpeta efectiva actual
- **THEN** el sistema responde 404 sin crear la partida

### Requirement: Operaciones de una partida sin juego disponible

Cuando el fichero o la carpeta de una partida dejan de estar disponibles, el sistema MUST rechazar los turnos nuevos, la edición de mensajes, el reinicio y el guardado con un error identificable `game_unavailable` sin efectos, y MUST seguir permitiendo ver todo el progreso, cambiar los ajustes de la partida y borrarla.

#### Scenario: Turno rechazado sin juego

- **WHEN** el fichero de una partida desaparece y el usuario envía un comando
- **THEN** el sistema responde 409 con `game_unavailable`, la conversación no cambia y no se lanza ningún proceso

#### Scenario: Edición y reinicio rechazados

- **WHEN** el usuario intenta editar un mensaje o reiniciar una partida cuyo juego ya no está disponible
- **THEN** el sistema responde con `game_unavailable` y conserva la partida intacta

#### Scenario: Ver el progreso y borrar

- **WHEN** el usuario abre una partida con el juego no disponible
- **THEN** puede leer todo el historial y borrar la partida

### Requirement: Disponibilidad del juego informada por la API

El listado y el detalle de partidas MUST informar la disponibilidad del juego (`gameAvailable`) y, cuando falta, MUST conservar el título a partir de los datos persistidos, con `continuable` en `false` en el listado. Si el fichero vuelve a estar disponible en su carpeta, la partida MUST poder continuarse de nuevo.

#### Scenario: Listado informa disponibilidad

- **WHEN** el listado de partidas incluye una partida con el juego no disponible
- **THEN** su fila incluye su título conservado y `continuable` en `false`

#### Scenario: El juego vuelve

- **WHEN** el fichero de una partida bloqueada se restaura en su carpeta y el usuario envía un turno
- **THEN** el sistema rehidrata la partida desde su último save válido y ejecuta el turno
