# Spec Delta: chat-interface

## MODIFIED Requirements

### Requirement: Título de la partida en la cabecera superior

La interfaz SHALL mostrar una única cabecera superior con la partida abierta, con su título a la izquierda y los ajustes de la partida a la derecha; la conversación MUST NOT mostrar una segunda cabecera. Sin partida abierta, la cabecera MUST ocultarse salvo el control del panel cuando el panel está oculto. Los controles de estilización y streaming MUST ser botones-icono con su texto como tooltip y `aria-pressed`. Junto al título, un botón lápiz inicia su edición en línea.

#### Scenario: Partida abierta

- **WHEN** el usuario abre una partida desde el panel lateral o crea una nueva
- **THEN** una única cabecera muestra el título de la partida a la izquierda y los ajustes de la partida a la derecha

#### Scenario: Sin partida abierta

- **WHEN** el usuario está en la vista de selección de partida con el panel lateral visible
- **THEN** no se muestra ninguna cabecera (ni barra vacía); si el panel lateral está oculto, la cabecera conserva solo el control del panel

#### Scenario: Controles icono de estilización y streaming

- **WHEN** el usuario mira los ajustes en la cabecera de una partida abierta
- **THEN** la estilización y el streaming se muestran como botones-icono con su texto como tooltip, y pulsarlos los alterna reflejando su estado

#### Scenario: Lápiz de título al pasar el ratón

- **WHEN** el usuario pasa el ratón sobre la cabecera de una partida abierta o enfoca sus controles
- **THEN** a la derecha del título aparece un botón lápiz con su texto como tooltip; en un dispositivo sin soporte de hover el botón permanece visible

#### Scenario: El lápiz inicia la edición del título

- **WHEN** el usuario pulsa el botón lápiz de la cabecera
- **THEN** el título se sustituye por un campo de edición en línea prellenado con el título vigente

### Requirement: Cambio de título de partida

El usuario SHALL poder cambiar el título de una partida desde el menú de su fila o desde el botón lápiz de la cabecera de la partida abierta. El título nuevo MUST persistirse en el servidor y rechazarse si está vacío o excede la longitud máxima; el listado de partidas y la cabecera de la partida abierta MUST mostrar el título personalizado en lugar del título del juego.

#### Scenario: Renombrar desde el menú

- **WHEN** el usuario elige «Cambiar título» en el menú de una partida y confirma un título nuevo
- **THEN** el servidor lo persiste y el listado muestra el título nuevo

#### Scenario: Renombrar desde la cabecera

- **WHEN** el usuario edita el título con el lápiz de la cabecera y confirma un título nuevo
- **THEN** el servidor lo persiste, la cabecera muestra el título nuevo y el listado de partidas se refresca con él

#### Scenario: La cabecera refleja el título personalizado

- **WHEN** la partida abierta tiene un título personalizado
- **THEN** la cabecera muestra ese título en lugar del título del juego

#### Scenario: Título vacío rechazado

- **WHEN** se envía un título vacío como nuevo título de una partida
- **THEN** el servidor lo rechaza y la interfaz conserva el título anterior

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

#### Scenario: Actividad recibida estando dentro de la partida

- **WHEN** llega actividad de una partida (p. ej. la respuesta a una entrada enviada) mientras el usuario tiene esa conversación abierta
- **THEN** la interfaz MUST considerar esa actividad como vista y, al salir de la conversación, su fila MUST NOT mostrar el punto azul

#### Scenario: Sin actividad pendiente

- **WHEN** una partida no espera respuesta ni tiene actividad no vista
- **THEN** su fila no muestra ningún indicador

#### Scenario: Indicador oculto en dispositivo sin hover

- **WHEN** el usuario mira el listado de partidas en un dispositivo sin soporte de hover
- **THEN** los botones de acción de la fila ocupan su ranura y el indicador (spinner o punto azul) no se muestra

### Requirement: Diálogos de confirmación sobre toda la ventana

Los diálogos de confirmación de la interfaz SHALL mostrarse como un modal que cubre toda la ventana del navegador y oscurece todo el contenido, incluidos el panel lateral y la conversación, con independencia de la zona desde la que se disparen y de si el panel lateral está abierto, cerrado o superpuesto. El panel del diálogo SHALL dimensionarse de forma compacta, ajustada al contenido del mensaje y sus controles, sin ocupar un área fija desproporcionada a él.

#### Scenario: Confirmación de borrado con el panel lateral abierto

- **WHEN** el usuario pulsa borrar en una partida del panel lateral
- **THEN** el diálogo de confirmación aparece centrado en la ventana
- **AND** la capa de fondo oscurece la ventana entera, no solo el panel lateral

#### Scenario: Confirmación de creación en un juego sin guardado

- **WHEN** el usuario crea una partida de un juego sin guardado desde el panel lateral
- **THEN** el diálogo de confirmación cubre toda la ventana igual que el de borrado

#### Scenario: Pantalla estrecha con el panel superpuesto

- **WHEN** el ancho de la ventana es menor de 768 px, el panel lateral está superpuesto y el usuario pide borrar una partida
- **THEN** el diálogo se muestra por encima del panel y de su capa de fondo, centrado en la ventana

#### Scenario: Cierre del diálogo

- **WHEN** el usuario cancela o confirma en el diálogo
- **THEN** el diálogo y su capa de fondo desaparecen por completo y la ventana vuelve a ser interactiva

#### Scenario: Panel compacto acorde al contenido

- **WHEN** se abre cualquier diálogo de confirmación (editar turno, eliminar partida, reiniciar, restaurar guardado)
- **THEN** su panel se dimensiona de forma compacta alrededor del mensaje y los botones, en lugar de ocupar un panel fijo de tamaño grande
- **AND** en pantallas estrechas el panel no desborda la ventana visible
