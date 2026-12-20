# chat-interface Spec Delta

## REMOVED Requirements

### Requirement: Selector de catálogo de juegos largo

**Reason**: El selector de juegos del panel lateral se elimina por completo: la elección del juego ocurre ahora dentro del diálogo «Nueva partida», con lista, búsqueda y orden propios.

**Migration**: Ninguna: cambio solo de interfaz, sin datos ni API afectados. El patrón de lista con búsqueda y orden se conserva dentro del diálogo de configuración inicial.

### Requirement: Diálogo de la lista completa de juegos

**Reason**: El diálogo «Más juegos» desaparece junto con el selector colapsado que lo abría; sus capacidades de búsqueda y orden por título se reimplementan dentro del diálogo «Nueva partida».

**Migration**: Ninguna: cambio solo de interfaz, sin datos ni API afectados.

## MODIFIED Requirements

### Requirement: Barra lateral de partidas

La interfaz SHALL mostrar un panel lateral con el listado de las partidas del usuario ordenado por última actividad y un botón «Nueva partida». Desde ese panel el usuario MUST poder abrir una partida, crear una nueva y borrar una partida, y la partida abierta MUST quedar marcada. La elección del juego no ocurre en el panel: MUST realizarse dentro del diálogo de configuración inicial que abre el botón «Nueva partida».

#### Scenario: Panel visible en pantallas anchas

- **WHEN** el usuario carga la aplicación en una pantalla ancha
- **THEN** el panel lateral aparece visible y el control de cabecera puede ocultarlo y mostrarlo

#### Scenario: Abrir partida desde su fila

- **WHEN** el usuario pulsa la fila de una partida distinta en el panel lateral
- **THEN** la conversación muestra esa partida y el panel marca la partida seleccionada

#### Scenario: Borrar partida con icono al pasar el ratón

- **WHEN** el usuario pasa el ratón sobre una fila de partida
- **THEN** aparece el icono de borrado y, tras confirmar, la partida se elimina

#### Scenario: Crear partida desde el panel

- **WHEN** el usuario pulsa «Nueva partida» en el panel lateral, elige un juego en el diálogo de configuración inicial y pulsa confirmar
- **THEN** se crea la partida con los ajustes seleccionados, se abre su conversación y aparece en el panel como la más reciente

#### Scenario: Panel sin partidas

- **WHEN** el usuario no tiene ninguna partida
- **THEN** el panel muestra el botón «Nueva partida» y un mensaje que indica que no hay partidas

### Requirement: Diálogo de configuración inicial al crear partida

Al pulsar «Nueva partida» en el panel lateral, la interfaz SHALL mostrar un diálogo modal sobre toda la ventana con la lista de juegos del catálogo, con filtro por título y orden conmutable (A–Z/Z–A). Elegir un juego MUST revelar sus opciones: idioma de escritura, idioma del juego (`auto` por defecto), estilización y streaming; si no admite guardado, MUST incluir su aviso. Confirmar MUST estar deshabilitado hasta elegir juego y, al confirmarse, el diálogo MUST cerrarse de inmediato.

#### Scenario: Lista de juegos con búsqueda y orden

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** la lista muestra todos los juegos del catálogo, con un filtro de texto que restringe por título sin distinguir mayúsculas y un conmutador de orden por título (A–Z/Z–A)

#### Scenario: Elegir juego revela sus opciones

- **WHEN** el usuario elige un juego de la lista del diálogo
- **THEN** aparecen sus opciones de configuración y, si el juego no admite guardado, su aviso; el juego elegido queda marcado en la lista

#### Scenario: Confirmar requiere juego elegido

- **WHEN** el usuario abre el diálogo y no ha elegido ningún juego
- **THEN** el botón confirmar está deshabilitado

#### Scenario: Crear partida con configuración inicial personalizada

- **WHEN** el usuario pulsa «Nueva partida», elige un juego en la lista del diálogo, elige idioma de escritura `es`, activa la estilización y activa la salida en streaming, y pulsa confirmar
- **THEN** se crea la partida con el idioma de escritura y la estilización elegidos, se guarda la preferencia de streaming para esa partida y se abre la conversación con esos tres ajustes aplicados

#### Scenario: El diálogo incluye el idioma del juego

- **WHEN** el usuario abre el diálogo de configuración inicial y elige un juego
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
