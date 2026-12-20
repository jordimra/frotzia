# chat-interface Spec Delta

## ADDED Requirements

### Requirement: Selector de catálogo de juegos largo

Cuando el catálogo del usuario tenga más de diez juegos, el selector del panel lateral SHALL mostrar los primeros diez y una opción «Más juegos...»; elegirla MUST abrir el diálogo de la lista completa en lugar de crear la partida. Con diez juegos o menos MUST comportarse como un selector normal, sin la opción adicional.

#### Scenario: Catálogo largo colapsado

- **WHEN** el catálogo del usuario contiene once juegos
- **THEN** el selector muestra diez juegos y la opción «Más juegos...»

#### Scenario: Catálogo corto sin opción

- **WHEN** el catálogo del usuario contiene diez juegos o menos
- **THEN** el selector los muestra todos y no ofrece «Más juegos...»

#### Scenario: Abrir la lista completa

- **WHEN** el usuario pulsa «Más juegos...»
- **THEN** se abre el diálogo con la lista completa y el selector conserva el juego elegido

### Requirement: Diálogo de la lista completa de juegos

El diálogo «Más juegos» SHALL mostrar todos los juegos del catálogo con un orden por título (A–Z y Z–A) conmutable y un filtro de texto que restringe la lista por el título. Elegir un juego MUST seleccionarlo en el selector del panel y cerrar el diálogo; cancelar MUST no cambiar la selección.

#### Scenario: Ordenar por título

- **WHEN** el usuario conmuta el orden en el diálogo
- **THEN** la lista se reordena por título en el sentido elegido, con el filtro aplicado

#### Scenario: Filtrar por texto

- **WHEN** el usuario escribe un fragmento del título en el filtro
- **THEN** la lista muestra solo los juegos cuyo título contiene ese fragmento, sin distinguir mayúsculas

#### Scenario: Elegir juego desde el diálogo

- **WHEN** el usuario pulsa un juego de la lista del diálogo
- **THEN** el diálogo se cierra y el selector del panel queda con ese juego

### Requirement: Conversación de partida sin juego disponible

La conversación SHALL marcar de forma permanente las partidas cuyo juego ya no está disponible, con un aviso identificable y la entrada de texto deshabilitada, y MUST seguir permitiendo leer todo el historial y borrar la partida. El panel lateral MUST distinguir esa causa de la de partida finalizada, con la marca y el nombre accesible correspondientes. Un rechazo del servidor con `game_unavailable` MUST mostrarse con un mensaje propio, sin borrar lo escrito.

#### Scenario: Entrada deshabilitada

- **WHEN** el usuario abre una partida cuyo juego no está disponible
- **THEN** la conversación muestra el aviso de juego no disponible y la entrada y su botón quedan deshabilitados

#### Scenario: Marca distinta en el panel

- **WHEN** el listado incluye una partida con el juego no disponible
- **THEN** su fila muestra la marca con el nombre accesible de juego no disponible, distinta de la de partida finalizada

#### Scenario: Rechazo al enviar

- **WHEN** el usuario envía un comando a una partida sin juego disponible y el servidor responde 409 `game_unavailable`
- **THEN** se muestra el mensaje propio del rechazo y el texto escrito se conserva

## MODIFIED Requirements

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

#### Scenario: Campo de carpeta de juegos

- **WHEN** el usuario abre el diálogo con una subcarpeta guardada
- **THEN** el campo muestra esa subcarpeta y, sin override, se muestra vacío indicando que se usa la carpeta entera
