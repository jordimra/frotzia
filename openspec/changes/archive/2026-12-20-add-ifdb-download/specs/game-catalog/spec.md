# Spec Delta

## ADDED Requirements

### Requirement: Incorporación de juegos importados en tiempo de ejecución

Cuando en el directorio de historias aparezca en tiempo de ejecución un fichero de historia válido con cabecera Z-machine, el sistema SHALL incorporarlo al catálogo vivo sin requerir reiniciar el servidor, con el título y el identificador asignados en el momento de la importación. El juego importado MUST arrancar con `gameLanguage` pendiente para que su idioma se confirme al jugarse.

#### Scenario: Juego importado sin reinicio

- **WHEN** se importa un juego válido al directorio de historias con el servidor en marcha
- **THEN** el listado del catálogo incluye el juego sin necesidad de reiniciar el servidor

#### Scenario: Título de la importación

- **WHEN** un juego se importa con un título propio
- **THEN** el catálogo muestra ese título para el juego

#### Scenario: Conservación tras reinicio

- **WHEN** el servidor se reinicia después de importar un juego
- **THEN** el juego sigue en el catálogo con su título de la importación y con `gameLanguage` pendiente
