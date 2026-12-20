# Spec Delta

## MODIFIED Requirements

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

### Requirement: Diálogo de nueva partida

Al pulsar «Nueva partida», la interfaz SHALL mostrar un diálogo modal con la lista de juegos del catálogo (filtro por título y orden A–Z/Z–A) y opciones de configuración siempre visibles en una rejilla de dos columnas y dos filas en pantallas anchas, y de una columna en pantallas estrechas. Elegir un juego MUST marcarlo en la lista y, si no admite guardado, MUST incluir su aviso. Confirmar MUST estar deshabilitado hasta elegir juego y, al confirmarse, el diálogo MUST cerrarse de inmediato.

#### Scenario: Lista de juegos con búsqueda y orden

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** la lista muestra todos los juegos del catálogo, con un filtro de texto que restringe por título sin distinguir mayúsculas y un conmutador de orden por título (A–Z/Z–A)

#### Scenario: Cada entrada informa de sus datos

- **WHEN** el usuario abre el diálogo de nueva partida
- **THEN** cada entrada muestra además del título la versión y el release de la cabecera Z del juego y, cuando se declara, la descripción del manifiesto; los datos de configuración (idioma, guardado) no se muestran en la lista

#### Scenario: Opciones visibles sin elegir juego

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** las opciones se muestran sin necesidad de elegir juego —idioma de escritura y estilización, idioma del juego (`auto` por defecto) y streaming— en una rejilla de dos columnas y dos filas en pantallas anchas y de una columna en pantallas estrechas, y los dos selectores de idioma tienen el mismo ancho

#### Scenario: Elegir juego marca la selección

- **WHEN** el usuario elige un juego de la lista del diálogo
- **THEN** el juego elegido queda marcado en la lista y, si no admite guardado, se muestra su aviso

#### Scenario: Confirmar requiere juego elegido

- **WHEN** el usuario abre el diálogo y no ha elegido ningún juego
- **THEN** el botón confirmar está deshabilitado

#### Scenario: Crear partida con configuración inicial personalizada

- **WHEN** el usuario pulsa «Nueva partida», elige un juego en la lista del diálogo, elige idioma de escritura `es`, activa la estilización y activa la salida en streaming, y pulsa confirmar
- **THEN** se crea la partida con el idioma de escritura y la estilización elegidos, se guarda la preferencia de streaming para esa partida y se abre la conversación con esos tres ajustes aplicados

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

## ADDED Requirements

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
