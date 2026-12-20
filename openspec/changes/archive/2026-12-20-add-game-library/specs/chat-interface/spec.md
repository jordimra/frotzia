# Spec Delta

## MODIFIED Requirements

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

- **WHEN** el usuario mira la sección superior del panel lateral y el listado de partidas
- **THEN** junto al control del panel aparece el botón «Buscar» (icono de lupa), activo
- **AND** justo debajo de «Nueva partida» aparece el botón «Biblioteca» con el mismo aspecto, ahora activo

#### Scenario: Crear partida desde el panel

- **WHEN** el usuario pulsa «Nueva partida» en el panel lateral, elige un juego en el diálogo de configuración inicial y pulsa confirmar
- **THEN** se crea la partida con los ajustes seleccionados, se abre su conversación y aparece en el panel como la más reciente

## ADDED Requirements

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
