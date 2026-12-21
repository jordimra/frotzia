# Spec Delta: chat-interface

## ADDED Requirements

### Requirement: Partidas de juegos deshabilitados en solo lectura

Las partidas de un juego deshabilitado SHALL mostrarse en el panel lateral con un icono que lo indique y el título atenuado; al abrirlas, la cabecera de la conversación SHALL avisar de que el juego está deshabilitado y la conversación en solo lectura. La entrada de comandos MUST deshabilitarse y MUST no ofrecerse editar turno, reiniciar ni restaurar guardado; la exportación de saves MUST permanecer disponible cuando el juego lo admita.

#### Scenario: Fila con icono y título atenuado

- **WHEN** el panel lateral lista una partida cuyo juego está deshabilitado
- **THEN** su fila muestra un icono de juego deshabilitado y el título con texto atenuado

#### Scenario: Aviso en la cabecera de la conversación

- **WHEN** el usuario abre una partida de un juego deshabilitado
- **THEN** la cabecera de la conversación muestra un aviso de que el juego está deshabilitado y la conversación está en solo lectura

#### Scenario: Entrada de comandos deshabilitada

- **WHEN** la conversación abierta es de solo lectura
- **THEN** el campo de entrada de comandos aparece deshabilitado y no se puede enviar ninguna entrada

#### Scenario: Acciones de mutación no ofrecidas

- **WHEN** la conversación abierta es de solo lectura
- **THEN** no se ofrecen editar turno, reiniciar ni restaurar guardado

#### Scenario: Exportación de saves disponible

- **WHEN** una partida de solo lectura pertenece a un juego que admite guardado
- **THEN** su fila conserva la acción de exportación de saves

#### Scenario: Gestión de la partida conservada

- **WHEN** el usuario mira una partida de solo lectura en el panel lateral
- **THEN** su fila conserva las acciones de cambiar título y eliminar la partida
