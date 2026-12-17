# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Declaración de juegos sin guardado

El sistema SHALL aceptar en `catalog.json` la clave opcional `saves` por historia. Un juego con `saves: false` MUST poder jugarse sin guardado; el valor por defecto es `true`.

#### Scenario: Juego sin guardado declarado

- **WHEN** `catalog.json` asigna a `Aisle.z5` `saves: false`
- **THEN** el catálogo ofrece el juego marcado como sin guardado

#### Scenario: Valor de guardado inválido

- **WHEN** `catalog.json` asigna a una historia un `saves` que no es booleano
- **THEN** esa historia no entra en el catálogo y el motivo queda registrado en el log
