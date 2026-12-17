# Spec Delta

## Purpose

Mantiene el catálogo de historias Z-machine disponibles en el servidor, resuelve cada historia solo desde una ruta fija del servidor y gestiona el idioma del parser de cada juego (`gameLanguage`), su detección automática y su corrección manual.

## ADDED Requirements

### Requirement: Historias resueltas desde una ruta fija del servidor

El sistema SHALL resolver el fichero de cada juego exclusivamente a partir de su entrada en el catálogo, relativa a un directorio de historias configurado en el servidor. El sistema MUST NOT aceptar rutas de fichero procedentes del cliente y MUST rechazar cualquier entrada cuya ruta real quede fuera de ese directorio.

#### Scenario: El cliente envía una ruta

- **WHEN** una petición para crear una partida incluye un campo con una ruta de fichero además del `gameId`
- **THEN** el sistema ignora la ruta y resuelve el fichero solo a partir del `gameId`

#### Scenario: Entrada que escapa del directorio

- **WHEN** una entrada del catálogo apunta, mediante `..` o un enlace simbólico, a un fichero fuera del directorio de historias
- **THEN** el sistema excluye la entrada y no lanza ningún proceso con ese fichero

#### Scenario: gameId desconocido

- **WHEN** se solicita una partida con un `gameId` que no existe en el catálogo
- **THEN** el sistema responde 404

### Requirement: Validación de ficheros de historia

El sistema SHALL aceptar en el catálogo solo ficheros que existan y tengan una cabecera Z-machine válida (versión 1 a 8). Para cada juego aceptado MUST registrar la versión, el release, el serial y el checksum de la cabecera, que identifican la historia.

#### Scenario: Fichero válido

- **WHEN** el catálogo carga un fichero `.z5` con cabecera válida
- **THEN** el juego queda disponible con su release, serial y checksum registrados

#### Scenario: Fichero inválido o ausente

- **WHEN** una entrada apunta a un fichero inexistente o sin cabecera Z-machine válida
- **THEN** el juego no aparece como disponible y el error queda registrado en el log del servidor

### Requirement: Listado del catálogo

El sistema SHALL permitir a los usuarios autenticados listar los juegos disponibles con su id, título, `gameLanguage` y estado de confirmación. El listado MUST NOT exponer rutas del sistema de ficheros.

#### Scenario: Listar juegos

- **WHEN** un usuario autenticado solicita el catálogo
- **THEN** recibe los juegos disponibles sin ninguna ruta de fichero en la respuesta

### Requirement: Registro de gameLanguage

El sistema SHALL almacenar por juego un `gameLanguage` con `code` (ISO 639-1), `confidence` (0 a 1) y `source` (`auto` o `manual`), junto con un estado de confirmación (`confirmed` o `pending`). Un juego sin idioma determinado MUST tener estado `pending` y `code` nulo.

#### Scenario: Juego nuevo en el catálogo

- **WHEN** se añade un juego que nunca se ha jugado
- **THEN** su `gameLanguage` tiene `code` nulo y estado `pending`

### Requirement: Detección automática de gameLanguage

El sistema SHALL detectar `gameLanguage` a partir de la salida cruda del juego (introducción y primeros turnos) cuando acumule texto suficiente según un umbral configurable. MUST guardar el resultado con `source: auto` y marcarlo `confirmed` solo si la confianza alcanza el umbral configurado (0,8 por defecto).

#### Scenario: Detección con confianza alta

- **WHEN** en la primera partida de un juego la salida acumulada supera el umbral de texto y la detección devuelve `es` con confianza 0,95
- **THEN** el juego queda con `code: es`, `source: auto` y estado `confirmed`

#### Scenario: Detección con confianza baja

- **WHEN** la detección devuelve un idioma con confianza inferior al umbral
- **THEN** el juego guarda el idioma detectado como provisional con estado `pending`

#### Scenario: Texto insuficiente

- **WHEN** la salida acumulada no alcanza el umbral de texto
- **THEN** el sistema no modifica `gameLanguage` y sigue acumulando salida en turnos posteriores

### Requirement: Reevaluación de juegos pendientes

Mientras un juego esté en estado `pending` con `source: auto`, el sistema SHALL reevaluar la detección con la salida de turnos y partidas posteriores y MUST actualizar el resultado cuando mejore la confianza.

#### Scenario: Confirmación tras más salida

- **WHEN** un juego `pending` acumula más salida y la nueva detección supera el umbral
- **THEN** el juego pasa a estado `confirmed` con el nuevo código y confianza

### Requirement: Corrección manual de gameLanguage

El sistema SHALL ofrecer un endpoint de administración para fijar el `gameLanguage` de un juego. El valor manual MUST quedar con `source: manual`, `confidence: 1` y estado `confirmed`, y la detección automática MUST NOT sobrescribirlo.

#### Scenario: Corrección por un administrador

- **WHEN** un administrador fija `gameLanguage` a `it` para un juego
- **THEN** el juego queda con `code: it`, `source: manual`, `confidence: 1` y estado `confirmed`

#### Scenario: Detección posterior a una corrección manual

- **WHEN** se juega una partida de un juego con `source: manual`
- **THEN** el sistema no modifica su `gameLanguage`

#### Scenario: Código inválido

- **WHEN** un administrador envía un código que no es ISO 639-1 soportado
- **THEN** el sistema responde 400 y conserva el valor anterior
