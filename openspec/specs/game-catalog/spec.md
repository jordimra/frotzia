# game-catalog Specification

## Purpose

Mantiene el catálogo de historias Z-machine disponibles en el servidor, resuelve cada historia solo desde una ruta fija del servidor y gestiona el idioma del parser de cada juego (`gameLanguage`), su detección automática y su corrección manual.

## Requirements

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

El sistema SHALL permitir a los usuarios autenticados listar los juegos disponibles con su id, título, si admiten guardado (`savesSupported`), la versión y el release de la cabecera Z-machine, la descripción del manifiesto cuando se declara, las entradas de introducción (`introInputs`) cuando se declaran, el `gameLanguage` (código ISO 639-1, o `null` si el idioma no se conoce) y su estado de confirmación (`"confirmed"` o `"pending"`). El listado MUST NOT exponer rutas del sistema de ficheros.

#### Scenario: Listar juegos

- **WHEN** un usuario autenticado solicita el catálogo
- **THEN** recibe los juegos disponibles con su id, título, `savesSupported`, versión y release de la cabecera Z, `gameLanguage` y estado de confirmación, sin ninguna ruta de fichero en la respuesta

#### Scenario: Descripción del manifiesto en el listado

- **WHEN** el catálogo incluye un juego con descripción declarada en el manifiesto y otro sin ella
- **THEN** el listado expone la descripción solo en el juego que la declara; los demás no incluyen la clave

#### Scenario: Entradas de introducción en el listado

- **WHEN** el catálogo incluye un juego con `introInputs` declaradas en el manifiesto y otro sin ellas
- **THEN** el listado expone la lista solo en el juego que la declara; los demás no incluyen la clave

#### Scenario: Juego con idioma conocido

- **WHEN** el catálogo incluye un juego cuyo idioma se conoce (p. ej. `es`, fijado manualmente o confirmado por detección)
- **THEN** el listado expone `gameLanguage: "es"` con su estado de confirmación del documento del juego

#### Scenario: Juego sin idioma determinado

- **WHEN** el catálogo incluye un juego que nunca se ha jugado
- **THEN** el listado expone `gameLanguage: null` y estado `pending`

### Requirement: Detalle de juego

El sistema SHALL permitir a los usuarios autenticados consultar el detalle de un juego del catálogo: su id, título, versión de máquina Z, release, descripción cuando exista, si admite guardado y su `gameLanguage`. La respuesta MUST NOT exponer rutas del sistema de ficheros ni los identificadores internos de validación (serial y checksum); un `gameId` desconocido MUST responder 404.

#### Scenario: Consultar un juego conocido

- **WHEN** un usuario autenticado consulta el detalle de un `gameId` del catálogo
- **THEN** recibe su id, título, versión, release, descripción cuando existe, `savesSupported` y `gameLanguage`, sin rutas ni serial/checksum

#### Scenario: gameId desconocido

- **WHEN** se consulta el detalle de un `gameId` que no existe en el catálogo
- **THEN** el sistema responde 404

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

### Requirement: Aviso de idioma detectado

Cuando la detección automática cambie el código de idioma del `gameLanguage` de un juego (de nulo a un código, o de un código a otro), el sistema SHALL entregar el aviso informativo `game_language_detected` en la respuesta del turno que provocó el cambio, incluida la introducción (turno 0). MUST NOT generarse aviso si el código no cambia ni por corrección manual.

#### Scenario: Detección en un turno de usuario

- **WHEN** la salida cruda de un turno hace que la detección cambie el código de idioma del juego de nulo a `es`
- **THEN** la respuesta de ese turno incluye el aviso informativo `game_language_detected`

#### Scenario: Detección en la introducción

- **WHEN** la detección ocurre con la salida de la introducción (turno 0) y cambia el código de idioma
- **THEN** el `final` de la intro incluye el aviso `game_language_detected`

#### Scenario: Sin cambio de código

- **WHEN** la detección se evalúa pero el código de idioma no cambia (p. ej. pasa de `pending` a `confirmed` con el mismo idioma)
- **THEN** no se entrega aviso alguno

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

Al arrancar, el sistema SHALL formar el catálogo con los ficheros de extensión `.z1` a `.z8` situados directamente en el directorio de historias, sin subdirectorios. Un manifiesto opcional `catalog.json` en ese directorio puede fijar el `gameId`, el título y las entradas de introducción (`introInputs`) de cada fichero. Sin manifiesto, el `gameId` se deriva de forma estable del nombre del fichero, el título es ese nombre sin extensión y no hay entradas de introducción.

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

### Requirement: Conservación del estado del juego entre arranques

Al recargar el catálogo en un nuevo arranque, el sistema MUST NOT sobrescribir un `gameLanguage` con origen `manual` ni un `saveVerb` corregido manualmente. Un juego que aparece por primera vez MUST quedar con `gameLanguage` pendiente para que se detecte al jugarse.

#### Scenario: Corrección manual conservada

- **WHEN** un administrador fija `gameLanguage` `es` en un juego y el servidor se reinicia
- **THEN** el juego conserva `es` con origen `manual`

#### Scenario: Juego nuevo tras reinicio

- **WHEN** se añade un fichero al directorio de historias y el servidor se reinicia
- **THEN** el juego aparece en el catálogo con `gameLanguage` pendiente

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

### Requirement: Declaración de juegos sin guardado

El sistema SHALL aceptar en `catalog.json` la clave opcional `saves` por historia. Un juego con `saves: false` MUST poder jugarse sin guardado; el valor por defecto es `true`.

#### Scenario: Juego sin guardado declarado

- **WHEN** `catalog.json` asigna a `Aisle.z5` `saves: false`
- **THEN** el catálogo ofrece el juego marcado como sin guardado

#### Scenario: Valor de guardado inválido

- **WHEN** `catalog.json` asigna a una historia un `saves` que no es booleano
- **THEN** esa historia no entra en el catálogo y el motivo queda registrado en el log

### Requirement: Descripción opcional de juegos en el manifiesto

El sistema SHALL aceptar en `catalog.json` la clave opcional `description` por historia, con valor de texto. Una descripción que no sea texto MUST excluir la historia del catálogo y registrar el motivo en el log; sin descripción declarada, el juego no tiene descripción.

#### Scenario: Descripción declarada

- **WHEN** `catalog.json` asigna a una historia una `description` de texto
- **THEN** el juego conserva esa descripción para consultarse en su detalle

#### Scenario: Descripción inválida

- **WHEN** `catalog.json` asigna a una historia una `description` que no es texto
- **THEN** esa historia no entra en el catálogo y el motivo queda registrado en el log

#### Scenario: Sin descripción

- **WHEN** `catalog.json` no declara descripción para una historia
- **THEN** el juego entra en el catálogo sin descripción

### Requirement: Administración del verbo de guardar

El sistema SHALL permitir a un administrador fijar el verbo de guardar (`saveVerb`) de un juego desde la superficie de administración. Un valor que no sea un verbo de guardar válido MUST rechazarse con 400 conservando el anterior.

#### Scenario: Fijar el verbo de guardar

- **WHEN** un administrador fija el `saveVerb` de un juego a `guardar`
- **THEN** el juego usa ese verbo como su verbo de guardar

#### Scenario: Verbo de guardar inválido

- **WHEN** un administrador envía un valor que no es un verbo de guardar válido
- **THEN** el sistema responde 400 y conserva el verbo anterior

### Requirement: Curaduría de descripciones desde administración

El sistema SHALL ofrecer un endpoint de administración para fijar o quitar la descripción de un juego del catálogo. El valor SHALL persistirse en la entrada de ese juego en `catalog.json` del directorio de historias, conservando el resto del manifiesto y de la entrada, y SHALL surtir efecto en el catálogo vivo sin reiniciar el servidor. Un valor vacío MUST dejar el juego sin descripción declarada.

#### Scenario: Fijar la descripción de un juego

- **WHEN** un administrador fija la descripción de un juego con entrada en `catalog.json`
- **THEN** la entrada del manifiesto queda con esa descripción, el resto del manifiesto no se modifica y el listado la expone de inmediato

#### Scenario: Fijar la descripción de un juego sin entrada en el manifiesto

- **WHEN** un administrador fija la descripción de un juego cuya historia no tenía entrada en `catalog.json`
- **THEN** se crea una entrada para su fichero con la descripción y el resto del manifiesto no se modifica

#### Scenario: Quitar la descripción

- **WHEN** un administrador fija la descripción de un juego a vacío
- **THEN** el manifiesto deja de declarar descripción para ese juego y el listado deja de exponerla

#### Scenario: Descripción demasiado larga

- **WHEN** un administrador envía una descripción que excede el máximo admitido
- **THEN** el sistema responde 400 y conserva la descripción anterior

#### Scenario: Juego desconocido o sin permiso

- **WHEN** la petición apunta a un `gameId` que no existe en el catálogo o la emite un usuario que no es administrador
- **THEN** el sistema responde 404 o 403 respectivamente sin modificar el manifiesto

#### Scenario: Manifiesto no escribible

- **WHEN** el directorio de historias no permite escribir el manifiesto
- **THEN** el sistema responde un error explícito y el manifiesto no se modifica

### Requirement: Curaduría de entradas de introducción desde administración

El sistema SHALL ofrecer un endpoint de administración para fijar o quitar las entradas de introducción de un juego del catálogo. El valor SHALL persistirse en la entrada de ese juego en `catalog.json` del directorio de historias, conservando el resto del manifiesto y de la entrada, y SHALL surtir efecto en el catálogo vivo sin reiniciar el servidor. Una lista vacía MUST dejar el juego sin entradas de introducción declaradas.

#### Scenario: Fijar las entradas de introducción de un juego

- **WHEN** un administrador fija las entradas de introducción de un juego con entrada en `catalog.json`
- **THEN** la entrada del manifiesto queda con esa lista, el resto del manifiesto no se modifica y el listado la expone de inmediato

#### Scenario: Fijar las entradas de un juego sin entrada en el manifiesto

- **WHEN** un administrador fija las entradas de introducción de un juego cuya historia no tenía entrada en `catalog.json`
- **THEN** se crea una entrada para su fichero con la lista y el resto del manifiesto no se modifica

#### Scenario: Quitar las entradas de introducción

- **WHEN** un administrador fija las entradas de introducción de un juego a lista vacía
- **THEN** el manifiesto deja de declarar entradas de introducción para ese juego y el listado deja de exponerlas

#### Scenario: Las entradas no se recortan

- **WHEN** un administrador fija una lista con entradas que llevan espacios o son cadenas vacías (p. ej. `["", " ", "j"]`)
- **THEN** cada entrada se persiste tal cual, sin recorte, y una entrada vacía sigue siendo una pulsación válida

#### Scenario: Demasiadas entradas

- **WHEN** un administrador envía una lista que excede el máximo de entradas admitido
- **THEN** el sistema responde 400 y conserva las entradas anteriores

#### Scenario: Entrada demasiado larga o con saltos de línea

- **WHEN** un administrador envía una entrada que excede el máximo de caracteres o contiene saltos de línea
- **THEN** el sistema responde 400 y conserva las entradas anteriores

#### Scenario: Juego desconocido o sin permiso

- **WHEN** la petición apunta a un `gameId` que no existe en el catálogo o la emite un usuario que no es administrador
- **THEN** el sistema responde 404 o 403 respectivamente sin modificar el manifiesto

#### Scenario: Manifiesto no escribible

- **WHEN** el directorio de historias no permite escribir el manifiesto
- **THEN** el sistema responde un error explícito y el manifiesto no se modifica

### Requirement: Deshabilitación de juegos

El sistema SHALL permitir a los administradores deshabilitar y habilitar juegos del catálogo. Un juego deshabilitado MUST ocultarse del catálogo general, MUST rechazar partidas nuevas y MUST dejar sus partidas existentes en solo lectura: el servidor rechaza comandos, ediciones de turno, reinicios y restauraciones de guardado; solo admite lectura y exportación de saves. El estado MUST persistir entre arranques y la habilitación MUST restaurar el funcionamiento normal.

#### Scenario: Deshabilitar oculta el juego del catálogo

- **WHEN** un administrador deshabilita un juego
- **THEN** el juego deja de aparecer en el catálogo general que consultan los usuarios
- **AND** el fichero de la historia permanece en el servidor

#### Scenario: Partidas nuevas rechazadas

- **WHEN** un usuario intenta crear una partida de un juego deshabilitado
- **THEN** el servidor la rechaza con un error explícito de juego deshabilitado

#### Scenario: Partidas existentes en solo lectura

- **WHEN** un usuario tiene una partida de un juego deshabilitado
- **THEN** puede leer su conversación y exportar sus saves
- **AND** el servidor rechaza el envío de comandos, la edición de turnos, el reinicio y la restauración de guardado con un error explícito de juego deshabilitado

#### Scenario: Habilitar restaura el funcionamiento

- **WHEN** un administrador vuelve a habilitar un juego deshabilitado
- **THEN** el juego reaparece en el catálogo general, se pueden crear partidas nuevas y las partidas existentes vuelven a aceptar comandos

#### Scenario: El estado persiste entre arranques

- **WHEN** el servidor se reinicia con un juego deshabilitado
- **THEN** el juego sigue deshabilitado tras el reinicio
