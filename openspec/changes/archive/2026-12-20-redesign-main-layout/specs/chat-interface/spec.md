# Spec Delta

## ADDED Requirements

### Requirement: Acciones por partida en el panel lateral

Cada fila de partida del panel lateral SHALL mostrar, al pasar el ratón sobre ella o al enfocar sus controles, dos botones sin texto que ocupan el área del indicador de actividad: un botón de fijado que fija o desfija la partida y un botón de menú («...») con las acciones «Cambiar título» y «Eliminar». El borrado MUST mantener su confirmación explícita.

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

### Requirement: Partidas fijadas en el servidor

El sistema SHALL persistir en el servidor el estado fijado de cada partida del usuario, MUST incluirlo en el listado de partidas y MUST poder alternarse desde el panel lateral. El estado MUST conservarse entre sesiones del navegador.

#### Scenario: Fijar persiste en el servidor

- **WHEN** el usuario fija una partida desde el panel lateral
- **THEN** una consulta posterior del listado de partidas devuelve esa partida con su estado fijado activo

#### Scenario: Desfijar persiste en el servidor

- **WHEN** el usuario desfija una partida desde el panel lateral
- **THEN** una consulta posterior del listado de partidas devuelve esa partida sin estado fijado

#### Scenario: El listado informa el estado fijado

- **WHEN** el cliente consulta el listado de partidas
- **THEN** cada partida incluye su estado fijado

### Requirement: Indicadores de actividad en el listado de partidas

Mientras el usuario no pasa el ratón sobre una fila de partida, el panel SHALL mostrar a la derecha de la fila: un spinner mientras la partida abierta espera respuesta del servidor; o un punto azul grande si la partida tiene actividad posterior a su última visita; o nada. El punto azul MUST desaparecer al visitar la partida. Al pasar el ratón, el área del indicador MUST quedar ocupada por los botones de acción de la fila.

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

### Requirement: Cambio de título de partida

El usuario SHALL poder cambiar el título de una partida desde el menú de su fila. El título nuevo MUST persistirse en el servidor y rechazarse si está vacío o excede la longitud máxima; el listado de partidas y la cabecera de la partida abierta MUST mostrar el título personalizado en lugar del título del juego.

#### Scenario: Renombrar desde el menú

- **WHEN** el usuario elige «Cambiar título» en el menú de una partida y confirma un título nuevo
- **THEN** el servidor lo persiste y el listado muestra el título nuevo

#### Scenario: La cabecera refleja el título personalizado

- **WHEN** la partida abierta tiene un título personalizado
- **THEN** la cabecera muestra ese título en lugar del título del juego

#### Scenario: Título vacío rechazado

- **WHEN** se envía un título vacío como nuevo título de una partida
- **THEN** el servidor lo rechaza y la interfaz conserva el título anterior

## MODIFIED Requirements

### Requirement: Una conversación por partida

El sistema SHALL presentar cada partida como una conversación. El usuario SHALL poder listar sus partidas, ordenadas por última actividad descendente, con su título vigente (el personalizado, si existe, y si no el del juego) y la fecha de última actividad, y crear una nueva eligiendo un juego del catálogo. La conversación de una partida recién creada MUST abrirse de inmediato, sin esperar a que termine en el servidor la preparación de su introducción.

#### Scenario: Listado de partidas

- **WHEN** un usuario autenticado abre la aplicación
- **THEN** ve solo sus partidas, la más reciente primero

#### Scenario: Nueva conversación

- **WHEN** el usuario elige un juego del catálogo para empezar
- **THEN** se crea la partida y se abre su conversación al instante, cuyo primer mensaje es la introducción del juego cuando está lista

#### Scenario: Espera de la introducción en el chat

- **WHEN** la conversación de una partida recién creada se abre y su introducción aún no está lista
- **THEN** el chat muestra un indicador de progreso con `role="status"` y la entrada de comandos permanece deshabilitada hasta que la introducción llega

### Requirement: Barra lateral de partidas

La interfaz SHALL mostrar un panel lateral con el listado de partidas en subsecciones plegables «Fijados» y «Partidas», un botón «Nueva partida» y los botones de acceso rápido «Buscar» y «Biblioteca». El listado MUST ser desplazable y cada subsección MUST mostrarse solo si tiene partidas. Desde el panel el usuario MUST poder abrir, crear y fijar partidas; la abierta MUST quedar marcada y la elección del juego MUST hacerse en el diálogo de «Nueva partida».

#### Scenario: Panel visible en pantallas anchas

- **WHEN** el usuario carga la aplicación en una pantalla ancha
- **THEN** el panel lateral aparece visible y el control de cabecera puede ocultarlo y mostrarlo

#### Scenario: Subsecciones solo con contenido

- **WHEN** el usuario mira el panel lateral
- **THEN** la subsección «Fijados» solo aparece si hay partidas fijadas y la subsección «Partidas» solo si hay partidas

#### Scenario: Panel sin partidas

- **WHEN** el usuario no tiene ninguna partida
- **THEN** el panel muestra los botones de acceso rápido, «Nueva partida» y un mensaje que indica que no hay partidas, sin subsecciones

#### Scenario: Subsección plegable

- **WHEN** el usuario pulsa el título de una subsección
- **THEN** la subsección se pliega o se despliega y el control refleja su estado (`aria-expanded`)

#### Scenario: Partidas fijadas agrupadas

- **WHEN** el usuario fija una partida
- **THEN** la partida aparece en la subsección «Fijados» en lugar de en «Partidas»

#### Scenario: Abrir partida desde su fila

- **WHEN** el usuario pulsa la fila de una partida distinta en el panel lateral
- **THEN** la conversación muestra esa partida y el panel marca la partida seleccionada

#### Scenario: Borrar partida con icono al pasar el ratón

- **WHEN** el usuario pasa el ratón sobre una fila de partida, abre su menú «...» y elige «Eliminar»
- **THEN** aparecen los botones de acción sobre el indicador de actividad y, tras confirmar, la partida se elimina

#### Scenario: Botones de acceso rápido

- **WHEN** el usuario mira la sección superior del panel lateral
- **THEN** junto al control del panel aparecen los botones «Buscar» (icono de lupa) y «Biblioteca», deshabilitados

#### Scenario: Crear partida desde el panel

- **WHEN** el usuario pulsa «Nueva partida» en el panel lateral, elige un juego en el diálogo de configuración inicial y pulsa confirmar
- **THEN** se crea la partida con los ajustes seleccionados, se abre su conversación y aparece en el panel como la más reciente

### Requirement: Controles de cuenta en el panel lateral

La interfaz SHALL colocar en la parte inferior del panel lateral una sección de usuario que muestre el avatar del usuario a la izquierda, su nombre a la derecha y, cuando el usuario es administrador, la etiqueta «Administrador» bajo el nombre. Pulsar la sección MUST abrir un menú con las acciones «Administración» (solo si el usuario es administrador), «Ajustes» y «Cerrar sesión». Estas acciones MUST dejarse de mostrar como botones fijos del panel.

#### Scenario: Ubicación de los controles

- **WHEN** el usuario mira la parte inferior del panel lateral
- **THEN** aparece una sección de usuario con su avatar, su nombre y, si es administrador, la etiqueta «Administrador», en lugar de botones fijos

#### Scenario: Menú de usuario

- **WHEN** el usuario pulsa la sección de usuario
- **THEN** se abre un menú con «Ajustes» y «Cerrar sesión», y con «Administración» solo si el usuario es administrador

#### Scenario: Cabecera sin controles de cuenta

- **WHEN** el usuario abre una partida
- **THEN** la cabecera superior muestra el título de la partida y sus ajustes, sin controles de cuenta

#### Scenario: Cerrar sesión desde el panel

- **WHEN** el usuario elige «Cerrar sesión» en el menú de la sección de usuario
- **THEN** la sesión se cierra y se muestra la pantalla de login

#### Scenario: Pantalla estrecha

- **WHEN** la anchura de la ventana es menor que el umbral de pantalla estrecha
- **THEN** la sección de usuario se alcanza abriendo el panel lateral como superposición con su control de cabecera

### Requirement: Estilo de los botones de acción del panel lateral

El botón «Nueva partida» del panel lateral y los elementos del menú de usuario SHALL compartir un único aspecto: sin bordes, con el texto alineado a la izquierda, con un icono a la izquierda del texto y con el mismo color de texto. El icono MUST ser decorativo: el nombre accesible MUST seguir siendo el texto.

#### Scenario: Aspecto unificado de los botones

- **WHEN** el usuario mira «Nueva partida» y los elementos del menú de usuario
- **THEN** comparten el mismo aspecto: sin bordes, texto alineado a la izquierda, icono a la izquierda del texto y del mismo color

#### Scenario: Icono identificativo de cada botón

- **WHEN** el usuario mira los controles de acción del panel lateral
- **THEN** «Nueva partida» lleva un icono de más y el menú de usuario iconos de escudo («Administración»), engranaje («Ajustes») y salida («Cerrar sesión»)

#### Scenario: El icono no altera el nombre accesible

- **WHEN** la interfaz se explora con nombres accesibles (por ejemplo, con un lector de pantalla)
- **THEN** los controles se anuncian únicamente con su texto («Nueva partida», «Administración», «Ajustes», «Cerrar sesión»), sin el icono

### Requirement: Título de la partida en la cabecera superior

La interfaz SHALL mostrar una única cabecera superior con la partida abierta, con su título a la izquierda y los ajustes de la partida a la derecha; la conversación MUST NOT mostrar una segunda cabecera. Sin partida abierta, la cabecera MUST ocultarse salvo el control del panel cuando el panel está oculto. Los controles de estilización y streaming MUST ser botones-icono con su texto como tooltip y `aria-pressed`.

#### Scenario: Partida abierta

- **WHEN** el usuario abre una partida desde el panel lateral o crea una nueva
- **THEN** una única cabecera muestra el título de la partida a la izquierda y los ajustes de la partida a la derecha

#### Scenario: Sin partida abierta

- **WHEN** el usuario está en la vista de selección de partida con el panel lateral visible
- **THEN** no se muestra ninguna cabecera (ni barra vacía); si el panel lateral está oculto, la cabecera conserva solo el control del panel

#### Scenario: Controles icono de estilización y streaming

- **WHEN** el usuario mira los ajustes en la cabecera de una partida abierta
- **THEN** la estilización y el streaming se muestran como botones-icono con su texto como tooltip, y pulsarlos los alterna reflejando su estado
