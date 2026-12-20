# Spec Delta

## MODIFIED Requirements

### Requirement: Edición de mensajes con rollback

La interfaz SHALL permitir editar cualquier entrada anterior del usuario, salvo el turno 0. Antes de aplicar la edición MUST advertir de que los turnos posteriores se descartarán y, al confirmar, MUST mostrar la conversación resultante del rollback. El formulario de edición MUST aparecer dentro del turno que se edita, en el lugar del texto escrito, sin duplicarlo. El control de edición MUST ser un icono bajo el texto, visible al pasar el ratón y, sin soporte de hover, siempre visible.

#### Scenario: Edición confirmada

- **WHEN** el usuario edita la entrada del turno 4 de 10 y confirma la advertencia
- **THEN** la conversación muestra los turnos 0 a 3 y el nuevo turno 4, sin los turnos posteriores

#### Scenario: Edición cancelada

- **WHEN** el usuario cancela la advertencia
- **THEN** la conversación no cambia

#### Scenario: Formulario junto al turno

- **WHEN** el usuario pulsa editar en el turno 4 de una conversación de 30 turnos
- **THEN** el formulario de edición aparece dentro del turno 4, en lugar del texto escrito, sin necesidad de desplazarse hasta el final de la conversación

#### Scenario: Icono de edición visible sin hover

- **WHEN** el usuario abre una conversación en un dispositivo sin soporte de hover
- **THEN** el icono de edición de cada entrada editable se ve sin necesidad de pasar el ratón

### Requirement: Acciones por partida en el panel lateral

Cada fila de partida del panel lateral SHALL mostrar dos botones sin texto que ocupan el área del indicador de actividad: un botón de fijado que fija o desfija la partida y un botón de menú («...») con las acciones «Cambiar título» y «Eliminar». Los botones MUST mostrarse al pasar el ratón sobre la fila o al enfocar sus controles y, en dispositivos sin soporte de hover, MUST permanecer visibles. El borrado MUST mantener su confirmación explícita.

#### Scenario: Botones de acción al pasar el ratón

- **WHEN** el usuario pasa el ratón sobre la fila de una partida
- **THEN** aparecen el botón de fijado y el botón de menú («...») sobre el área del indicador de actividad

#### Scenario: Fijar y desfijar una partida

- **WHEN** el usuario pulsa el botón de fijado de una partida
- **THEN** la partida se fija y aparece en la subsección «Fijados»; pulsarlo de nuevo la desfija

#### Scenario: Menú de partida con eliminar

- **WHEN** el usuario abre el menú «...» de una partida y elige «Eliminar»
- **THEN** se pide confirmación y, al confirmarla, la partida se elimina

#### Scenario: Menú de partida con cambiar título

- **WHEN** el usuario abre el menú «...» de una partida y elige «Cambiar título»
- **THEN** la fila ofrece la edición del título y el nuevo título se aplica al confirmar

#### Scenario: Acciones accesibles por teclado

- **WHEN** el usuario navega por teclado y alcanza los controles de la fila
- **THEN** los botones de acción se muestran y son utilizables sin pasar el ratón

#### Scenario: Botones de acción en dispositivo sin hover

- **WHEN** el usuario mira el listado de partidas en un dispositivo sin soporte de hover
- **THEN** cada fila muestra el botón de fijado y el botón de menú («...») sin necesidad de pasar el ratón

### Requirement: Indicadores de actividad en el listado de partidas

Mientras el usuario no pasa el ratón sobre una fila de partida, el panel SHALL mostrar a la derecha de la fila: un spinner mientras la partida abierta espera respuesta del servidor; o un punto azul grande si la partida tiene actividad posterior a su última visita; o nada. El punto azul MUST desaparecer al visitar la partida. Al pasar el ratón, el área del indicador MUST quedar ocupada por los botones de acción; sin hover, MUST ocupar siempre esa área y el indicador MUST ocultarse.

#### Scenario: Spinner mientras se espera respuesta

- **WHEN** la partida abierta espera la respuesta del servidor a una entrada enviada
- **THEN** su fila muestra un spinner de actividad pendiente

#### Scenario: Punto de actividad no vista

- **WHEN** una partida tiene actividad posterior a la última vez que el usuario la visitó
- **THEN** su fila muestra un punto azul grande

#### Scenario: El punto desaparece al visitar

- **WHEN** el usuario abre una partida que mostraba el punto azul
- **THEN** el punto desaparece de su fila

#### Scenario: Sin actividad pendiente

- **WHEN** una partida no espera respuesta ni tiene actividad no vista
- **THEN** su fila no muestra ningún indicador

#### Scenario: Indicador oculto en dispositivo sin hover

- **WHEN** el usuario mira el listado de partidas en un dispositivo sin soporte de hover
- **THEN** los botones de acción de la fila ocupan su ranura y el indicador (spinner o punto azul) no se muestra

## ADDED Requirements

### Requirement: Acciones visibles en dispositivos sin hover

Los controles de acción que la interfaz revela al pasar el ratón sobre su fila —fijado y menú de las partidas en el panel lateral, icono de edición de una entrada de la conversación y acción de jugar en la biblioteca— SHALL permanecer visibles en dispositivos sin soporte de hover.

#### Scenario: Controles de fila utilizables en táctil

- **WHEN** el usuario maneja la interfaz en un smartphone o tablet sin soporte de hover
- **THEN** los controles de acción de sus filas se ven y son pulsables sin necesidad de pasar el ratón
