# Spec Delta

## ADDED Requirements

### Requirement: Descubrimiento de historias en el directorio

Al arrancar, el sistema SHALL formar el catálogo con los ficheros de extensión `.z1` a `.z8` situados directamente en el directorio de historias, sin subdirectorios. Un manifiesto opcional `catalog.json` en ese directorio puede fijar el `gameId` y el título de cada fichero. Sin manifiesto, el `gameId` se deriva de forma estable del nombre del fichero y el título es ese nombre sin extensión.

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

### Requirement: Conservación del estado del juego entre arranques

Al recargar el catálogo en un nuevo arranque, el sistema MUST NOT sobrescribir un `gameLanguage` con origen `manual` ni un `saveVerb` corregido manualmente. Un juego que aparece por primera vez MUST quedar con `gameLanguage` pendiente para que se detecte al jugarse.

#### Scenario: Corrección manual conservada

- **WHEN** un administrador fija `gameLanguage` `es` en un juego y el servidor se reinicia
- **THEN** el juego conserva `es` con origen `manual`

#### Scenario: Juego nuevo tras reinicio

- **WHEN** se añade un fichero al directorio de historias y el servidor se reinicia
- **THEN** el juego aparece en el catálogo con `gameLanguage` pendiente
