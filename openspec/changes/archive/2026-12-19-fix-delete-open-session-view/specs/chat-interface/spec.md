# Spec Delta

## MODIFIED Requirements

### Requirement: Borrado de conversaciones

La interfaz SHALL permitir borrar una conversación tras una confirmación explícita que advierta de que se eliminarán de forma irreversible todos sus turnos y saves. Si la conversación borrada es la que se está visualizando, la interfaz MUST volver al estado de selección de partida.

#### Scenario: Borrado confirmado

- **WHEN** el usuario borra una conversación y acepta la advertencia
- **THEN** la conversación desaparece del listado y ya no puede abrirse

#### Scenario: Borrado cancelado

- **WHEN** el usuario cancela la advertencia
- **THEN** la conversación se conserva sin cambios

#### Scenario: Borrado de la conversación visualizada

- **WHEN** el usuario borra la conversación que se está visualizando y acepta la advertencia
- **THEN** la interfaz vuelve al estado de selección de partida («Elige una partida o crea una nueva.») y no muestra la conversación borrada ni su error de carga
