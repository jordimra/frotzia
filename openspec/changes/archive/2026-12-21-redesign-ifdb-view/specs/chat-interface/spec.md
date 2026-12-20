# Spec Delta

## MODIFIED Requirements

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
