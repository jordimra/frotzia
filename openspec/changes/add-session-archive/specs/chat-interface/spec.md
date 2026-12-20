# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
