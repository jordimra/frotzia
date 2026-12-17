# chat-interface Specification

## Purpose

Ofrece al usuario una interfaz web de chat en la que cada conversación es una partida: listado de partidas, historial de turnos, envío de entradas con streaming opcional, edición de mensajes con rollback y ajustes de idioma y estilización.

## Requirements

### Requirement: Una conversación por partida
El sistema SHALL presentar cada partida como una conversación. El usuario SHALL poder listar sus partidas, ordenadas por última actividad descendente, con el título del juego y la fecha de última actividad, y crear una nueva eligiendo un juego del catálogo.

#### Scenario: Listado de partidas
- **WHEN** un usuario autenticado abre la aplicación
- **THEN** ve solo sus partidas, la más reciente primero

#### Scenario: Nueva conversación
- **WHEN** el usuario elige un juego del catálogo para empezar
- **THEN** se crea una partida y se abre una conversación cuyo primer mensaje es la introducción del juego

### Requirement: Historial de la conversación
Al abrir una partida, el sistema SHALL mostrar sus turnos en orden: la entrada original del usuario y la salida entregada, mostrando un aviso de salida RAW cuando una salida es cruda por fallback.

#### Scenario: Reabrir una partida
- **WHEN** el usuario abre una partida con 12 turnos
- **THEN** ve los turnos 0 a 12 en orden con sus entradas originales y salidas entregadas

#### Scenario: Turno con fallback
- **WHEN** el historial incluye un turno cuya salida estilizada es nula
- **THEN** la interfaz muestra la salida cruda con el aviso de salida RAW

### Requirement: Envío de entradas
El usuario SHALL poder enviar una entrada a su partida y recibir uno de estos resultados: un turno completado, una petición de desambiguación con alternativas seleccionables, el resultado de un meta-comando o un error. La interfaz MUST bloquear el envío mientras haya una operación en curso en esa partida.

#### Scenario: Turno completado
- **WHEN** el usuario envía una entrada válida
- **THEN** la conversación muestra su mensaje y la salida del nuevo turno

#### Scenario: Desambiguación
- **WHEN** la entrada resulta ambigua
- **THEN** la interfaz muestra las alternativas como opciones seleccionables y no añade ningún turno

#### Scenario: Partida ocupada
- **WHEN** el servidor responde 409 a una entrada
- **THEN** la interfaz informa de que hay una operación en curso y no pierde el texto escrito

### Requirement: Streaming opcional de la salida
El sistema SHALL permitir recibir la salida estilizada en streaming mediante Server-Sent Events como texto provisional. El evento final MUST contener la salida validada o la salida cruda de fallback, y la interfaz MUST sustituir el texto provisional por ese contenido final.

#### Scenario: Streaming con validación correcta
- **WHEN** el usuario tiene el streaming activado y la estilización supera la validación
- **THEN** ve el texto aparecer progresivamente y, al terminar, el mensaje queda con la salida validada

#### Scenario: Streaming con fallback
- **WHEN** el texto transmitido no supera la validación al completarse
- **THEN** la interfaz reemplaza el texto provisional por la salida cruda con el aviso de salida RAW

#### Scenario: Sin streaming
- **WHEN** el streaming está desactivado
- **THEN** el sistema devuelve el resultado del turno en una sola respuesta con la salida final

### Requirement: Edición de mensajes con rollback
La interfaz SHALL permitir editar cualquier entrada anterior del usuario, salvo el turno 0. Antes de aplicar la edición MUST advertir de que los turnos posteriores se descartarán y, al confirmar, MUST mostrar la conversación resultante del rollback.

#### Scenario: Edición confirmada
- **WHEN** el usuario edita la entrada del turno 4 de 10 y confirma la advertencia
- **THEN** la conversación muestra los turnos 0 a 3 y el nuevo turno 4, sin los turnos posteriores

#### Scenario: Edición cancelada
- **WHEN** el usuario cancela la advertencia
- **THEN** la conversación no cambia

### Requirement: Confirmación de reinicio
Ante `/reiniciar`, la interfaz SHALL pedir confirmación explícita antes de solicitar el reinicio al servidor.

#### Scenario: Confirmación de reinicio
- **WHEN** el usuario envía `/reiniciar`
- **THEN** la interfaz muestra una confirmación y solo reinicia la partida si el usuario acepta

### Requirement: Ajustes de idioma y estilización
La interfaz SHALL permitir cambiar el `uiLanguage` del usuario y, por partida, el `playerLanguage` y la activación de la estilización. Los textos de la propia interfaz MUST mostrarse en el `uiLanguage`.

#### Scenario: Cambio de playerLanguage desde la conversación
- **WHEN** el usuario selecciona `en` como idioma de escritura en una partida
- **THEN** las entradas siguientes de esa partida se tratan como escritas en inglés

### Requirement: Renderizado seguro del texto
La interfaz MUST renderizar como texto plano toda salida del juego, del LLM y entrada del usuario, sin interpretar HTML ni scripts contenidos en ellas.

#### Scenario: Salida con marcado
- **WHEN** una salida contiene `<script>alert(1)</script>`
- **THEN** la interfaz muestra esos caracteres literalmente y no ejecuta ningún script

### Requirement: Borrado de conversaciones
La interfaz SHALL permitir borrar una conversación tras una confirmación explícita que advierta de que se eliminarán de forma irreversible todos sus turnos y saves.

#### Scenario: Borrado confirmado
- **WHEN** el usuario borra una conversación y acepta la advertencia
- **THEN** la conversación desaparece del listado y ya no puede abrirse

#### Scenario: Borrado cancelado
- **WHEN** el usuario cancela la advertencia
- **THEN** la conversación se conserva sin cambios

### Requirement: Visualización de avisos
La interfaz SHALL mostrar en la conversación los avisos de contratiempos y de salida RAW que envíe el servidor, diferenciados visualmente de la salida del juego.

#### Scenario: Aviso de contratiempo
- **WHEN** el servidor devuelve un aviso de que la partida continúa desde un turno anterior
- **THEN** la conversación muestra el aviso con un estilo distinto al de los mensajes del juego y refleja el turno indicado

### Requirement: Pantalla de login según los métodos disponibles
La pantalla de login SHALL mostrar únicamente los métodos de inicio de sesión que el servidor declara activos. Con el login de desarrollo activo, muestra un campo de nombre y un botón para entrar.

#### Scenario: Solo GitHub activo
- **WHEN** el servidor declara activo solo `github`
- **THEN** la pantalla de login muestra solo la opción de GitHub

#### Scenario: Login de desarrollo
- **WHEN** el servidor declara activo `dev` y el usuario escribe un nombre y pulsa entrar
- **THEN** el usuario entra en la aplicación y ve su listado de partidas

### Requirement: Servidor no disponible en la pantalla de login
Si el cliente no puede obtener los métodos de inicio de sesión porque el servidor no responde, SHALL mostrar un aviso de que no se puede contactar con el servidor, con la opción de reintentar, y MUST NOT mostrar opciones de login que llevarían a un error.

#### Scenario: Servidor caído
- **WHEN** el cliente se carga y la consulta de métodos de login falla por red o con un error 5xx
- **THEN** la pantalla muestra el aviso de servidor no disponible y un botón de reintentar, sin botones de proveedor

### Requirement: Aviso de errores de login
Si el usuario vuelve a la aplicación con un código de error de login, el cliente SHALL mostrar un mensaje traducido a su idioma que explique el fallo y retirar el código de la URL.

#### Scenario: Vuelta con state inválido
- **WHEN** el navegador vuelve a la aplicación con el código de error `invalid_state`
- **THEN** la pantalla de login muestra un mensaje que invita a reintentar y la URL queda sin el código

### Requirement: Catálogo vacío
Si el catálogo no contiene ningún juego, la pantalla de nueva partida SHALL mostrar un mensaje que explique que no hay historias disponibles, en lugar de una lista vacía.

#### Scenario: Sin historias
- **WHEN** un usuario autenticado abre la creación de partida y el catálogo está vacío
- **THEN** ve el mensaje de que no hay historias disponibles y no puede crear partidas

### Requirement: Diálogos de confirmación sobre toda la ventana
Los diálogos de confirmación de la interfaz SHALL mostrarse como un modal que cubre toda la ventana del navegador y oscurece todo el contenido, incluidos el panel lateral y la conversación, con independencia de la zona desde la que se disparen y de si el panel lateral está abierto, cerrado o superpuesto.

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
