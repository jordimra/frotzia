# Spec Delta: game-runtime

## MODIFIED Requirements

### Requirement: Creación de partida

El sistema SHALL permitir a un usuario autenticado crear una partida a partir de un `gameId` del catálogo y un `playerLanguage` opcional (`auto` por defecto). La preparación MUST ejecutarse en segundo plano. Antes de registrar el turno 0, el sistema MUST enviar al juego las entradas de introducción configuradas para ese juego, si las hay. El turno 0 MUST mostrar la escena de inicio, no el menú previo. Un juego sin entradas configuradas MUST comportarse como antes.

#### Scenario: Partida nueva

- **WHEN** un usuario crea una partida con un `gameId` válido
- **THEN** el sistema registra la partida con estado `creating`, responde de inmediato con su id y, en segundo plano, lanza dfrotz y registra el turno 0 con la introducción al terminar, pasando la partida a `ready`

#### Scenario: Partida con entradas de introducción

- **WHEN** un usuario crea una partida de un juego cuya configuración declara entradas de introducción
- **THEN** la preparación envía esas entradas, comprueba que el juego ha llegado a un prompt de juego en el que el guardado inicial funciona, y solo entonces registra el turno 0 con la salida de la secuencia, sin el menú previo

#### Scenario: Introducción que no llega a un prompt de juego

- **WHEN** tras las entradas de introducción el juego no muestra un prompt de juego en el que el guardado inicial funcione
- **THEN** la partida pasa a estado `failed` con un error de creación identificable, no queda en estado jugable y el sistema registra el motivo en el log

#### Scenario: Fallo al lanzar el intérprete

- **WHEN** dfrotz no arranca o termina antes de producir la introducción
- **THEN** la partida pasa a estado `failed`, no queda en estado jugable y el sistema registra el fallo

#### Scenario: Juego de referencia sin configuración

- **WHEN** un usuario crea una partida de Advent, que no declara entradas de introducción
- **THEN** la preparación produce el mismo turno 0 que antes de este cambio

## ADDED Requirements

### Requirement: Estado observable de la preparación

Cada partida MUST tener un estado de preparación observable (`creating`, `ready` o `failed`) informado por la API de partidas. Al arrancar el servidor MUST marcarse como `failed` toda partida que quede en `creating` sin una tarea viva que la complete.

#### Scenario: Estado informado por la API

- **WHEN** el cliente consulta una partida en preparación, lista o fallida
- **THEN** la respuesta de detalle incluye su estado y, si falló, el error identificable

#### Scenario: Preparación atrapada tras un reinicio

- **WHEN** el servidor arranca y encuentra partidas en estado `creating` sin tarea viva que las complete
- **THEN** las marca como `failed`, porque ninguna preparación puede continuar tras el reinicio

### Requirement: Transmisión en streaming de la introducción

El sistema SHALL exponer la introducción de una partida en preparación mediante un flujo SSE que emite fragmentos de texto (`token`), el resultado del turno 0 (`final`) o el error de preparación (`error`). Un suscriptor tardío MUST recibir los eventos ya emitidos antes de los nuevos. Con la petición de streaming desactivada, el sistema MUST emitir el `final` sin reproducir fragmentos intermedios.

#### Scenario: Fragmentos durante la preparación

- **WHEN** un cliente con streaming pide el flujo de introducción mientras la estilización produce texto
- **THEN** recibe los fragmentos según se generan y, al terminar, el `final` con el turno 0 persistido

#### Scenario: Final inmediato sin streaming

- **WHEN** un cliente pide el flujo de introducción sin streaming
- **THEN** solo recibe el evento `final` cuando la preparación termina, sin fragmentos intermedios

#### Scenario: Suscriptor tardío

- **WHEN** el cliente se suscribe después de que la preparación haya empezado a emitir
- **THEN** recibe los eventos ya emitidos y a continuación los nuevos, sin perder texto

#### Scenario: Introducción ya lista

- **WHEN** el cliente se suscribe a una partida cuyo turno 0 ya está registrado
- **THEN** recibe de inmediato el `final` con el turno 0 persistido

### Requirement: Registro de fallos de turno

El sistema SHALL registrar en el log la causa de todo turno que no se completa (fallo de intérprete, de guardado o de persistencia), con el identificador de la partida, para poder diagnosticar errores sin necesidad de reproducirlos.

#### Scenario: Turno fallido registrado

- **WHEN** un turno no se completa por cualquier motivo
- **THEN** el sistema deja constancia en el log del motivo y de la partida afectada
