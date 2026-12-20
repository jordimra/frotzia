# Spec Delta

## ADDED Requirements

### Requirement: Vista de búsqueda de IFDB en la biblioteca

El diálogo de la biblioteca SHALL ofrecer una vista de búsqueda en IFDB, conmutable con la del catálogo local, con un campo de búsqueda por texto. Los resultados MUST mostrar el título, el autor y el sistema de desarrollo de cada juego de IFDB, y elegir un resultado MUST mostrar su ficha con sus opciones de descarga.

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

### Requirement: Descarga de juegos de IFDB desde la biblioteca

En la ficha de un juego de IFDB, las opciones marcadas como descargables MUST ofrecer una acción de descarga con indicador de progreso; si la descarga tiene éxito el juego importado MUST aparecer en el listado del catálogo local, y si falla MUST mostrarse un error explícito. Las opciones no descargables MUST mostrarse solo como referencia externa, sin acción de descarga.

#### Scenario: Descargar un juego de IFDB

- **WHEN** el usuario lanza la descarga de una opción descargable desde la ficha del juego
- **THEN** se muestra un indicador de progreso y, al terminar, el juego importado aparece en el listado del catálogo local

#### Scenario: Descarga fallida desde IFDB

- **WHEN** la descarga de una opción de IFDB falla en el servidor
- **THEN** la vista muestra un error explícito y el catálogo local queda sin cambios

#### Scenario: Opción no descargable

- **WHEN** la ficha del juego incluye una opción de descarga no marcada como descargable
- **THEN** se muestra como referencia externa, sin acción de descarga
