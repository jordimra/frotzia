# Spec Delta: chat-interface

## MODIFIED Requirements

### Requirement: Una conversación por partida

El sistema SHALL presentar cada partida como una conversación. El usuario SHALL poder listar sus partidas, ordenadas por última actividad descendente, con el título del juego y la fecha de última actividad, y crear una nueva eligiendo un juego del catálogo. La conversación de una partida recién creada MUST abrirse de inmediato, sin esperar a que termine en el servidor la preparación de su introducción.

#### Scenario: Listado de partidas

- **WHEN** un usuario autenticado abre la aplicación
- **THEN** ve solo sus partidas, la más reciente primero

#### Scenario: Nueva conversación

- **WHEN** el usuario elige un juego del catálogo para empezar
- **THEN** se crea la partida y se abre su conversación al instante, cuyo primer mensaje es la introducción del juego cuando está lista

#### Scenario: Espera de la introducción en el chat

- **WHEN** la conversación de una partida recién creada se abre y su introducción aún no está lista
- **THEN** el chat muestra un indicador de progreso con `role="status"` y la entrada de comandos permanece deshabilitada hasta que la introducción llega

### Requirement: Envío de entradas

El usuario SHALL poder enviar una entrada a su partida y recibir uno de estos resultados: un turno completado, una petición de desambiguación con alternativas seleccionables, el resultado de un meta-comando o un error. La interfaz MUST bloquear el envío mientras haya una operación en curso en esa partida.

#### Scenario: Turno completado

- **WHEN** el usuario envía una entrada válida
- **THEN** la conversación muestra su mensaje y la salida del nuevo turno

#### Scenario: Desambiguación

- **WHEN** la entrada resulta ambigua
- **THEN** la interfaz muestra las alternativas como opciones seleccionables y no añade ningún turno

#### Scenario: Partida ocupada

- **WHEN** el servidor responde 409 con código `busy` a una entrada
- **THEN** la interfaz informa de que hay una operación en curso y no pierde el texto escrito

#### Scenario: Otros errores no se informan como ocupación

- **WHEN** el servidor responde con un error de código distinto de `busy`, con el streaming activado o desactivado
- **THEN** la interfaz muestra el mensaje que corresponda a ese código o el error genérico, y nunca el mensaje de operación en curso

#### Scenario: Envío bloqueado durante la creación

- **WHEN** la partida está en preparación y su introducción aún no está lista
- **THEN** la interfaz bloquea el envío de entradas hasta que la preparación termina

### Requirement: Diálogo de configuración inicial al crear partida

Al solicitar la creación de una nueva partida desde el panel lateral, la interfaz SHALL mostrar un cuadro de diálogo modal sobre toda la ventana que permita elegir de inicio el idioma de escritura, la activación de la estilización y la activación de la salida en streaming. Si el juego elegido no admite guardado, el diálogo MUST incluir en su contenido la advertencia correspondiente antes de confirmar. Tras confirmar MUST cerrarse de inmediato.

#### Scenario: Crear partida con configuración inicial personalizada

- **WHEN** el usuario pulsa crear partida, elige idioma de escritura `es`, activa la estilización y activa la salida en streaming, y pulsa confirmar
- **THEN** se crea la partida con el idioma de escritura y la estilización elegidos, se guarda la preferencia de streaming para esa partida y se abre la conversación con esos tres ajustes aplicados

#### Scenario: El diálogo no retiene la espera de creación

- **WHEN** el usuario confirma el diálogo de configuración inicial
- **THEN** el diálogo se cierra y se abre la conversación, que muestra el progreso de preparación en lugar de que el diálogo permanezca bloqueado

#### Scenario: Cancelar el diálogo de nueva partida

- **WHEN** el usuario pulsa crear partida y luego pulsa cancelar en el diálogo de configuración
- **THEN** el diálogo se cierra y no se crea ninguna partida

#### Scenario: Advertencia de juego sin guardado integrada en el diálogo

- **WHEN** el usuario pulsa crear partida habiendo seleccionado un juego que no admite guardado
- **THEN** el diálogo de configuración inicial muestra también el aviso de que el juego no se puede guardar y solo crea la partida si el usuario confirma

## ADDED Requirements

### Requirement: Introducción recibida en streaming

Cuando el streaming está activado en la partida, la introducción de una partida recién creada SHALL recibirse en streaming: el texto aparece progresivamente como texto provisional y, al terminar, el evento final MUST sustituirlo por la salida validada o por la salida cruda de fallback. Con el streaming desactivado, la introducción MUST entregarse completa cuando esté lista.

#### Scenario: Streaming activado

- **WHEN** el usuario crea una partida con el streaming activado y la estilización produce texto
- **THEN** ve el texto de la introducción aparecer progresivamente y, al terminar, el mensaje queda con la salida final

#### Scenario: Streaming desactivado

- **WHEN** el usuario crea una partida con el streaming desactivado
- **THEN** la conversación muestra la introducción completa cuando la preparación termina, sin texto intermedio

### Requirement: Título de la partida en la cabecera superior

La interfaz SHALL mostrar el título del juego de la partida abierta en la cabecera superior de la aplicación. La cabecera de la conversación MUST conservar los ajustes de la partida sin repetir el título de la cabecera superior.

#### Scenario: Partida abierta

- **WHEN** el usuario abre una partida desde el panel lateral o crea una nueva
- **THEN** la cabecera superior muestra el título de ese juego

#### Scenario: Sin partida abierta

- **WHEN** el usuario está en la vista de selección de partida
- **THEN** la cabecera superior no muestra ningún título de partida
