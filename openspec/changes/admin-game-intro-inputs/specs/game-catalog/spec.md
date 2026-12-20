# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
