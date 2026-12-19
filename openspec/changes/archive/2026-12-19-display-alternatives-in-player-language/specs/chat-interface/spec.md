# Spec Delta

## MODIFIED Requirements

### Requirement: Envío de entradas

El usuario SHALL poder enviar una entrada a su partida y recibir uno de estos resultados: un turno completado, una petición de desambiguación con alternativas seleccionables, el resultado de un meta-comando o un error. Las alternativas de desambiguación MUST mostrarse en el idioma de escritura; al elegirlas se envía su comando en el idioma del juego. La interfaz MUST bloquear el envío mientras haya una operación en curso en esa partida.

#### Scenario: Turno completado

- **WHEN** el usuario envía una entrada válida
- **THEN** la conversación muestra su mensaje y la salida del nuevo turno

#### Scenario: Desambiguación

- **WHEN** la entrada resulta ambigua
- **THEN** la interfaz muestra las alternativas en el idioma de escritura como opciones seleccionables y no añade ningún turno

#### Scenario: Partida ocupada

- **WHEN** el servidor responde 409 con código `busy` a una entrada
- **THEN** la interfaz informa de que hay una operación en curso y no pierde el texto escrito

#### Scenario: Otros errores no se informan como ocupación

- **WHEN** el servidor responde con un error de código distinto de `busy`, con el streaming activado o desactivado
- **THEN** la interfaz muestra el mensaje que corresponda a ese código o el error genérico, y nunca el mensaje de operación en curso

#### Scenario: Envío bloqueado durante la creación

- **WHEN** la partida está en preparación y su introducción aún no está lista
- **THEN** la interfaz bloquea el envío de entradas hasta que la preparación termina
