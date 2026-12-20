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
- **AND** justo debajo de «Nueva partida» aparece el botón «Biblioteca» con el mismo aspecto, aún deshabilitado

#### Scenario: Crear partida desde el panel

- **WHEN** el usuario pulsa «Nueva partida» en el panel lateral, elige un juego en el diálogo de configuración inicial y pulsa confirmar
- **THEN** se crea la partida con los ajustes seleccionados, se abre su conversación y aparece en el panel como la más reciente

## ADDED Requirements

### Requirement: Búsqueda global en el panel lateral

Al pulsar «Buscar», la interfaz SHALL mostrar un campo de búsqueda en el panel lateral. Con una consulta activa, los resultados MUST presentarse con filtros «Todo», «Juegos» y «Partidas»: «Juegos» filtra el catálogo por título; «Partidas» devuelve las partidas del usuario cuyo título vigente o el contenido de sus turnos contiene la consulta, con un extracto del primer turno coincidente. Pulsar un resultado MUST abrir la conversación de la partida o el diálogo «Nueva partida» según su tipo.

#### Scenario: Activar la búsqueda

- **WHEN** el usuario pulsa «Buscar»
- **THEN** el panel muestra un campo de texto de búsqueda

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
- **THEN** se abre su conversación; si pulsa un resultado de juego, se abre el diálogo «Nueva partida»

#### Scenario: Sin resultados

- **WHEN** la consulta no arroja coincidencias en el filtro activo
- **THEN** el panel informa de que no hay resultados

#### Scenario: Cerrar la búsqueda

- **WHEN** el usuario pulsa Escape en el campo o vuelve a pulsar «Buscar»
- **THEN** el campo se cierra, se limpia y el panel vuelve al listado de partidas
