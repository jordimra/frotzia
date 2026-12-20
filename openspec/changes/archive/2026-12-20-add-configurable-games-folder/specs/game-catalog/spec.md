# game-catalog Spec Delta

## MODIFIED Requirements

### Requirement: Historias resueltas desde una ruta fija del servidor

El sistema SHALL resolver el fichero de cada juego exclusivamente a partir de su entrada en el catálogo, relativa a la carpeta de juegos efectiva de quien solicita la operación: la subcarpeta que el usuario haya señalado en sus ajustes dentro del directorio de historias configurado en el servidor o, sin override, ese directorio. El sistema MUST NOT aceptar rutas de fichero procedentes del cliente y MUST rechazar cualquier entrada cuya ruta real quede fuera de esa carpeta.

#### Scenario: El cliente envía una ruta

- **WHEN** una petición para crear una partida incluye un campo con una ruta de fichero además del `gameId`
- **THEN** el sistema ignora la ruta y resuelve el fichero solo a partir del `gameId`

#### Scenario: Entrada que escapa del directorio

- **WHEN** una entrada del catálogo apunta, mediante `..` o un enlace simbólico, a un fichero fuera del directorio de historias
- **THEN** el sistema excluye la entrada y no lanza ningún proceso con ese fichero

#### Scenario: gameId desconocido

- **WHEN** se solicita una partida con un `gameId` que no existe en el catálogo
- **THEN** el sistema responde 404

#### Scenario: Resolución en la subcarpeta del usuario

- **WHEN** un usuario con la carpeta efectiva `clasics` crea una partida de un juego que solo existe en la subcarpeta
- **THEN** el sistema lanza el intérprete con el fichero resuelto dentro de `clasics`

### Requirement: Listado del catálogo

El sistema SHALL permitir a los usuarios autenticados listar los juegos disponibles en su carpeta de juegos efectiva, con su id, título, `gameLanguage` y estado de confirmación. El listado MUST reflejar la subcarpeta vigente del usuario y MUST NOT exponer rutas del sistema de ficheros.

#### Scenario: Listar juegos

- **WHEN** un usuario autenticado solicita el catálogo
- **THEN** recibe los juegos disponibles sin ninguna ruta de fichero en la respuesta

#### Scenario: Listado según la carpeta efectiva

- **WHEN** un usuario cambia su carpeta de juegos en los ajustes y vuelve a solicitar el catálogo
- **THEN** recibe los juegos de la nueva subcarpeta, sin los de la anterior y sin los de la raíz

### Requirement: Descubrimiento de historias en el directorio

El sistema SHALL formar el catálogo discoveriendo los ficheros `.z1` a `.z8` situados directamente en una carpeta de juegos, sin subdirectorios: la raíz al arrancar y la subcarpeta del usuario al cargar su catálogo. Un manifiesto opcional `catalog.json` en esa carpeta puede fijar el `gameId`, el título y las entradas de introducción (`introInputs`). Sin manifiesto, el `gameId` se deriva del nombre del fichero, el título es ese nombre sin extensión y no hay entradas de introducción.

#### Scenario: Directorio con varias historias

- **WHEN** el directorio de historias contiene `Advent.z5`, `Aisle.z5` y `PuebloFantasma.z5` con cabeceras válidas
- **THEN** el catálogo ofrece tres juegos con `gameId` `advent`, `aisle` y `pueblofantasma`

#### Scenario: Ficheros que no son historias

- **WHEN** el directorio contiene además `manifest.json` y `notas.txt`
- **THEN** esos ficheros no aparecen en el catálogo

#### Scenario: Título desde el manifiesto

- **WHEN** `catalog.json` asigna a `Aisle.z5` el título `Aisle`
- **THEN** el catálogo muestra ese título para el juego

#### Scenario: gameId duplicado

- **WHEN** dos ficheros producen el mismo `gameId`
- **THEN** ninguno de los dos entra en el catálogo y el conflicto queda registrado en el log

#### Scenario: Entradas de introducción declaradas

- **WHEN** `catalog.json` asigna a `PuebloFantasma.z5` `introInputs` con el valor `["j"]`
- **THEN** el catálogo conserva esa lista para el juego y la creación de partida la usa como se describe en `game-runtime`

#### Scenario: Entradas de introducción inválidas

- **WHEN** `catalog.json` asigna a un juego `introInputs` con una línea que contiene un salto de línea
- **THEN** ese juego no entra en el catálogo y el motivo queda registrado en el log

#### Scenario: Manifiesto ilegible

- **WHEN** `catalog.json` existe pero el proceso no puede leerlo, por ejemplo por permisos restrictivos
- **THEN** el catálogo se forma con los valores por defecto y el motivo queda registrado en el log

#### Scenario: Descubrimiento en una subcarpeta

- **WHEN** un usuario carga el catálogo de la subcarpeta `clasics`, que contiene `Zork.z5` y un directorio `copies/` con más historias
- **THEN** solo `Zork.z5` entra en su catálogo y las historias de `copies/` quedan fuera

## ADDED Requirements

### Requirement: Registro de juegos de subcarpetas en el almacén

El sistema SHALL registrar en la base de datos los juegos descubiertos en cada carpeta con un identificador namespaceado `<subcarpeta>/<gameId>`, y los de la raíz conservan su `gameId` pelado. La sincronización de los juegos de una subcarpeta MUST ejecutarse al cargarse su catálogo, con las mismas reglas que la raíz: nunca sobrescribir un `gameLanguage` manual ni un `saveVerb` corregido, y registrar todo juego nuevo con `gameLanguage` pendiente.

#### Scenario: Juego de subcarpeta registrado

- **WHEN** un usuario carga por primera vez el catálogo de `clasics`, que contiene `Zork.z5`
- **THEN** el juego queda registrado con identificador `clasics/zork` y `gameLanguage` pendiente

#### Scenario: Dos subcarpetas con el mismo nombre de fichero

- **WHEN** las subcarpetas `a` y `b` contienen sendos ficheros `Zork.z5` de juegos distintos
- **THEN** ambos juegos están disponibles, cada uno con su propio registro y sin compartir estado

#### Scenario: Corrección manual conservada en subcarpeta

- **WHEN** un administrador fija `gameLanguage` manual en un juego de subcarpeta y ese catálogo se vuelve a cargar
- **THEN** el registro conserva el valor manual
