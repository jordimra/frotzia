# ifdb-import Specification

## Purpose

Permitir descubrir e importar juegos de ficción interactiva desde la Interactive Fiction Database (IFDB) a través del servidor. El servidor actúa como proxy autenticado de las APIs públicas de IFDB y aplica una política de descarga segura (https, allowlist de hosts, tope de tamaño y validación de cabecera Z-machine) al bajar ficheros de juego al directorio de historias.

## Requirements

### Requirement: Búsqueda de juegos en IFDB

El sistema SHALL permitir a usuarios autenticados buscar juegos en IFDB. La consulta MUST emitirla el servidor, identificándose con su propio User-Agent, y la respuesta MUST devolver como mínimo el título, el autor y el sistema de desarrollo de cada resultado junto con un identificador estable para consultar su ficha. La respuesta MUST NOT exponer rutas del sistema de ficheros del servidor y, si IFDB no responde o devuelve datos que no cumple el contrato, MUST responder un error explícito.

#### Scenario: Búsqueda con resultados

- **WHEN** un usuario autenticado busca un término con coincidencias en IFDB
- **THEN** la respuesta lista los juegos con su título, autor y sistema de desarrollo, cada uno con su identificador estable

#### Scenario: Búsqueda sin resultados

- **WHEN** un usuario autenticado busca un término sin coincidencias en IFDB
- **THEN** la respuesta informa de que no hay resultados sin considerarlos un error

#### Scenario: IFDB no disponible

- **WHEN** IFDB no responde o su respuesta no cumple el contrato esperado
- **THEN** la búsqueda responde un error explícito y no datos parciales

### Requirement: Ficha de juego de IFDB con opciones de descarga

El sistema SHALL permitir a usuarios autenticados consultar la ficha de IFDB de un resultado de búsqueda, con sus datos bibliográficos y sus opciones de descarga. Cada opción MUST indicar si el servidor puede descargarla: solo cuando el enlace apunta a una versión jugable del juego, su formato es una variante Z-code de IFDB y su host está en la allowlist, ignorando un posible prefijo `www.`. Las opciones que no cumplen MUST mostrarse solo como referencia externa, sin acción de descarga.

#### Scenario: Opción descargable

- **WHEN** la ficha de un juego incluye una versión jugable en formato Z-code alojada en un host de la allowlist
- **THEN** esa opción de descarga se marca como descargable por el servidor

#### Scenario: Formato variante de Z-code

- **WHEN** la ficha de un juego incluye una descarga jugable que declara un formato variante de Z-code (p. ej. `zcode` o `z-machine`)
- **THEN** el servidor la trata como Z-code y la marca como descargable si el resto cumple la política

#### Scenario: Host con prefijo www

- **WHEN** una descarga jugable en Z-code tiene un host con prefijo `www.` (p. ej. `www.ifarchive.org`) y la allowlist incluye el dominio sin prefijo
- **THEN** esa opción se marca como descargable

#### Scenario: Formato no jugable en Z-code

- **WHEN** la ficha incluye una descarga cuyo formato no es Z-code
- **THEN** esa opción se muestra solo como referencia externa

#### Scenario: Host fuera de la allowlist

- **WHEN** la ficha incluye una descarga jugable en Z-code pero su host no está en la allowlist
- **THEN** esa opción se muestra solo como referencia externa

#### Scenario: Subdominio fuera de la allowlist

- **WHEN** una descarga jugable en Z-code tiene un host subdominio de un dominio de la allowlist (p. ej. `sub.ifarchive.org`)
- **THEN** esa opción se muestra solo como referencia externa

### Requirement: Descripción bibliográfica en la ficha de IFDB

La ficha de juego de IFDB SHALL exponer, además de sus datos bibliográficos existentes, la descripción del juego cuando IFDB la declare. Si la ficha de IFDB no incluye descripción, la respuesta MUST NOT incluir la clave. Los errores de consulta de la ficha MUST ser los mismos errores explícitos ya definidos para ella.

#### Scenario: Ficha con descripción

- **WHEN** se consulta la ficha de un juego de IFDB cuya ficha declara descripción
- **THEN** la respuesta incluye esa descripción junto a sus demás datos bibliográficos

#### Scenario: Ficha sin descripción

- **WHEN** se consulta la ficha de un juego de IFDB que no declara descripción
- **THEN** la respuesta no incluye la clave de descripción

### Requirement: Descarga segura de juegos

La descarga del servidor MUST realizarse por https: un enlace `http` con host en la allowlist MUST convertirse a https antes de descargarse. El host MUST pertenecer a la allowlist ignorando un posible prefijo `www.`, MUST NOT seguirse redirigiendo a hosts fuera de ella y el tamaño MUST NOT exceder un tope configurable. Antes de escribir el fichero MUST validarse una cabecera Z-machine válida. Una descarga fallida MUST NOT dejar ficheros parciales y MUST responder un error explícito.

#### Scenario: Descarga correcta

- **WHEN** se descarga una opción marcada como descargable y el fichero cumple el tope de tamaño y la validación de cabecera
- **THEN** la descarga responde con el identificador y el título del juego que ha entrado en el catálogo

#### Scenario: Enlace http de un host allowlistado

- **WHEN** la opción de descarga es un enlace `http` cuyo host está en la allowlist
- **THEN** el servidor la descarga por https y, si el fichero supera el tope y la validación de cabecera, el juego entra en el catálogo

#### Scenario: Redirección fuera de la allowlist

- **WHEN** el enlace de descarga redirige a un host que no está en la allowlist
- **THEN** la descarga se aborta con un error explícito y no se escribe ningún fichero

#### Scenario: Tamaño excesivo

- **WHEN** el fichero recibido supera el tope de tamaño configurado
- **THEN** la descarga se aborta con un error explícito y no queda fichero en el directorio

#### Scenario: Cabecera no válida

- **WHEN** el fichero descargado no tiene una cabecera Z-machine válida
- **THEN** la descarga se aborta con un error explícito y no queda fichero en el directorio

### Requirement: Importaciones repetidas del mismo juego

El identificador del juego importado MUST derivarse de forma estable del juego de IFDB del que procede. Importar dos veces el mismo juego MUST NOT duplicarlo en el catálogo: la segunda importación MUST responder con el mismo identificador que la primera.

#### Scenario: Segunda descarga del mismo juego

- **WHEN** se descarga dos veces una opción del mismo juego de IFDB
- **THEN** el catálogo conserva un único juego y ambas respuestas informan del mismo identificador

### Requirement: Las URLs de descarga no viajan del cliente

La petición de descarga MUST referirse a la opción de descarga mediante los identificadores de IFDB del juego y del enlace, resueltos por el servidor desde su consulta de la ficha. El servidor MUST NOT aceptar URLs de descarga arbitrarias procedentes del cliente y toda petición que no corresponda a una opción descargable de la ficha MUST rechazarse.

#### Scenario: Identificador inexistente

- **WHEN** se pide la descarga de una opción que no figura en la ficha de IFDB del juego indicado
- **THEN** la petición se rechaza sin consultar ni descargar ningún fichero
