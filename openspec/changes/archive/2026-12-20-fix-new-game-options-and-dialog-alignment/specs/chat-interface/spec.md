# chat-interface Spec Delta

## REMOVED Requirements

### Requirement: Diálogo de configuración inicial al crear partida

**Reason**: El requisito se retira para reinsertarlo con el nombre «Diálogo de nueva partida»: el validador de OpenSpec no permite eliminar escenarios dentro de un MODIFIED ni repetir un nombre entre REMOVED y ADDED, y el escenario «Elegir juego revela sus opciones» deja de ser cierto (las opciones ya no se revelan al elegir juego).

**Migration**: Ninguna: cambio solo de interfaz, sin datos ni API afectados. El diálogo sigue siendo el mismo; el escenario retirado queda sustituido por «Opciones visibles sin elegir juego» y «Elegir juego marca la selección» en el requisito nuevo.

## ADDED Requirements

### Requirement: Diálogo de nueva partida

Al pulsar «Nueva partida», la interfaz SHALL mostrar un diálogo modal con la lista de juegos del catálogo (filtro por título y orden A–Z/Z–A) y opciones de configuración siempre visibles y alineadas: idioma de escritura, idioma del juego (`auto` por defecto), estilización y streaming. Elegir un juego MUST marcarlo en la lista y, si no admite guardado, MUST incluir su aviso. Confirmar MUST estar deshabilitado hasta elegir juego y, al confirmarse, el diálogo MUST cerrarse de inmediato.

#### Scenario: Lista de juegos con búsqueda y orden

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** la lista muestra todos los juegos del catálogo, con un filtro de texto que restringe por título sin distinguir mayúsculas y un conmutador de orden por título (A–Z/Z–A)

#### Scenario: Opciones visibles sin elegir juego

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** las opciones de idioma de escritura, idioma del juego, estilización y streaming se muestran visibles y alineadas sin necesidad de elegir juego

#### Scenario: Elegir juego marca la selección

- **WHEN** el usuario elige un juego de la lista del diálogo
- **THEN** el juego elegido queda marcado en la lista y, si no admite guardado, se muestra su aviso

#### Scenario: Confirmar requiere juego elegido

- **WHEN** el usuario abre el diálogo y no ha elegido ningún juego
- **THEN** el botón confirmar está deshabilitado

#### Scenario: Crear partida con configuración inicial personalizada

- **WHEN** el usuario pulsa «Nueva partida», elige un juego en la lista del diálogo, elige idioma de escritura `es`, activa la estilización y activa la salida en streaming, y pulsa confirmar
- **THEN** se crea la partida con el idioma de escritura y la estilización elegidos, se guarda la preferencia de streaming para esa partida y se abre la conversación con esos tres ajustes aplicados

#### Scenario: El diálogo incluye el idioma del juego

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** se muestra un selector de idioma del juego junto al de escritura, con `auto` preseleccionado por defecto

#### Scenario: El diálogo no retiene la espera de creación

- **WHEN** el usuario confirma el diálogo de configuración inicial
- **THEN** el diálogo se cierra y se abre la conversación, que muestra el progreso de preparación en lugar de que el diálogo permanezca bloqueado

#### Scenario: Cancelar el diálogo de nueva partida

- **WHEN** el usuario pulsa «Nueva partida» y luego pulsa cancelar en el diálogo de configuración
- **THEN** el diálogo se cierra y no se crea ninguna partida

#### Scenario: Advertencia de juego sin guardado integrada en el diálogo

- **WHEN** el usuario pulsa «Nueva partida» y elige en el diálogo un juego que no admite guardado
- **THEN** el diálogo de configuración inicial muestra también el aviso de que el juego no se puede guardar y solo crea la partida si el usuario confirma
