# Spec Delta

## ADDED Requirements

### Requirement: Descripción bibliográfica en la ficha de IFDB

La ficha de juego de IFDB SHALL exponer, además de sus datos bibliográficos existentes, la descripción del juego cuando IFDB la declare. Si la ficha de IFDB no incluye descripción, la respuesta MUST NOT incluir la clave. Los errores de consulta de la ficha MUST ser los mismos errores explícitos ya definidos para ella.

#### Scenario: Ficha con descripción

- **WHEN** se consulta la ficha de un juego de IFDB cuya ficha declara descripción
- **THEN** la respuesta incluye esa descripción junto a sus demás datos bibliográficos

#### Scenario: Ficha sin descripción

- **WHEN** se consulta la ficha de un juego de IFDB que no declara descripción
- **THEN** la respuesta no incluye la clave de descripción
