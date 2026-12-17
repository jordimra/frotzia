# Spec Delta

## MODIFIED Requirements

### Requirement: Creación de partida

El sistema SHALL permitir a un usuario autenticado crear una partida a partir de un `gameId` del catálogo y un `playerLanguage` opcional (`auto` por defecto). Antes de registrar el turno 0, el sistema MUST enviar al juego las entradas de introducción configuradas para ese juego, si las hay. El turno 0 MUST mostrar la escena de inicio, no el menú previo. Un juego sin entradas configuradas MUST comportarse como antes.

#### Scenario: Partida nueva

- **WHEN** un usuario crea una partida con un `gameId` válido
- **THEN** el sistema crea la partida asociada a su `userId`, lanza dfrotz, registra el turno 0 con la introducción y devuelve el id de la partida y la salida del turno 0

#### Scenario: Partida con entradas de introducción

- **WHEN** un usuario crea una partida de un juego cuya configuración declara entradas de introducción
- **THEN** el sistema envía esas entradas, comprueba que el juego ha llegado a un prompt de juego en el que el guardado inicial funciona, y solo entonces registra el turno 0 con la salida de la secuencia, sin el menú previo

#### Scenario: Introducción que no llega a un prompt de juego

- **WHEN** tras las entradas de introducción el juego no muestra un prompt de juego en el que el guardado inicial funcione
- **THEN** el sistema responde con un error de creación identificable, no deja la partida en estado jugable y registra el motivo en el log

#### Scenario: Fallo al lanzar el intérprete

- **WHEN** dfrotz no arranca o termina antes de producir la introducción
- **THEN** el sistema responde con error, no deja la partida en estado jugable y registra el fallo

#### Scenario: Juego de referencia sin configuración

- **WHEN** un usuario crea una partida de Advent, que no declara entradas de introducción
- **THEN** la creación produce el mismo resultado que antes de este cambio

## ADDED Requirements

### Requirement: Juegos sin guardado

Para un juego sin guardado, el sistema MUST crear partidas y ejecutar turnos sin escribir saves. La edición de mensajes MUST rechazarse con un error identificable, y una partida cuyo proceso se pierde MUST terminar en lugar de intentar restaurarse.

#### Scenario: Creación y turnos sin guardado

- **WHEN** un usuario crea una partida de un juego sin guardado y envía un comando
- **THEN** el sistema registra la introducción y el turno sin escribir ningún save

#### Scenario: Edición rechazada

- **WHEN** un usuario intenta editar un mensaje de una partida sin guardado
- **THEN** el sistema responde con `save_unavailable` y no modifica la conversación

#### Scenario: Aviso al crear

- **WHEN** un usuario va a crear una partida de un juego sin guardado
- **THEN** la interfaz pide confirmación indicando que la partida no se guardará y que, al abandonarla, no podrá continuarse

#### Scenario: Aviso en la conversación

- **WHEN** el usuario tiene abierta una partida sin guardado
- **THEN** la conversación muestra de forma permanente que la partida no se guarda y no podrá continuarse al abandonarla

#### Scenario: Proceso perdido

- **WHEN** el proceso de una partida sin guardado se expulsa por inactividad o el servidor se reinicia
- **THEN** la partida pasa a `session_ended` y el usuario ve que la partida ha terminado
