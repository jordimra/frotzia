# Spec Delta

## ADDED Requirements

### Requirement: Indicador de partidas finalizadas

La interfaz SHALL marcar en el panel lateral, con un candado y el título atenuado, las partidas que no pueden continuarse. La marca MUST seguir al estado de la partida que informa el servidor y no MUST afectar a las partidas que sí pueden continuarse.

#### Scenario: Partida finalizada en el panel

- **WHEN** el listado de partidas incluye una partida con `continuable` en `false`
- **THEN** su fila muestra un candado con un nombre accesible y el título aparece atenuado

#### Scenario: Partida que sí continúa

- **WHEN** el listado de partidas incluye una partida con `continuable` en `true`
- **THEN** su fila no muestra candado y el título conserva su estilo habitual

#### Scenario: Partida con guardado siempre continuable

- **WHEN** una partida con guardado ha terminado o su proceso se ha expulsado
- **THEN** el listado la marca con `continuable` en `true` y el panel no muestra candado, porque puede rehidratarse desde su save

#### Scenario: Partida finalizada al abrirla

- **WHEN** el usuario abre una partida marcada como no continuable
- **THEN** la conversación informa de que la partida ha terminado y no admite nuevos turnos
