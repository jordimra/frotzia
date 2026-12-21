# Spec Delta

## MODIFIED Requirements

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
