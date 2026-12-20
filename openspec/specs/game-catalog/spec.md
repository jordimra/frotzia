# game-catalog Specification

## Purpose

Mantiene el catálogo de historias Z-machine disponibles en el servidor, resuelve cada historia solo desde una ruta fija del servidor y gestiona el idioma del parser de cada juego (`gameLanguage`), su detección automática y su corrección manual.

## Requirements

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

### Requirement: Validación de ficheros de historia

El sistema SHALL aceptar en el catálogo solo ficheros que existan y tengan una cabecera Z-machine válida (versión 1 a 8). Para cada juego aceptado MUST registrar la versión, el release, el serial y el checksum de la cabecera, que identifican la historia.

#### Scenario: Fichero válido

- **WHEN** el catálogo carga un fichero `.z5` con cabecera válida
- **THEN** el juego queda disponible con su release, serial y checksum registrados

#### Scenario: Fichero inválido o ausente

- **WHEN** una entrada apunta a un fichero inexistente o sin cabecera Z-machine válida
- **THEN** el juego no aparece como disponible y el error queda registrado en el log del servidor

### Requirement: Listado del catálogo

El sistema SHALL permitir a los usuarios autenticados listar los juegos disponibles en su carpeta de juegos efectiva, con su id, título, `gameLanguage` y estado de confirmación. El listado MUST reflejar la subcarpeta vigente del usuario y MUST NOT exponer rutas del sistema de ficheros.

#### Scenario: Listar juegos

- **WHEN** un usuario autenticado solicita el catálogo
- **THEN** recibe los juegos disponibles sin ninguna ruta de fichero en la respuesta

#### Scenario: Listado según la carpeta efectiva

- **WHEN** un usuario cambia su carpeta de juegos en los ajustes y vuelve a solicitar el catálogo
- **THEN** recibe los juegos de la nueva subcarpeta, sin los de la anterior y sin los de la raíz

### Requirement: Registro de gameLanguage

El sistema SHALL almacenar por juego un `gameLanguage` con `code` (ISO 639-1), `confidence` (0 a 1) y `source` (`auto` o `manual`), junto con un estado de confirmación (`confirmed` o `pending`). Un juego sin idioma determinado MUST tener estado `pending` y `code` nulo.

#### Scenario: Juego nuevo en el catálogo

- **WHEN** se añade un juego que nunca se ha jugado
- **THEN** su `gameLanguage` tiene `code` nulo y estado `pending`

### Requirement: Detección automática de gameLanguage

El sistema SHALL detectar `gameLanguage` a partir de la salida cruda del juego (introducción y primeros turnos) cuando acumule texto suficiente según un umbral configurable. MUST guardar el resultado con `source: auto` y marcarlo `confirmed` solo si la confianza alcanza el umbral configurado (0,8 por defecto). Los umbrales efectivos son los del usuario cuyo turno produce la salida: valores por defecto del despliegue, sobrescritos en sus ajustes runtime.

#### Scenario: Detección con confianza alta

- **WHEN** en la primera partida de un juego la salida acumulada supera el umbral de texto y la detección devuelve `es` con confianza 0,95
- **THEN** el juego queda con `code: es`, `source: auto` y estado `confirmed`

#### Scenario: Detección con confianza baja

- **WHEN** la detección devuelve un idioma con confianza inferior al umbral
- **THEN** el juego guarda el idioma detectado como provisional con estado `pending`

#### Scenario: Texto insuficiente

- **WHEN** la salida acumulada no alcanza el umbral de texto
- **THEN** el sistema no modifica `gameLanguage` y sigue acumulando salida en turnos posteriores

#### Scenario: Texto mínimo elevado por el usuario

- **WHEN** un usuario sube el texto mínimo de detección y su salida acumulada supera el umbral predeterminado pero no el suyo
- **THEN** el sistema no evalúa la detección sobre esa salida y sigue acumulando texto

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

### Requirement: Descubrimiento de historias en el directorio

El sistema SHALL formar el catálogo descubriendo los ficheros `.z1` a `.z8` situados directamente en una carpeta de juegos, sin subdirectorios: la raíz al arrancar y la subcarpeta del usuario al cargar su catálogo. Un manifiesto opcional `catalog.json` en esa carpeta puede fijar el `gameId`, el título y las entradas de introducción (`introInputs`). Sin manifiesto, el `gameId` se deriva del nombre del fichero, el título es ese nombre sin extensión y no hay entradas de introducción.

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

### Requirement: Conservación del estado del juego entre arranques

Al recargar el catálogo en un nuevo arranque, el sistema MUST NOT sobrescribir un `gameLanguage` con origen `manual` ni un `saveVerb` corregido manualmente. Un juego que aparece por primera vez MUST quedar con `gameLanguage` pendiente para que se detecte al jugarse.

#### Scenario: Corrección manual conservada

- **WHEN** un administrador fija `gameLanguage` `es` en un juego y el servidor se reinicia
- **THEN** el juego conserva `es` con origen `manual`

#### Scenario: Juego nuevo tras reinicio

- **WHEN** se añade un fichero al directorio de historias y el servidor se reinicia
- **THEN** el juego aparece en el catálogo con `gameLanguage` pendiente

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

### Requirement: Declaración de juegos sin guardado

El sistema SHALL aceptar en `catalog.json` la clave opcional `saves` por historia. Un juego con `saves: false` MUST poder jugarse sin guardado; el valor por defecto es `true`.

#### Scenario: Juego sin guardado declarado

- **WHEN** `catalog.json` asigna a `Aisle.z5` `saves: false`
- **THEN** el catálogo ofrece el juego marcado como sin guardado

#### Scenario: Valor de guardado inválido

- **WHEN** `catalog.json` asigna a una historia un `saves` que no es booleano
- **THEN** esa historia no entra en el catálogo y el motivo queda registrado en el log
