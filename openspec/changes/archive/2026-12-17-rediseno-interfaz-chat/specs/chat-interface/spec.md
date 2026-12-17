# Spec Delta

## ADDED Requirements

### Requirement: Barra lateral de partidas

La interfaz SHALL mostrar un panel lateral con el listado de las partidas del usuario ordenado por última actividad. Desde ese panel el usuario MUST poder abrir una partida, crear una nueva y borrar una partida, y la partida abierta MUST quedar marcada.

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

- **WHEN** el usuario elige un juego del catálogo y pulsa crear en el panel lateral
- **THEN** se crea la partida, se abre su conversación y aparece en el panel como la más reciente

#### Scenario: Panel sin partidas

- **WHEN** el usuario no tiene ninguna partida
- **THEN** el panel muestra el selector de juegos y un mensaje que indica que no hay partidas

### Requirement: Diseño responsivo

En pantallas estrechas la interfaz SHALL ocultar el panel lateral de partidas por defecto y ofrecer un control de cabecera para mostrarlo como superposición, de forma que la conversación ocupe el ancho completo. En pantallas anchas el mismo control SHALL ocultar y mostrar el panel. La entrada de comandos MUST permanecer accesible sin desplazarse por el historial.

#### Scenario: Pantalla estrecha

- **WHEN** la anchura de la ventana es menor que el umbral de pantalla estrecha
- **THEN** el panel lateral se oculta y un control permite abrirlo como superposición

#### Scenario: Entrada accesible

- **WHEN** la conversación tiene muchos turnos
- **THEN** el campo de entrada de comandos sigue visible en la parte inferior de la pantalla

## MODIFIED Requirements

### Requirement: Edición de mensajes con rollback

La interfaz SHALL permitir editar cualquier entrada anterior del usuario, salvo el turno 0. Antes de aplicar la edición MUST advertir de que los turnos posteriores se descartarán y, al confirmar, MUST mostrar la conversación resultante del rollback. El formulario de edición MUST aparecer dentro del turno que se edita, en el lugar del texto escrito, sin duplicarlo. El control de edición MUST ser un icono bajo el texto que se muestra al pasar el ratón.

#### Scenario: Edición confirmada

- **WHEN** el usuario edita la entrada del turno 4 de 10 y confirma la advertencia
- **THEN** la conversación muestra los turnos 0 a 3 y el nuevo turno 4, sin los turnos posteriores

#### Scenario: Edición cancelada

- **WHEN** el usuario cancela la advertencia
- **THEN** la conversación no cambia

#### Scenario: Formulario junto al turno

- **WHEN** el usuario pulsa editar en el turno 4 de una conversación de 30 turnos
- **THEN** el formulario de edición aparece dentro del turno 4, en lugar del texto escrito, sin necesidad de desplazarse hasta el final de la conversación
