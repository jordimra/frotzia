# Spec Delta

## ADDED Requirements

### Requirement: Icono de partida archivada en el panel

La interfaz SHALL identificar las partidas archivadas en el panel lateral mostrando, en lugar del icono de mando, un icono de caja de archivo —una caja con tapa y una flecha apuntando hacia abajo en su interior— con nombre accesible. Este icono MUST tener prioridad sobre el icono de juego deshabilitado y MUST convivir con la marca de partida finalizada cuando la partida también esté finalizada.

#### Scenario: Fila de partida archivada

- **WHEN** el listado de partidas incluye una partida archivada
- **THEN** su fila muestra el icono de caja de archivo con un nombre accesible en lugar del icono de mando

#### Scenario: Archivada de un juego deshabilitado

- **WHEN** una partida archivada pertenece a un juego deshabilitado
- **THEN** su fila muestra el icono de caja de archivo en lugar del icono de prohibido del juego deshabilitado

#### Scenario: Archivada y finalizada

- **WHEN** una partida archivada está además finalizada (`continuable` en `false`)
- **THEN** su fila muestra el icono de caja de archivo y la marca de partida finalizada

#### Scenario: Desarchivar restaura el icono de estado

- **WHEN** el usuario desarchiva una partida
- **THEN** su fila deja de mostrar el icono de caja de archivo y vuelve al icono que corresponda a su estado

## MODIFIED Requirements

### Requirement: Indicador de partidas finalizadas

La interfaz SHALL marcar en el panel lateral, con una marca de verificación dentro de un círculo y el título atenuado, las partidas que no pueden continuarse. La marca MUST seguir al estado de la partida que informa el servidor y MUST NO afectar a las partidas que sí pueden continuarse.

#### Scenario: Partida finalizada en el panel

- **WHEN** el listado de partidas incluye una partida con `continuable` en `false`
- **THEN** su fila muestra una marca de verificación dentro de un círculo con un nombre accesible y el título aparece atenuado

#### Scenario: Partida que sí continúa

- **WHEN** el listado de partidas incluye una partida con `continuable` en `true`
- **THEN** su fila no muestra la marca de finalizada y el título conserva su estilo habitual

#### Scenario: Partida con guardado siempre continuable

- **WHEN** una partida con guardado ha terminado o su proceso se ha expulsado
- **THEN** el listado la marca con `continuable` en `true` y el panel no muestra la marca de finalizada, porque puede rehidratarse desde su save

#### Scenario: Partida finalizada al abrirla

- **WHEN** el usuario abre una partida marcada como no continuable
- **THEN** la conversación informa de que la partida ha terminado y no admite nuevos turnos
