# Spec Delta

## MODIFIED Requirements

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
