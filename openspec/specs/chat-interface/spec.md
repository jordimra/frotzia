# chat-interface Specification

## Purpose

Ofrece al usuario una interfaz web de chat en la que cada conversación es una partida: listado de partidas, historial de turnos, envío de entradas con streaming opcional, edición de mensajes con rollback y ajustes de idioma y estilización.

## Requirements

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

### Requirement: Historial de la conversación

Al abrir una partida, el sistema SHALL mostrar sus turnos en orden: la entrada original del usuario y la salida entregada. El aviso de salida RAW MUST mostrarse solo cuando la salida es cruda por fallback y el idioma efectivo del juego difiere del `uiLanguage` del usuario; si coinciden, la salida cruda MUST mostrarse como salida normal del turno, sin aviso.

#### Scenario: Reabrir una partida

- **WHEN** el usuario abre una partida con 12 turnos
- **THEN** ve los turnos 0 a 12 en orden con sus entradas originales y salidas entregadas

#### Scenario: Turno con fallback

- **WHEN** el historial incluye un turno cuya salida estilizada es nula y el idioma efectivo del juego difiere del `uiLanguage` del usuario
- **THEN** la interfaz muestra la salida cruda con el aviso de salida RAW

#### Scenario: Turno con fallback en mismo idioma

- **WHEN** el historial incluye un turno cuya salida estilizada es nula y el idioma efectivo del juego coincide con el `uiLanguage` del usuario
- **THEN** la interfaz muestra la salida cruda como salida normal del turno, sin aviso

### Requirement: Envío de entradas

El usuario SHALL poder enviar una entrada a su partida y recibir uno de estos resultados: un turno completado, una petición de desambiguación con alternativas seleccionables, el resultado de un meta-comando o un error. Las alternativas de desambiguación MUST mostrarse en el idioma de escritura; al elegirlas se envía su comando en el idioma del juego. La interfaz MUST bloquear el envío mientras haya una operación en curso en esa partida.

#### Scenario: Turno completado

- **WHEN** el usuario envía una entrada válida
- **THEN** la conversación muestra su mensaje y la salida del nuevo turno

#### Scenario: Desambiguación

- **WHEN** la entrada resulta ambigua
- **THEN** la interfaz muestra las alternativas en el idioma de escritura como opciones seleccionables y no añade ningún turno

#### Scenario: Partida ocupada

- **WHEN** el servidor responde 409 con código `busy` a una entrada
- **THEN** la interfaz informa de que hay una operación en curso y no pierde el texto escrito

#### Scenario: Otros errores no se informan como ocupación

- **WHEN** el servidor responde con un error de código distinto de `busy`, con el streaming activado o desactivado
- **THEN** la interfaz muestra el mensaje que corresponda a ese código o el error genérico, y nunca el mensaje de operación en curso

#### Scenario: Envío bloqueado durante la creación

- **WHEN** la partida está en preparación y su introducción aún no está lista
- **THEN** la interfaz bloquea el envío de entradas hasta que la preparación termina

### Requirement: Streaming opcional de la salida

El sistema SHALL permitir recibir la salida estilizada en streaming mediante Server-Sent Events como texto provisional. El evento final MUST contener la salida validada o la salida cruda de fallback, y la interfaz MUST sustituir el texto provisional por ese contenido final. Cuando la estilización devuelva la salida estructurada como JSON, el texto provisional MUST contener la prosa del campo de texto estilizado, no el JSON crudo. Aplica también al turno reejecutado por una edición.

#### Scenario: Streaming con validación correcta

- **WHEN** el usuario tiene el streaming activado y la estilización supera la validación
- **THEN** ve el texto aparecer progresivamente y, al terminar, el mensaje queda con la salida validada

#### Scenario: Streaming con fallback

- **WHEN** el texto transmitido no supera la validación al completarse y el idioma efectivo del juego difiere del `uiLanguage` del usuario
- **THEN** la interfaz reemplaza el texto provisional por la salida cruda con el aviso de salida RAW

#### Scenario: Streaming con fallback en mismo idioma

- **WHEN** el texto transmitido no supera la validación al completarse y el idioma efectivo del juego coincide con el `uiLanguage` del usuario
- **THEN** la interfaz reemplaza el texto provisional por la salida cruda sin aviso

#### Scenario: Sin streaming

- **WHEN** el streaming está desactivado
- **THEN** el sistema devuelve el resultado del turno en una sola respuesta con la salida final

#### Scenario: Provisoria con la prosa estilizada, no con el JSON

- **WHEN** el usuario tiene el streaming activado y el proveedor devuelve la salida estilizada como JSON estructurado (p. ej. `{"text": "...", "mappings": []}`)
- **THEN** el texto provisional recibido contiene la prosa del campo `text` con sus escapes decodificados (saltos de línea incluidos) y no fragmentos de JSON (llaves, nombres de campo ni secuencias de escape)

#### Scenario: Streaming del turno reejecutado por una edición

- **WHEN** el usuario reejecuta un turno editándolo con el streaming activado
- **THEN** la salida llega como texto provisional y el evento final entrega la salida validada o la cruda de fallback, sustituyendo el texto provisional

### Requirement: Indicador de progreso de estilización en streaming

Cuando el modo streaming y la estilización LLM están activados en la partida y hay un turno en curso sin texto provisional recibido todavía, la interfaz SHALL mostrar un indicador accesible (`role="status"`, `aria-live="polite"`) con un spinner, la etiqueta de estilización y un contador de segundos transcurridos desde `0` que se incrementa cada segundo. El indicador MUST desaparecer en cuanto llegue texto provisional, se reciba el evento `final`, ocurra un error o finalice la operación.

#### Scenario: Aparición y avance del contador mientras se espera la estilización

- **WHEN** el usuario envía una entrada con streaming y estilización activados y aún no ha llegado texto provisional del servidor
- **THEN** la conversación muestra un elemento con `role="status"` y `aria-live="polite"` que incluye un spinner, el texto de estilización y el contador empezando en `0`
- **AND** el contador se incrementa en `1` cada segundo transcurrido mientras continúa la espera

#### Scenario: Ocultación al recibir texto provisional

- **WHEN** el indicador de progreso está visible y llega el primer fragmento de texto provisional por SSE
- **THEN** el indicador de progreso desaparece para no duplicar la salida provisional

#### Scenario: Ocultación al recibir el evento final o un error

- **WHEN** el indicador de progreso está visible y el servidor entrega el evento `final` o un evento `error`
- **THEN** el indicador de progreso desaparece y el temporizador se detiene

#### Scenario: Reinicio del contador en turnos sucesivos

- **WHEN** el usuario envía un nuevo turno tras haber completado uno anterior en el que avanzó el contador
- **THEN** el contador vuelve a empezar desde `0`

#### Scenario: Sin indicador cuando streaming o estilización están desactivados

- **WHEN** el usuario envía una entrada con el streaming desactivado o con la estilización desactivada
- **THEN** la interfaz no muestra el indicador de progreso de estilización en streaming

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

### Requirement: Feedback del proceso de edición

Tras confirmar la edición de un mensaje, la interfaz SHALL informar del proceso en curso: MUST retirar de inmediato de la vista los turnos que se van a descartar y MUST mostrar un indicador con spinner (`role="status"`) hasta que el servidor entrega el resultado. Si la petición falla, el indicador MUST desaparecer, la conversación MUST recargarse y mostrarse el error correspondiente.

#### Scenario: Spinner mientras se procesa la edición

- **WHEN** el usuario confirma la edición de un mensaje y el servidor aún no ha devuelto el resultado
- **THEN** los turnos que se van a descartar dejan de mostrarse y aparece un spinner con `role="status"`

#### Scenario: Error durante el proceso de edición

- **WHEN** la petición de edición falla
- **THEN** el spinner desaparece, la conversación se recarga al estado vigente y se muestra el error correspondiente

### Requirement: Confirmación de reinicio

Ante `/reiniciar`, la interfaz SHALL pedir confirmación explícita antes de solicitar el reinicio al servidor.

#### Scenario: Confirmación de reinicio

- **WHEN** el usuario envía `/reiniciar`
- **THEN** la interfaz muestra una confirmación y solo reinicia la partida si el usuario acepta

### Requirement: Ajustes de idioma y estilización

La interfaz SHALL permitir cambiar el `uiLanguage` del usuario desde el cuadro de diálogo de Ajustes y, por partida, el `playerLanguage`, el idioma del juego, la activación de la estilización y la activación de la salida en streaming. El estado de estos ajustes por partida MUST conservarse a nivel de partida al cambiar entre partidas o recargar la aplicación, sin modificar los contratos del servidor. Los textos de la propia interfaz MUST mostrarse en el `uiLanguage`.

#### Scenario: Cambio de playerLanguage desde la conversación

- **WHEN** el usuario selecciona `en` como idioma de escritura en una partida
- **THEN** las entradas siguientes de esa partida se tratan como escritas en inglés

#### Scenario: Cambio del idioma del juego desde la conversación

- **WHEN** el usuario selecciona `es` como idioma del juego en una partida cuyo juego está en inglés
- **THEN** las entradas siguientes se resuelven con `es` como idioma efectivo del juego

#### Scenario: Persistencia por partida de la preferencia de streaming

- **WHEN** el usuario activa la salida en streaming en la partida A, la deja desactivada en la partida B y alterna entre ambas partidas o recarga la página
- **THEN** la partida A conserva el streaming activado y la partida B lo conserva desactivado

#### Scenario: Cambio de idioma desde el diálogo de Ajustes

- **WHEN** el usuario abre el cuadro de diálogo de Ajustes, selecciona otro idioma de la interfaz y guarda
- **THEN** los textos de la interfaz se muestran en el nuevo idioma y la cabecera no contiene ningún selector de idioma

### Requirement: Visibilidad del idioma efectivo en el selector del juego

Cuando el idioma del juego configurado de una partida es `auto`, el selector del idioma del juego MUST mostrar el idioma efectivo resuelto junto a `auto` si es conocido (p. ej. «auto (es)»), y solo «auto» si todavía no se conoce. El idioma efectivo MUST mostrarse aunque no pertenezca a la lista de idiomas de la interfaz.

#### Scenario: Idioma efectivo conocido con auto

- **WHEN** el usuario abre una partida cuyo idioma del juego está configurado en `auto` y el idioma del juego ya se conoce (p. ej. `es`)
- **THEN** el selector muestra «auto (es)», la configuración guardada sigue siendo `auto` y la partida continúa resolviéndose con `es` como idioma efectivo

#### Scenario: Idioma efectivo aún desconocido

- **WHEN** el idioma del juego está configurado en `auto` y el idioma del juego todavía no se conoce
- **THEN** el selector muestra solo «auto»

#### Scenario: Idioma efectivo fuera de la lista de la interfaz

- **WHEN** el idioma del juego está configurado en `auto` y el idioma del juego no pertenece a la lista de idiomas de la interfaz (p. ej. `nl`)
- **THEN** el selector muestra «auto (nl)»

#### Scenario: Idioma del juego configurado

- **WHEN** el usuario selecciona un idioma concreto (p. ej. `es`) como idioma del juego de la partida
- **THEN** el selector muestra ese idioma sin cambios y la partida se resuelve con él como idioma efectivo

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

### Requirement: Avatar de usuario en los controles de cuenta

La interfaz SHALL mostrar en la sección de usuario del panel lateral y en el control de usuario del panel colapsado la imagen de avatar que informe `GET /me` en `avatarUrl`. Si el usuario no tiene avatar —o su imagen falla al cargar— MUST mostrarse el icono genérico de usuario. La imagen MUST ser decorativa: el nombre accesible de la sección y del control del minirrail MUST seguir siendo el label de usuario existente.

#### Scenario: Avatar informado por el servidor

- **WHEN** la aplicación carga con un usuario cuyo `GET /me` informa `avatarUrl`
- **THEN** la sección de usuario del panel lateral muestra la imagen del avatar junto al nombre

#### Scenario: Minirrail con avatar

- **WHEN** el panel está colapsado y el usuario tiene `avatarUrl`
- **THEN** el control de usuario del minirrail muestra la imagen del avatar

#### Scenario: Fallback sin avatar

- **WHEN** el usuario no tiene avatar (por ejemplo, login de desarrollo)
- **THEN** la sección de usuario y el control del minirrail muestran el icono genérico de usuario

#### Scenario: Fallo de carga de la imagen

- **WHEN** la imagen del avatar no puede cargarse
- **THEN** se muestra el icono genérico de usuario en su lugar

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

### Requirement: Cuadro de diálogo de ajustes

La interfaz SHALL mostrar un cuadro de diálogo modal que cubre toda la ventana al pulsar "Ajustes". El diálogo SHALL contener el idioma de la interfaz, la configuración del LLM (proveedor, URL de la API, modelo, clave de API y timeout) con un control de prueba de conexión, y una sección plegable "Avanzados", oculta de manera predeterminada, con los umbrales de detección y traducción y las cuotas de uso del LLM.

#### Scenario: Apertura del diálogo

- **WHEN** el usuario pulsa "Ajustes" en el panel lateral
- **THEN** el diálogo aparece centrado en la ventana con una capa que oscurece todo el contenido

#### Scenario: Sección avanzada oculta de primeras

- **WHEN** el usuario abre el diálogo sin desplegar la sección "Avanzados"
- **THEN** no se muestran los umbrales ni las cuotas, y al desplegarla estos aparecen

#### Scenario: Campo de clave sin valor actual

- **WHEN** el usuario abre el diálogo teniendo una clave de API guardada
- **THEN** el campo de clave se muestra vacío indicando que hay una clave guardada, sin revelar su valor

### Requirement: Guardado de los ajustes desde el diálogo

Guardar el diálogo SHALL aplicar y persistir en una sola operación todos los cambios realizados y MUST cerrarse al terminar correctamente. Cancelar o cerrar MUST NOT modificar ningún ajuste. Un rechazo del servidor MUST mostrarse en el diálogo sin cerrarlo ni perder lo escrito.

#### Scenario: Guardado con éxito

- **WHEN** el usuario cambia el modelo del LLM y pulsa guardar
- **THEN** el diálogo se cierra, el cambio queda aplicado a sus turnos posteriores y al reabrir el diálogo se muestra el nuevo valor

#### Scenario: Cancelación

- **WHEN** el usuario modifica un valor y pulsa cancelar
- **THEN** el diálogo se cierra y ningún ajuste ha cambiado

#### Scenario: Rechazo del servidor

- **WHEN** el usuario guarda un valor inválido y el servidor responde 400
- **THEN** el diálogo permanece abierto mostrando el error y sin cambios guardados

### Requirement: Renderizado seguro del texto

La interfaz MUST renderizar como texto plano toda salida del juego, del LLM y entrada del usuario, sin interpretar HTML ni scripts contenidos en ellas.

#### Scenario: Salida con marcado

- **WHEN** una salida contiene `<script>alert(1)</script>`
- **THEN** la interfaz muestra esos caracteres literalmente y no ejecuta ningún script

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

### Requirement: Visualización de avisos

La interfaz SHALL mostrar en la conversación los avisos que envíe el servidor (contratiempos, salida RAW e idioma detectado), diferenciados visualmente de la salida del juego. Los avisos con traducción disponible en el `uiLanguage` (al menos `game_language_detected`) MUST mostrarse con un mensaje legible; el resto de códigos MAY mostrarse cualificados por su código.

#### Scenario: Aviso de contratiempo

- **WHEN** el servidor devuelve un aviso de que la partida continúa desde un turno anterior
- **THEN** la conversación muestra el aviso con un estilo distinto al de los mensajes del juego y refleja el turno indicado

#### Scenario: Mensaje legible del aviso de idioma detectado

- **WHEN** el servidor devuelve el aviso `game_language_detected`
- **THEN** la conversación muestra su mensaje legible en el `uiLanguage` del usuario, no el código crudo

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

### Requirement: Indicador de partidas finalizadas

La interfaz SHALL marcar en el panel lateral, con una marca de verificación dentro de un círculo y el título atenuado, las partidas que no pueden continuarse. La marca MUST seguir al estado de la partida que informa el servidor y MUST NO afectar a las partidas que sí pueden continuarse.

#### Scenario: Partida finalizada en el panel

- **WHEN** el listado de partidas incluye una partida con `continuable` en `false`
- **THEN** su fila muestra una marca de verificación dentro de un círculo con un nombre accesible y el título aparece atenuado

#### Scenario: Partida que sí continúa

- **WHEN** el listado de partidas incluye una partida con `continuable` en `true`
- **THEN** su fila no muestra la marca de finalizada y el título conserva su estilo habitual

#### Scenario: Partida con guardado siempre continuable

- **WHEN** una partida con guardado ha terminado o su proceso se ha expulsado
- **THEN** el listado la marca con `continuable` en `true` y el panel no muestra la marca de finalizada, porque puede rehidratarse desde su save

#### Scenario: Partida finalizada al abrirla

- **WHEN** el usuario abre una partida marcada como no continuable
- **THEN** la conversación informa de que la partida ha terminado y no admite nuevos turnos

### Requirement: Icono de partida archivada en el panel

La interfaz SHALL identificar las partidas archivadas en el panel lateral mostrando, en lugar del icono de mando, un icono de caja de archivo —una caja con tapa y una flecha apuntando hacia abajo en su interior— con nombre accesible. Este icono MUST tener prioridad sobre el icono de juego deshabilitado y MUST convivir con la marca de partida finalizada cuando la partida también esté finalizada.

#### Scenario: Fila de partida archivada

- **WHEN** el listado de partidas incluye una partida archivada
- **THEN** su fila muestra el icono de caja de archivo con un nombre accesible en lugar del icono de mando

#### Scenario: Archivada de un juego deshabilitado

- **WHEN** una partida archivada pertenece a un juego deshabilitado
- **THEN** su fila muestra el icono de caja de archivo en lugar del icono de prohibido del juego deshabilitado

#### Scenario: Archivada y finalizada

- **WHEN** una partida archivada está además finalizada (`continuable` en `false`)
- **THEN** su fila muestra el icono de caja de archivo y la marca de partida finalizada

#### Scenario: Desarchivar restaura el icono de estado

- **WHEN** el usuario desarchiva una partida
- **THEN** su fila deja de mostrar el icono de caja de archivo y vuelve al icono que corresponda a su estado

### Requirement: Barra lateral de partidas

La interfaz SHALL mostrar un panel lateral con el listado de partidas en subsecciones plegables «Fijados», «Partidas en curso» y «Partidas archivadas», un botón «Nueva partida» y los botones de acceso rápido «Buscar» y «Biblioteca». El listado MUST ser desplazable y cada subsección MUST mostrarse solo si tiene partidas. Desde el panel el usuario MUST poder abrir, crear y fijar partidas; la abierta MUST quedar marcada y la elección del juego MUST hacerse en el diálogo de «Nueva partida».

#### Scenario: Panel visible en pantallas anchas

- **WHEN** el usuario carga la aplicación en una pantalla ancha
- **THEN** el panel lateral aparece visible y el control de cabecera puede ocultarlo y mostrarlo

#### Scenario: Subsecciones solo con contenido

- **WHEN** el usuario mira el panel lateral
- **THEN** la subsección «Fijados» solo aparece si hay partidas fijadas, «Partidas en curso» solo si hay partidas en curso y «Partidas archivadas» solo si hay archivadas

#### Scenario: Panel sin partidas

- **WHEN** el usuario no tiene ninguna partida
- **THEN** el panel muestra los botones de acceso rápido, «Nueva partida» y un mensaje que indica que no hay partidas, sin subsecciones

#### Scenario: Subsección plegable

- **WHEN** el usuario pulsa el título de una subsección
- **THEN** la subsección se pliega o se despliega y el control refleja su estado (`aria-expanded`)

#### Scenario: Partidas fijadas agrupadas

- **WHEN** el usuario fija una partida
- **THEN** la partida aparece en la subsección «Fijados» en lugar de en «Partidas en curso»

#### Scenario: Abrir partida desde su fila

- **WHEN** el usuario pulsa la fila de una partida distinta en el panel lateral
- **THEN** la conversación muestra esa partida y el panel marca la partida seleccionada

#### Scenario: Borrar partida con icono al pasar el ratón

- **WHEN** el usuario pasa el ratón sobre una fila de partida, abre su menú «...» y elige «Eliminar»
- **THEN** aparecen los botones de acción sobre el indicador de actividad y, tras confirmar, la partida se elimina

#### Scenario: Botones de acceso rápido

- **WHEN** el usuario mira la sección superior del panel lateral y el listado de partidas
- **THEN** junto al control del panel aparece el botón «Buscar» (icono de lupa), activo
- **AND** justo debajo de «Nueva partida» aparece el botón «Biblioteca» con el mismo aspecto, activo

#### Scenario: Crear partida desde el panel

- **WHEN** el usuario pulsa «Nueva partida» en el panel lateral, elige un juego en el diálogo de configuración inicial y pulsa confirmar
- **THEN** se crea la partida con los ajustes seleccionados, se abre su conversación y aparece en el panel como la más reciente

### Requirement: Archivo de partidas

Cada partida en curso SHALL poder archivarse y desarchivarse desde el menú de su fila; el sistema MUST persistir el estado archivado y el listado MUST informarse de él. Las partidas archivadas MUST mostrarse en la subsección «Partidas archivadas» y MUST ser de solo lectura: su conversación muestra el historial sin permitir nuevas entradas, y la conversación abierta MUST pasar a solo lectura cuando su partida se archive.

#### Scenario: Archivar desde el menú

- **WHEN** el usuario elige «Archivar» en el menú de una partida en curso
- **THEN** la partida pasa a la subsección «Partidas archivadas»

#### Scenario: El estado archivado persiste

- **WHEN** se consulta de nuevo el listado de partidas tras archivar una
- **THEN** la partida sigue figurando como archivada

#### Scenario: Desarchivar desde el menú

- **WHEN** el usuario elige «Desarchivar» en el menú de una partida archivada
- **THEN** la partida vuelve a «Partidas en curso»

#### Scenario: Conversación de solo lectura

- **WHEN** el usuario abre una partida archivada
- **THEN** ve su historial sin campo de entrada, con un aviso de que la partida está archivada y es de solo lectura

#### Scenario: Archivar la partida abierta

- **WHEN** el usuario archiva la partida que tiene abierta
- **THEN** su conversación pasa a solo lectura hasta que la desarchive

#### Scenario: Menú de una partida archivada

- **WHEN** el usuario abre el menú de una partida archivada
- **THEN** se muestran «Desarchivar» y «Eliminar», sin acciones de fijado

### Requirement: Búsqueda global en un modal

Al pulsar «Buscar», la interfaz SHALL abrir un diálogo modal con un campo de búsqueda y los resultados, con filtros «Todo», «Juegos» y «Partidas». «Juegos» filtra el catálogo por título; «Partidas» devuelve las partidas del usuario cuyo título o el contenido de sus turnos contiene la consulta, con un extracto del primer turno coincidente. Pulsar un resultado MUST abrir la conversación de la partida o el diálogo «Nueva partida» según su tipo, cerrando el modal.

#### Scenario: Activar la búsqueda

- **WHEN** el usuario pulsa «Buscar»
- **THEN** se abre un modal con un campo de texto de búsqueda enfocado

#### Scenario: Filtrar juegos

- **WHEN** el usuario escribe una consulta y el filtro «Juegos» está activo
- **THEN** se muestran los juegos del catálogo cuyo título contiene la consulta sin distinguir mayúsculas

#### Scenario: Buscar en partidas por título y conversación

- **WHEN** el usuario escribe una consulta y el filtro «Partidas» está activo
- **THEN** se muestran sus partidas cuyo título o el contenido de sus turnos contiene la consulta sin distinguir mayúsculas, cada una con un extracto del primer turno coincidente

#### Scenario: Ver todo

- **WHEN** el filtro «Todo» está activo
- **THEN** los resultados muestran por separado los juegos y las partidas coincidentes

#### Scenario: Abrir un resultado

- **WHEN** el usuario pulsa un resultado de partida
- **THEN** se abre su conversación; si pulsa un resultado de juego, se abre el diálogo «Nueva partida» con ese juego preseleccionado; en ambos casos el modal de búsqueda se cierra

#### Scenario: Sin resultados

- **WHEN** la consulta no arroja coincidencias en el filtro activo
- **THEN** el modal informa de que no hay resultados

#### Scenario: Cerrar la búsqueda

- **WHEN** el usuario pulsa Escape en el campo, «Cerrar» o vuelve a pulsar «Buscar»
- **THEN** el modal se cierra, la consulta se limpia y el panel lateral vuelve a mostrarse con su listado

### Requirement: Biblioteca de juegos

El botón «Biblioteca» SHALL abrir un diálogo que lista el catálogo de juegos del servidor con su título, idioma de juego cuando se conoce e indicador de no admite guardado. El diálogo MUST incluir filtro por título, filtro por idioma, conmutador de orden A–Z/Z–A y avisos de catálogo vacío y de filtro sin coincidencias, MUST permitir ver el detalle de un juego e iniciar la creación de una partida para uno elegido.

#### Scenario: Abrir la biblioteca

- **WHEN** el usuario pulsa «Biblioteca» en el panel lateral
- **THEN** se abre un diálogo que lista los juegos del catálogo con su título, su idioma de juego cuando se conoce y el indicador de no admite guardado cuando aplica

#### Scenario: Filtrar el catálogo

- **WHEN** el usuario escribe texto en el filtro del diálogo
- **THEN** la lista se restringe a los juegos cuyo título contiene ese texto sin distinguir mayúsculas

#### Scenario: Filtrar por idioma

- **WHEN** el usuario elige un idioma en el filtro de idioma del diálogo
- **THEN** la lista se restringe a los juegos con ese idioma de juego conocido; la opción «Todos los idiomas» restablece la lista

#### Scenario: Conmutar el orden

- **WHEN** el usuario pulsa el conmutador de orden del diálogo
- **THEN** la lista se ordena por título en sentido A–Z o Z–A

#### Scenario: Filtro sin coincidencias

- **WHEN** ningún filtro del catálogo arroja coincidencias
- **THEN** el diálogo informa de que no hay juegos que coincidan

#### Scenario: Catálogo vacío

- **WHEN** el servidor no tiene juegos en el catálogo
- **THEN** el diálogo informa de que no hay historias disponibles

#### Scenario: Ver el detalle de un juego

- **WHEN** el usuario pide el detalle de un juego de la biblioteca
- **THEN** se muestran su versión de máquina Z, su release y la descripción del manifiesto cuando exista, junto con su idioma y soporte de guardado

#### Scenario: Jugar un juego del catálogo

- **WHEN** el usuario elige jugar un juego desde el diálogo
- **THEN** se abre el diálogo de «Nueva partida» con ese juego preseleccionado y ninguna partida se crea hasta confirmar allí

#### Scenario: Cerrar sin crear

- **WHEN** el usuario cierra el diálogo de biblioteca sin elegir jugar
- **THEN** el diálogo se cierra y no se crea ninguna partida

#### Scenario: Pantalla estrecha

- **WHEN** la anchura de la ventana es menor que el umbral de pantalla estrecha y el usuario pulsa «Biblioteca»
- **THEN** el panel lateral como superposición se cierra y el diálogo cubre la ventana

### Requirement: Vista de búsqueda de IFDB en la biblioteca

El diálogo de la biblioteca SHALL ofrecer una vista de búsqueda en IFDB, conmutable con la del catálogo local, con un campo de búsqueda por texto. Los resultados MUST mostrar el título, el autor y el sistema de desarrollo de cada juego de IFDB; pulsar un resultado MUST marcar su fila y mostrar su ficha con sus opciones de descarga en un panel fijo abajo del diálogo, homogeneizado con la ficha del catálogo local. Cada fila MUST incluir un enlace a la página del juego en IFDB.

#### Scenario: Conmutar a la vista de IFDB

- **WHEN** el usuario pulsa el control que cambia a la vista de IFDB en el diálogo de la biblioteca
- **THEN** se muestra un campo de búsqueda de IFDB en lugar del listado del catálogo local

#### Scenario: Búsqueda en IFDB con resultados

- **WHEN** el usuario escribe un término de búsqueda en la vista de IFDB
- **THEN** se listan los juegos encontrados con su título, autor y sistema de desarrollo

#### Scenario: Búsqueda en IFDB sin resultados

- **WHEN** la búsqueda en IFDB no arroja coincidencias
- **THEN** la vista informa de que no hay resultados

#### Scenario: Búsqueda fallida en IFDB

- **WHEN** el servidor no puede completar la búsqueda en IFDB
- **THEN** la vista muestra un error explícito y permite volver a buscar

#### Scenario: Ficha abajo al pulsar un resultado

- **WHEN** el usuario pulsa la fila de un resultado de IFDB
- **THEN** la fila queda marcada y su ficha con las opciones de descarga se muestra en el panel fijo abajo del diálogo; volver a pulsar la fila o su «x» la deselecciona

#### Scenario: Enlace al juego en IFDB

- **WHEN** el usuario pasa el ratón por la fila de un resultado, o la mira en un dispositivo sin soporte de hover
- **THEN** a la derecha de la fila se muestra un enlace externo a la página del juego en IFDB que, al pulsarlo, se abre en una pestaña nueva sin seleccionar la fila

### Requirement: Descarga de juegos de IFDB desde la biblioteca

En la ficha de un juego de IFDB, las opciones marcadas como descargables MUST ofrecer una acción de descarga con indicador de progreso, reservada a usuarios con permisos de administración; si la descarga tiene éxito el juego importado MUST aparecer en el listado del catálogo local, y si falla MUST mostrarse un error explícito. Las opciones no descargables MUST mostrarse solo como referencia externa, sin acción de descarga.

#### Scenario: Descargar un juego de IFDB

- **WHEN** un usuario administrador lanza la descarga de una opción descargable desde la ficha del juego
- **THEN** se muestra un indicador de progreso y, al terminar, el juego importado aparece en el listado del catálogo local

#### Scenario: Descarga fallida desde IFDB

- **WHEN** la descarga de una opción de IFDB falla en el servidor
- **THEN** la vista muestra un error explícito y el catálogo local queda sin cambios

#### Scenario: Opción no descargable

- **WHEN** la ficha del juego incluye una opción de descarga no marcada como descargable
- **THEN** se muestra como referencia externa, sin acción de descarga

#### Scenario: Descarga de un no administrador

- **WHEN** un usuario autenticado sin permisos de administración solicita la descarga de un juego de IFDB
- **THEN** el sistema responde 403 y el catálogo local queda sin cambios

#### Scenario: Opciones de descarga para un no administrador

- **WHEN** un usuario sin permisos de administración abre la ficha de un juego de IFDB con opciones descargables
- **THEN** todas las opciones se muestran solo como referencia externa, sin acción de descarga

### Requirement: Datos enriquecidos de IFDB en la lista y la ficha

Las filas de resultados de la búsqueda de IFDB MUST incluir el año y la valoración del juego cuando IFDB los declare. La ficha MUST presentar los metadatos disponibles del juego —descripción como texto plano sin etiquetas HTML, serie, año, género, idioma, etiquetas, valoración con su número de valoraciones y portada— ocultando los no declarados. Las reseñas quedan excluidas: no forman parte del contrato JSON de IFDB.

#### Scenario: Fila con año y valoración

- **WHEN** los resultados de la búsqueda declaran el año de publicación y la valoración de un juego
- **THEN** la fila los muestra junto al título, el autor y el sistema; si un dato no está declarado, la fila no muestra nada en su lugar

#### Scenario: Ficha enriquecida

- **WHEN** el usuario abre la ficha de un juego de IFDB
- **THEN** la ficha muestra la descripción, la serie, el año, el género, el idioma, las etiquetas, la valoración con su número de valoraciones y la portada cuando IFDB los declare, y oculta cada dato no declarado

#### Scenario: Descripción como texto plano

- **WHEN** la descripción declarada por IFDB contiene etiquetas HTML (por ejemplo saltos de línea)
- **THEN** la ficha la muestra como texto plano con sus saltos de párrafo y sin etiquetas visibles

### Requirement: Diálogo de nueva partida

Al pulsar «Nueva partida», la interfaz SHALL mostrar un diálogo modal con la lista de juegos del catálogo (filtro por título y orden A–Z/Z–A) y opciones de configuración siempre visibles en una rejilla de dos columnas en pantallas anchas, y de una columna en pantallas estrechas. Elegir un juego MUST marcarlo en la lista y, si no admite guardado, MUST incluir su aviso. Confirmar MUST estar deshabilitado hasta elegir juego y, al confirmarse, el diálogo MUST cerrarse de inmediato.

#### Scenario: Lista de juegos con búsqueda y orden

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** la lista muestra todos los juegos del catálogo, con un filtro de texto que restringe por título sin distinguir mayúsculas y un conmutador de orden por título (A–Z/Z–A)

#### Scenario: Cada entrada informa de sus datos

- **WHEN** el usuario abre el diálogo de nueva partida
- **THEN** cada entrada muestra además del título la versión y el release de la cabecera Z del juego y, cuando se declara, la descripción del manifiesto; los datos de configuración (idioma, guardado) no se muestran en la lista

#### Scenario: Opciones visibles sin elegir juego

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** las opciones se muestran sin necesidad de elegir juego —idioma de escritura y estilización, idioma del juego (`auto` por defecto), normalización conversacional y streaming— en una rejilla de dos columnas en pantallas anchas y de una columna en pantallas estrechas, y los dos selectores de idioma tienen el mismo ancho

#### Scenario: Elegir juego marca la selección

- **WHEN** el usuario elige un juego de la lista del diálogo
- **THEN** el juego elegido queda marcado en la lista y, si no admite guardado, se muestra su aviso

#### Scenario: Confirmar requiere juego elegido

- **WHEN** el usuario abre el diálogo y no ha elegido ningún juego
- **THEN** el botón confirmar está deshabilitado

#### Scenario: Crear partida con configuración inicial personalizada

- **WHEN** el usuario pulsa «Nueva partida», elige un juego en la lista del diálogo, elige idioma de escritura `es`, activa la estilización, activa la normalización conversacional y activa la salida en streaming, y pulsa confirmar
- **THEN** se crea la partida con el idioma de escritura, la estilización y la normalización elegidos, se guarda la preferencia de streaming para esa partida y se abre la conversación con esos cuatro ajustes aplicados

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

#### Scenario: El filtro y las opciones quedan fuera del scroll

- **WHEN** el usuario abre el diálogo de nueva partida
- **THEN** el filtro de la lista queda fijo en la parte superior y las opciones de configuración en la inferior, ambas fuera del área con scroll de la lista

#### Scenario: La selección se ve al abrir con juego preseleccionado

- **WHEN** el diálogo se abre con un juego preseleccionado desde la biblioteca o la búsqueda
- **THEN** la lista se desplaza hasta el juego elegido para que su marca quede visible

### Requirement: Diseño responsivo

En pantallas estrechas la interfaz SHALL ocultar el panel lateral de partidas por defecto y ofrecer un control de cabecera para mostrarlo como superposición ajustada al viewport, de forma que la conversación ocupe el ancho completo. En pantallas anchas el mismo control SHALL ocultar y mostrar el panel. La entrada de comandos MUST permanecer accesible sin desplazarse por el historial. Ninguna vista ni diálogo SHALL producir desplazamiento horizontal.

#### Scenario: Pantalla estrecha

- **WHEN** la anchura de la ventana es menor que el umbral de pantalla estrecha
- **THEN** el panel lateral se oculta y un control permite abrirlo como superposición

#### Scenario: Entrada accesible

- **WHEN** la conversación tiene muchos turnos
- **THEN** el campo de entrada de comandos sigue visible en la parte inferior de la pantalla

#### Scenario: Panel superpuesto ajustado al viewport

- **WHEN** el usuario abre el panel lateral como superposición en una ventana más estrecha que su anchura habitual
- **THEN** el panel no excede la anchura de la ventana y todo su contenido es alcanzable sin desplazamiento horizontal

#### Scenario: Sin desplazamiento horizontal

- **WHEN** el usuario navega por la vista de lista, una conversación y los diálogos en una pantalla estrecha
- **THEN** la ventana no se desplaza horizontalmente en ninguna de las vistas

#### Scenario: Modal adaptado a la ventana visible

- **WHEN** el usuario abre un diálogo modal en un dispositivo con barras de navegador dinámicas
- **THEN** el panel del diálogo se dimensiona con unidades dinámicas del viewport y su contenido se desplaza dentro del panel sin que este exceda la ventana visible

#### Scenario: Filtros y pestañas se ajustan

- **WHEN** el usuario abre en una pantalla estrecha un diálogo con controles de filtro o una tira de pestañas
- **THEN** los controles se ajustan en varias líneas sin desbordar el panel del diálogo

### Requirement: Introducción recibida en streaming

Cuando el streaming está activado en la partida, la introducción de una partida recién creada SHALL recibirse en streaming: el texto aparece progresivamente como texto provisional y el terminal del stream MUST sustituirlo — el evento final entrega la salida validada o la cruda de fallback del turno 0 y el evento de error lo retira. La conversación MUST mostrar la introducción una sola vez. Con el streaming desactivado, la introducción MUST entregarse completa cuando esté lista.

#### Scenario: Streaming activado

- **WHEN** el usuario crea una partida con el streaming activado y la estilización produce texto
- **THEN** ve el texto de la introducción aparecer progresivamente y, al terminar, el mensaje queda con la salida final

#### Scenario: Streaming desactivado

- **WHEN** el usuario crea una partida con el streaming desactivado
- **THEN** la conversación muestra la introducción completa cuando la preparación termina, sin texto intermedio

#### Scenario: El final sustituye el texto provisional sin duplicar la introducción

- **WHEN** una partida en preparación con streaming activado entrega fragmentos provisionales y llega el evento final del stream
- **THEN** la conversación muestra únicamente la salida del turno 0 (la validada o la cruda de fallback) y el texto provisional no permanece visible junto a ella

#### Scenario: El error retira el texto provisional

- **WHEN** la preparación de una partida con streaming activado falla y el stream entrega el evento de error
- **THEN** el texto provisional se retira y la conversación muestra el error de preparación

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

### Requirement: Carga progresiva del listado de partidas

El listado de partidas SHALL cargarse por páginas: el panel MUST solicitar un número limitado de partidas por defecto y, al desplazarse el usuario cerca del final del listado, MUST solicitar la página siguiente mostrando un indicador de carga asíncrono. El indicador MUST desaparecer al completarse la carga y las peticiones MUST detenerse cuando ya no queden partidas por cargar.

#### Scenario: Primera página

- **WHEN** el usuario abre el panel lateral con más partidas que el tamaño de página
- **THEN** el listado muestra inicialmente solo la primera página

#### Scenario: El scroll carga más partidas

- **WHEN** el usuario se desplaza cerca del final del listado
- **THEN** aparece el indicador «Cargando más...» y las partidas de la página siguiente se añaden al listado

#### Scenario: Fin del listado

- **WHEN** se ha cargado la última página de partidas
- **THEN** no se realiza ninguna petición más y el indicador desaparece

#### Scenario: Fallo al cargar una página

- **WHEN** la petición de la página siguiente falla
- **THEN** se informa con el error genérico y el siguiente scroll vuelve a intentarlo

#### Scenario: Las subsecciones reagrupan lo cargado

- **WHEN** se añaden partidas de una página siguiente al listado
- **THEN** las subsecciones se reagrupan incluyendo las partidas recién cargadas

### Requirement: Exportar y restaurar saves desde el disco

El menú de acciones de cada fila de partida SHALL incluir «Exportar save» y «Restaurar save…» (ausentes en juegos sin soporte de guardado). Exportar MUST descargar el último save de la partida como fichero; restaurar MUST pedir confirmación explícita antes de reemplazar el estado de la partida, MUST rechazar con aviso los ficheros que no sean un save válido de esa historia y, al restaurarse, la partida MUST continuar desde el estado importado.

#### Scenario: Exportar el último save

- **WHEN** el usuario elige «Exportar save» en el menú de una partida con save
- **THEN** se descarga el fichero con los bytes del último save de la partida

#### Scenario: Restaurar con confirmación

- **WHEN** el usuario elige «Restaurar save…», selecciona un fichero válido y confirma
- **THEN** la partida continúa desde el estado del save importado

#### Scenario: Fichero inválido

- **WHEN** el fichero elegido no es un save válido de la historia de la partida
- **THEN** se informa del rechazo y la partida no se modifica

#### Scenario: Cancelar la restauración

- **WHEN** el usuario cancela la confirmación de restauración
- **THEN** no se envía nada y la partida no se modifica

#### Scenario: Juego sin guardado

- **WHEN** el usuario mira el menú de una partida de un juego sin soporte de guardado
- **THEN** las acciones de exportar y restaurar no aparecen

### Requirement: Atajos de teclado

La interfaz SHALL ofrecer atajos: Ctrl/Cmd+K o «/» fuera de campos de texto abren la búsqueda con el foco en su campo; Escape cierra la capa superior abierta (menú, diálogo o búsqueda); con el foco en el listado, las flechas desplazan el foco entre filas visibles y Enter abre la enfocada. Los atajos MUST ignorarse mientras se escribe en un campo de texto, salvo Escape. Cada capa gestiona su propio Escape; los diálogos (`ModalShell`) cancelan con Escape como con su botón de cancelación.

#### Scenario: Abrir la búsqueda con el teclado

- **WHEN** el usuario pulsa Ctrl/Cmd+K o «/» sin estar escribiendo en un campo de texto
- **THEN** se abre la búsqueda y el foco queda en su campo

#### Scenario: El texto no dispara atajos

- **WHEN** el usuario escribe las teclas de un atajo dentro del campo de entrada de la conversación
- **THEN** el texto se introduce en el campo y ningún atajo se activa

#### Scenario: Escape cierra la capa superior

- **WHEN** el usuario pulsa Escape con un menú abierto
- **THEN** el menú se cierra y el resto de capas no cambian; si no hay menú, Escape cierra el diálogo abierto, y si no hay ninguno, cierra el campo de búsqueda

#### Scenario: Escape por capas con estado visible

- **WHEN** se pulsa Escape con el menú de una fila abierto
- **THEN** solo se cierra el menú: el listener global conoce el estado del menú y no cierra otras capas

#### Scenario: Recorrer el listado con las flechas

- **WHEN** el usuario pulsa la flecha abajo (o arriba) con una fila del listado enfocada
- **THEN** el foco se desplaza a la fila visible siguiente (o anterior) del listado

#### Scenario: Abrir la fila enfocada

- **WHEN** el usuario pulsa Enter con una fila del listado enfocada
- **THEN** se abre la conversación de esa partida

### Requirement: Acciones visibles en dispositivos sin hover

Los controles de acción que la interfaz revela al pasar el ratón sobre su fila —fijado y menú de las partidas en el panel lateral, icono de edición de una entrada de la conversación y acción de jugar en la biblioteca— SHALL permanecer visibles en dispositivos sin soporte de hover.

#### Scenario: Controles de fila utilizables en táctil

- **WHEN** el usuario maneja la interfaz en un smartphone o tablet sin soporte de hover
- **THEN** los controles de acción de sus filas se ven y son pulsables sin necesidad de pasar el ratón

### Requirement: Listados de juegos adaptables

Los listados de juegos que comparten geometría —biblioteca y diálogo «Nueva partida»— SHALL reducir sus columnas en pantallas estrechas y conservar todas en pantallas anchas; la cabecera MUST seguir la misma geometría que las filas y ocultar columnas no MUST privar al usuario de esos datos.

#### Scenario: Lista condensada en pantallas estrechas

- **WHEN** el usuario abre la biblioteca o el diálogo «Nueva partida» en una pantalla estrecha
- **THEN** cada fila muestra el juego y su acción (o marca de selección) sin la versión ni la descripción, y la cabecera de columnas muestra las mismas columnas

#### Scenario: Lista completa en pantallas anchas

- **WHEN** el usuario abre la biblioteca o el diálogo «Nueva partida» en una pantalla ancha
- **THEN** cada fila muestra todas sus columnas: juego, versión, descripción y la columna final de acción o marca de selección

#### Scenario: El detalle conserva los datos ocultos

- **WHEN** el usuario pide el detalle de un juego de la biblioteca en una pantalla estrecha
- **THEN** el detalle muestra su versión, su release y la descripción del manifiesto cuando exista, aunque la lista oculte esas columnas

### Requirement: Comando enviado visible al pasar el ratón

Cuando el comando enviado a dfrotz en un turno difiera de la entrada registrada de ese turno, la interfaz SHALL mostrarlo bajo el mensaje del jugador, junto al control de edición. MUST ser visible al pasar el ratón y, en dispositivos sin soporte de hover, MUST estar siempre visible. Los turnos en los que ambos coinciden MUST NO mostrar comando alguno.

#### Scenario: Comando de un turno normalizado

- **WHEN** el jugador escribió «mira el poster y luego elmacetero», el turno se envió normalizado como `examinar poster` y el jugador pasa el ratón por ese turno
- **THEN** se muestra `examinar poster` bajo el mensaje, junto al control de edición

#### Scenario: Turno que no reescribe la entrada

- **WHEN** el comando de un turno coincide con su entrada registrada —comando directo, elección de una alternativa de desambiguación o entrada en el idioma del juego sin normalizar—
- **THEN** no se muestra ningún comando adicional

#### Scenario: Comando visible sin hover

- **WHEN** el usuario abre en un dispositivo sin soporte de hover una conversación con un turno cuyo comando difiere de su entrada
- **THEN** el comando se ve sin necesidad de pasar el ratón

### Requirement: Conmutador de normalización conversacional por partida

La interfaz SHALL permitir activar y desactivar la normalización conversacional por partida desde la conversación, con el mismo patrón que la estilización. El estado MUST conservarse a nivel de partida al cambiar entre partidas o recargar la aplicación.

#### Scenario: Conmutador en la conversación

- **WHEN** el usuario desactiva la normalización conversacional en una partida
- **THEN** las entradas siguientes de esa partida no se normalizan con el LLM aunque parezcan conversacionales

#### Scenario: Persistencia por partida

- **WHEN** el usuario desactiva la normalización en la partida A, la deja activada en la partida B y alterna entre ambas partidas o recarga la página
- **THEN** la partida A conserva la normalización desactivada y la partida B la conserva activada

### Requirement: Partidas de juegos deshabilitados en solo lectura

Las partidas de un juego deshabilitado SHALL mostrarse en el panel lateral con un icono que lo indique y el título atenuado; al abrirlas, la cabecera de la conversación SHALL avisar de que el juego está deshabilitado y la conversación en solo lectura. La entrada de comandos MUST deshabilitarse y MUST no ofrecerse editar turno, reiniciar ni restaurar guardado; la exportación de saves MUST permanecer disponible cuando el juego lo admita.

#### Scenario: Fila con icono y título atenuado

- **WHEN** el panel lateral lista una partida cuyo juego está deshabilitado
- **THEN** su fila muestra en su lugar un icono de juego deshabilitado, en sustitución del icono del mando, y el título con texto atenuado

#### Scenario: Aviso en la cabecera de la conversación

- **WHEN** el usuario abre una partida de un juego deshabilitado
- **THEN** la cabecera de la conversación muestra un aviso de que el juego está deshabilitado y la conversación está en solo lectura

#### Scenario: Entrada de comandos deshabilitada

- **WHEN** la conversación abierta es de solo lectura
- **THEN** el campo de entrada de comandos aparece deshabilitado y no se puede enviar ninguna entrada

#### Scenario: Acciones de mutación no ofrecidas

- **WHEN** la conversación abierta es de solo lectura
- **THEN** no se ofrecen editar turno, reiniciar ni restaurar guardado

#### Scenario: Exportación de saves disponible

- **WHEN** una partida de solo lectura pertenece a un juego que admite guardado
- **THEN** su fila conserva la acción de exportación de saves

#### Scenario: Gestión de la partida conservada

- **WHEN** el usuario mira una partida de solo lectura en el panel lateral
- **THEN** su fila conserva las acciones de cambiar título y eliminar la partida
