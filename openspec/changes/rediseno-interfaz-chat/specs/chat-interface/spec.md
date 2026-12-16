# Spec Delta

## ADDED Requirements

### Requirement: Barra lateral de partidas
La interfaz SHALL mostrar en un panel lateral izquierdo, siempre visible en pantallas anchas, el listado de las partidas del usuario ordenado por última actividad. Desde ese panel el usuario MUST poder abrir una partida, crear una nueva eligiendo un juego del catálogo y borrar una partida. La partida abierta MUST quedar marcada visualmente en el panel.

#### Scenario: Cambiar de partida desde el panel
- **WHEN** el usuario pulsa una partida distinta en el panel lateral
- **THEN** la conversación muestra esa partida y el panel marca la partida seleccionada

#### Scenario: Crear partida desde el panel
- **WHEN** el usuario elige un juego del catálogo y pulsa crear en el panel lateral
- **THEN** se crea la partida, se abre su conversación y aparece en el panel como la más reciente

#### Scenario: Panel sin partidas
- **WHEN** el usuario no tiene ninguna partida
- **THEN** el panel muestra el selector de juegos y un mensaje que indica que no hay partidas

### Requirement: Diseño responsivo
En pantallas estrechas la interfaz SHALL ocultar el panel lateral de partidas y ofrecer un control para mostrarlo y ocultarlo, de forma que la conversación ocupe el ancho completo. La entrada de comandos MUST permanecer accesible sin desplazarse por el historial.

#### Scenario: Pantalla estrecha
- **WHEN** la anchura de la ventana es menor que el umbral de pantalla estrecha
- **THEN** el panel lateral se oculta y un control permite abrirlo como superposición

#### Scenario: Entrada accesible
- **WHEN** la conversación tiene muchos turnos
- **THEN** el campo de entrada de comandos sigue visible en la parte inferior de la pantalla

## MODIFIED Requirements

### Requirement: Edición de mensajes con rollback
La interfaz SHALL permitir editar cualquier entrada anterior del usuario, salvo el turno 0. Antes de aplicar la edición MUST advertir de que los turnos posteriores se descartarán y, al confirmar, MUST mostrar la conversación resultante del rollback. El formulario de edición MUST aparecer dentro del turno que se edita.

#### Scenario: Edición confirmada
- **WHEN** el usuario edita la entrada del turno 4 de 10 y confirma la advertencia
- **THEN** la conversación muestra los turnos 0 a 3 y el nuevo turno 4, sin los turnos posteriores

#### Scenario: Edición cancelada
- **WHEN** el usuario cancela la advertencia
- **THEN** la conversación no cambia

#### Scenario: Formulario junto al turno
- **WHEN** el usuario pulsa editar en el turno 4 de una conversación de 30 turnos
- **THEN** el formulario de edición aparece dentro del turno 4, sin necesidad de desplazarse hasta el final de la conversación
